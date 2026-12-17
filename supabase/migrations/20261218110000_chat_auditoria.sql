-- Chat (fase 2): consulta da diretoria e limpeza de arquivos.
-- A diretoria consulta os grupos e o que foi guardado das conversas privadas (até 3 meses).
-- Arquivos que deixaram de existir no chat vão para a fila de limpeza: na hora, quando não ficam guardados;
-- depois de 3 meses, quando ficam. A função chat-lixo apaga os arquivos da fila.

-- ---------- fila de arquivos para apagar ----------
create table if not exists public.chat_lixo (path text primary key, apagar_em timestamptz not null);
alter table public.chat_lixo enable row level security;
revoke all on public.chat_lixo from anon, authenticated;

-- guarda (quando a conversa permite) e põe o arquivo na fila
create or replace function public._chat_descartar(m public.chat_msgs, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare guarda boolean := public.chat_hc(m.conversa_id);
begin
  perform public._chat_guardar(m, p_motivo);
  if m.tipo <> 'fig' and coalesce(m.dados->>'path', '') like 'conv/%' then
    insert into public.chat_lixo (path, apagar_em) values (m.dados->>'path', case when guarda then now() + interval '3 months' else now() end)
      on conflict (path) do update set apagar_em = greatest(public.chat_lixo.apagar_em, excluded.apagar_em);
  end if;
end $$;
revoke all on function public._chat_descartar(public.chat_msgs, text) from public, anon, authenticated;

create or replace function public.chat_apagar(p_msg uuid) returns void language plpgsql security definer set search_path = public as $$
declare m public.chat_msgs;
begin
  select * into m from public.chat_msgs where id = p_msg;
  if m.id is null or m.de <> auth.uid() then raise exception 'Só quem enviou apaga para todos.'; end if;
  perform public._chat_descartar(m, 'apagada');
  update public.chat_msgs set apagada = true, texto = null, dados = '{}'::jsonb where id = p_msg;
  delete from public.chat_fixadas where msg_id = p_msg;
end $$;

create or replace function public.chat_limpar(p_conv uuid) returns void language plpgsql security definer set search_path = public as $$
declare corte timestamptz; m public.chat_msgs;
begin
  if not public.chat_participa(p_conv) then raise exception 'Você não participa desta conversa.'; end if;
  update public.chat_part set limpo_em = now(), oculta = true, nao_lida = false, lido_ate = now() where conversa_id = p_conv and perfil_id = auth.uid();
  select min(coalesce(limpo_em, '-infinity')) into corte from public.chat_part where conversa_id = p_conv;
  if corte > '-infinity' then
    for m in select * from public.chat_msgs where conversa_id = p_conv and criada_em <= corte loop perform public._chat_descartar(m, 'conversa apagada'); end loop;
    delete from public.chat_msgs where conversa_id = p_conv and criada_em <= corte;
  end if;
end $$;

create or replace function public.chat_limpeza() returns void language plpgsql security definer set search_path = public as $$
declare m public.chat_msgs;
begin
  for m in select * from public.chat_msgs where expira_em is not null and expira_em <= now() loop
    perform public._chat_descartar(m, 'temporária'); delete from public.chat_msgs where id = m.id;
  end loop;
  delete from public.chat_guarda where guardada_em < now() - interval '3 months';
end $$;
revoke all on function public.chat_limpeza() from public, anon, authenticated;

-- arquivos vencidos da fila que nenhuma mensagem usa mais (só a função chat-lixo, com a chave de serviço)
create or replace function public.chat_lixo_vencido(p_lim int default 500) returns setof text
language sql stable security definer set search_path = public as $$
  select l.path from public.chat_lixo l
   where l.apagar_em <= now()
     and not exists (select 1 from public.chat_msgs m where m.dados->>'path' = l.path)
   order by l.apagar_em limit p_lim
$$;
revoke all on function public.chat_lixo_vencido(int) from public, anon, authenticated;
grant execute on function public.chat_lixo_vencido(int) to service_role;
grant select, delete on public.chat_lixo to service_role;

-- ---------- consulta da diretoria ----------
create or replace function public.chat_aud_pode() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() = 'diretoria', false)
$$;

-- nomes do sistema de todas as contas (inclusive desligadas), para a consulta
create or replace function public.chat_pessoas_todas() returns table (id uuid, nome text, papel text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(a.nome, ''), nullif(l.nome, ''), p.nome),
         case p.perfil when 'agente' then 'Agente' when 'closer' then 'Closer' when 'lider' then 'Head' when 'diretoria' then 'Diretoria'
                       when 'admin' then 'STO' when 'suporte' then 'Suporte' when 'ti' then 'T.I.' when 'financeiro' then 'Financeiro' else '' end
    from public.perfis p left join public.agentes a on a.id = p.agente_id left join public.liderancas l on l.id = p.lideranca_id
   where public.chat_aud_pode()
$$;
revoke all on function public.chat_pessoas_todas() from public, anon;

-- conversas que a diretoria pode abrir: todos os grupos e as privadas com algo guardado
create or replace function public.chat_aud_conversas() returns table (id uuid, tipo text, nome text, pessoas text[], msgs int, guardadas int, ultima timestamptz)
language sql stable security definer set search_path = public as $$
  with gd as (select conversa_id, count(*)::int n, max(guardada_em) u from public.chat_guarda group by 1),
       vv as (select conversa_id, count(*)::int n, max(criada_em) u from public.chat_msgs where tipo <> 'sis' and not apagada group by 1),
       pe as (select id, nome from public.chat_pessoas_todas())
  select c.id, c.tipo, c.nome,
         coalesce((select array_agg(pe.nome order by pe.nome) from public.chat_part pt join pe on pe.id = pt.perfil_id where pt.conversa_id = c.id),
                  (select array_agg(distinct pe.nome) from public.chat_guarda g join pe on pe.id = (g.msg->>'de')::uuid where g.conversa_id = c.id)),
         case when c.tipo = 'g' then coalesce(vv.n, 0) else 0 end + coalesce(gd.n, 0), coalesce(gd.n, 0),
         greatest(case when c.tipo = 'g' then vv.u end, gd.u, c.criada_em)
    from public.chat_conversas c left join gd on gd.conversa_id = c.id left join vv on vv.conversa_id = c.id
   where public.chat_aud_pode() and (c.tipo = 'g' or gd.n > 0)
   order by 7 desc
$$;

-- mensagens de uma conversa: as atuais (só grupos) e as guardadas, decifradas
create or replace function public.chat_aud_mensagens(p_conv uuid) returns table (id text, de uuid, criada_em timestamptz, tipo text, texto text, dados jsonb, motivo text, guardada_em timestamptz)
language sql stable security definer set search_path = public, extensions as $$
  select * from (
    select m.id::text, m.de, m.criada_em, m.tipo, case when m.texto is null then null else pgp_sym_decrypt(m.texto, public.chat_k()) end, m.dados, null::text, null::timestamptz
      from public.chat_msgs m join public.chat_conversas c on c.id = m.conversa_id
     where m.conversa_id = p_conv and c.tipo = 'g' and not m.apagada
    union all
    select 'g' || g.id, (g.msg->>'de')::uuid, (g.msg->>'criada_em')::timestamptz, g.msg->>'tipo',
           case when coalesce(g.msg->>'texto', '') = '' then null else pgp_sym_decrypt(decode(g.msg->>'texto', 'base64'), public.chat_k()) end,
           g.msg->'dados', g.motivo, g.guardada_em
      from public.chat_guarda g where g.conversa_id = p_conv
  ) x where public.chat_aud_pode() order by 3
$$;

-- busca por texto em tudo que a diretoria pode consultar
create or replace function public.chat_aud_busca(p_q text) returns table (conversa_id uuid, id text, de uuid, criada_em timestamptz, texto text, motivo text)
language sql stable security definer set search_path = public, extensions as $$
  select * from (
    select m.conversa_id, m.id::text, m.de, m.criada_em, pgp_sym_decrypt(m.texto, public.chat_k()) t, null::text
      from public.chat_msgs m join public.chat_conversas c on c.id = m.conversa_id
     where c.tipo = 'g' and m.texto is not null and not m.apagada
    union all
    select g.conversa_id, 'g' || g.id, (g.msg->>'de')::uuid, (g.msg->>'criada_em')::timestamptz,
           pgp_sym_decrypt(decode(g.msg->>'texto', 'base64'), public.chat_k()), g.motivo
      from public.chat_guarda g where coalesce(g.msg->>'texto', '') <> ''
  ) x where public.chat_aud_pode() and length(trim(coalesce(p_q, ''))) >= 2
        and unaccent(lower(x.t)) like '%' || unaccent(lower(trim(p_q))) || '%'
  order by 4 desc limit 200
$$;

revoke all on function public.chat_aud_pode(), public.chat_aud_conversas(), public.chat_aud_mensagens(uuid), public.chat_aud_busca(text) from public, anon;
grant execute on function public.chat_aud_pode(), public.chat_aud_conversas(), public.chat_aud_mensagens(uuid), public.chat_aud_busca(text), public.chat_pessoas_todas() to authenticated;

-- arquivos: a diretoria abre os dos grupos e os guardados
create or replace function public.chat_aud_arquivo(p_path text) returns boolean language sql stable security definer set search_path = public as $$
  select public.chat_aud_pode() and (
    exists (select 1 from public.chat_conversas c where c.tipo = 'g' and c.id::text = split_part(p_path, '/', 2))
    or exists (select 1 from public.chat_guarda g where g.msg->'dados'->>'path' = p_path))
$$;
grant execute on function public.chat_aud_arquivo(text) to authenticated;
drop policy if exists chat_arq_aud on storage.objects;
create policy chat_arq_aud on storage.objects for select to authenticated using (bucket_id = 'chat' and (storage.foldername(name))[1] = 'conv' and public.chat_aud_arquivo(name));

-- ---------- limpeza dos arquivos (a cada 10 minutos chama a função chat-lixo) ----------
-- o endereço da função fica no cofre (chat_lixo_url), gravado na instalação
create extension if not exists pg_net;
select cron.unschedule('chat_lixo') where exists (select 1 from cron.job where jobname = 'chat_lixo');
select cron.schedule('chat_lixo', '*/10 * * * *', $c$
  select net.http_post(url := s.decrypted_secret, body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb)
    from vault.decrypted_secrets s where s.name = 'chat_lixo_url' and exists (select 1 from public.chat_lixo_vencido(1))
$c$);
