-- Chat (fase 1): amizades, conversas privadas e grupos, mensagens cifradas no servidor, reações, enquetes,
-- mensagens fixadas, figurinhas, mensagens temporárias, arquivos até 25 MB e tempo real.
-- A chave de cifra fica no cofre do Supabase (vault) e só as funções do chat a usam.

-- ---------- chave ----------
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'chat_chave', 'chave do chat')
 where not exists (select 1 from vault.secrets where name = 'chat_chave');

create or replace function public.chat_k() returns text language sql stable security definer set search_path = public as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'chat_chave' limit 1
$$;
revoke all on function public.chat_k() from public, anon, authenticated;

-- ---------- tabelas ----------
create table if not exists public.chat_perfis (
  perfil_id uuid primary key references public.perfis(id) on delete cascade,
  foto_path text, status text not null default 'disponivel' check (status in ('disponivel', 'ocupado', 'ligacao', 'ausente')),
  recado text check (char_length(recado) <= 60), atualizado_em timestamptz not null default now()
);
create table if not exists public.chat_amizades (
  id bigint generated always as identity primary key,
  de uuid not null references public.perfis(id) on delete cascade,
  para uuid not null references public.perfis(id) on delete cascade,
  status text not null default 'pendente' check (status in ('pendente', 'aceita')),
  criado_em timestamptz not null default now(), check (de <> para)
);
create unique index if not exists chat_amizades_par on public.chat_amizades (least(de, para), greatest(de, para));
create table if not exists public.chat_conversas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('p', 'g')),
  nome text check (char_length(nome) <= 60),
  criador uuid references public.perfis(id) on delete set null,
  exp_ms bigint not null default 0 check (exp_ms in (0, 60000, 86400000, 172800000)),
  tema text not null default 'coral', emoji text not null default 'like',
  criada_em timestamptz not null default now(), ultima_em timestamptz not null default now()
);
create table if not exists public.chat_part (
  conversa_id uuid not null references public.chat_conversas(id) on delete cascade,
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  admin boolean not null default false,
  fix boolean not null default false, arq boolean not null default false,
  mudo_ate timestamptz, oculta boolean not null default false, nao_lida boolean not null default false,
  lido_ate timestamptz not null default now(), limpo_em timestamptz,
  entrou_em timestamptz not null default now(),
  primary key (conversa_id, perfil_id)
);
create index if not exists chat_part_perfil on public.chat_part (perfil_id);
create table if not exists public.chat_msgs (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references public.chat_conversas(id) on delete cascade,
  de uuid references public.perfis(id) on delete set null,
  criada_em timestamptz not null default now(),
  tipo text not null check (tipo in ('txt', 'like', 'fig', 'img', 'arq', 'aud', 'enq', 'sis', 'cham')),
  texto bytea, dados jsonb not null default '{}'::jsonb,
  resp_id uuid, encaminhada boolean not null default false, mencoes uuid[] not null default '{}',
  expira_em timestamptz, apagada boolean not null default false
);
create index if not exists chat_msgs_conv on public.chat_msgs (conversa_id, criada_em desc);
create index if not exists chat_msgs_expira on public.chat_msgs (expira_em) where expira_em is not null;
create table if not exists public.chat_ocultas (msg_id uuid not null references public.chat_msgs(id) on delete cascade, perfil_id uuid not null references public.perfis(id) on delete cascade, primary key (msg_id, perfil_id));
create table if not exists public.chat_reacoes (msg_id uuid not null references public.chat_msgs(id) on delete cascade, perfil_id uuid not null references public.perfis(id) on delete cascade, emoji text not null check (char_length(emoji) <= 16), primary key (msg_id, perfil_id));
create table if not exists public.chat_votos (msg_id uuid not null references public.chat_msgs(id) on delete cascade, perfil_id uuid not null references public.perfis(id) on delete cascade, opcao int not null check (opcao between 0 and 9), primary key (msg_id, perfil_id, opcao));
create table if not exists public.chat_fixadas (conversa_id uuid not null references public.chat_conversas(id) on delete cascade, msg_id uuid not null references public.chat_msgs(id) on delete cascade, por uuid references public.perfis(id) on delete set null, em timestamptz not null default now(), primary key (conversa_id, msg_id));
create table if not exists public.chat_figurinhas (id uuid primary key default gen_random_uuid(), dono uuid not null references public.perfis(id) on delete cascade, path text not null, criada_em timestamptz not null default now());
create table if not exists public.chat_guarda (
  id bigint generated always as identity primary key,
  conversa_id uuid, msg jsonb not null, motivo text not null, guardada_em timestamptz not null default now()
);
create index if not exists chat_guarda_em on public.chat_guarda (guardada_em);

-- ---------- regras ----------
create or replace function public.chat_pode() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() not in ('candidato'), false)
$$;
create or replace function public.chat_participa(p_conv uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.chat_part where conversa_id = p_conv and perfil_id = auth.uid())
$$;
create or replace function public.chat_p1(p_perfil uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where id = p_perfil and perfil in ('admin', 'lider', 'diretoria'))
$$;
create or replace function public.chat_hc(p_conv uuid) returns boolean language sql stable security definer set search_path = public as $$
  select c.tipo = 'g' or not exists (select 1 from public.chat_part pp where pp.conversa_id = c.id and public.chat_p1(pp.perfil_id))
    from public.chat_conversas c where c.id = p_conv
$$;
revoke all on function public.chat_p1(uuid), public.chat_hc(uuid) from public, anon, authenticated;

alter table public.chat_perfis enable row level security;
alter table public.chat_amizades enable row level security;
alter table public.chat_conversas enable row level security;
alter table public.chat_part enable row level security;
alter table public.chat_msgs enable row level security;
alter table public.chat_ocultas enable row level security;
alter table public.chat_reacoes enable row level security;
alter table public.chat_votos enable row level security;
alter table public.chat_fixadas enable row level security;
alter table public.chat_figurinhas enable row level security;
alter table public.chat_guarda enable row level security;

create policy cp_ler on public.chat_perfis for select to authenticated using (public.chat_pode());
create policy cp_meu on public.chat_perfis for insert to authenticated with check (perfil_id = auth.uid() and public.chat_pode());
create policy cp_meu_upd on public.chat_perfis for update to authenticated using (perfil_id = auth.uid()) with check (perfil_id = auth.uid());

create policy ca_ler on public.chat_amizades for select to authenticated using (de = auth.uid() or para = auth.uid());
create policy ca_pedir on public.chat_amizades for insert to authenticated with check (de = auth.uid() and status = 'pendente' and public.chat_pode());
create policy ca_aceitar on public.chat_amizades for update to authenticated using (para = auth.uid()) with check (para = auth.uid() and status = 'aceita');
create policy ca_apagar on public.chat_amizades for delete to authenticated using (de = auth.uid() or para = auth.uid());

create policy cc_ler on public.chat_conversas for select to authenticated using (public.chat_participa(id));
create policy cpt_ler on public.chat_part for select to authenticated using (public.chat_participa(conversa_id));
create policy cpt_meu on public.chat_part for update to authenticated using (perfil_id = auth.uid()) with check (perfil_id = auth.uid());
create policy cm_ler on public.chat_msgs for select to authenticated using (public.chat_participa(conversa_id));
create policy co_meu on public.chat_ocultas for all to authenticated using (perfil_id = auth.uid()) with check (perfil_id = auth.uid() and exists (select 1 from public.chat_msgs m where m.id = msg_id and public.chat_participa(m.conversa_id)));
create policy cr_ler on public.chat_reacoes for select to authenticated using (exists (select 1 from public.chat_msgs m where m.id = msg_id and public.chat_participa(m.conversa_id)));
create policy cr_meu on public.chat_reacoes for insert to authenticated with check (perfil_id = auth.uid() and exists (select 1 from public.chat_msgs m where m.id = msg_id and public.chat_participa(m.conversa_id)));
create policy cr_meu_upd on public.chat_reacoes for update to authenticated using (perfil_id = auth.uid()) with check (perfil_id = auth.uid());
create policy cr_meu_del on public.chat_reacoes for delete to authenticated using (perfil_id = auth.uid());
create policy cv_ler on public.chat_votos for select to authenticated using (exists (select 1 from public.chat_msgs m where m.id = msg_id and public.chat_participa(m.conversa_id)));
create policy cv_meu on public.chat_votos for insert to authenticated with check (perfil_id = auth.uid() and exists (select 1 from public.chat_msgs m where m.id = msg_id and m.tipo = 'enq' and public.chat_participa(m.conversa_id)));
create policy cv_meu_del on public.chat_votos for delete to authenticated using (perfil_id = auth.uid());
create policy cf_ler on public.chat_fixadas for select to authenticated using (public.chat_participa(conversa_id));
create policy cf_fixar on public.chat_fixadas for insert to authenticated with check (por = auth.uid() and public.chat_participa(conversa_id) and exists (select 1 from public.chat_msgs m where m.id = msg_id and m.conversa_id = chat_fixadas.conversa_id));
create policy cf_tirar on public.chat_fixadas for delete to authenticated using (public.chat_participa(conversa_id));
create policy cfg_meu on public.chat_figurinhas for all to authenticated using (dono = auth.uid()) with check (dono = auth.uid() and public.chat_pode());

revoke update on public.chat_part from authenticated;
grant update (fix, arq, mudo_ate, oculta, nao_lida, lido_ate) on public.chat_part to authenticated;
revoke update on public.chat_perfis from authenticated;
grant update (foto_path, status, recado, atualizado_em) on public.chat_perfis to authenticated;
grant select, insert on public.chat_perfis to authenticated;
grant select, insert, update, delete on public.chat_amizades, public.chat_reacoes to authenticated;
grant select on public.chat_conversas, public.chat_part, public.chat_msgs to authenticated;
grant select, insert, delete on public.chat_ocultas, public.chat_votos, public.chat_fixadas, public.chat_figurinhas to authenticated;
revoke all on public.chat_guarda from anon, authenticated;

-- ---------- funções ----------
-- pessoas do chat (nome do sistema, nunca o nome real)
create or replace function public.chat_pessoas() returns table (id uuid, nome text, papel text, foto_path text, status text, recado text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(trim(a.nome), ''), nullif(trim(p.avatar), ''), l.nome, p.nome),
         case p.perfil when 'agente' then 'Agente' when 'closer' then 'Closer' when 'lider' then 'Head' when 'diretoria' then 'Diretoria'
                       when 'admin' then 'STO' when 'suporte' then 'Suporte' when 'ti' then 'T.I.' when 'financeiro' then 'Financeiro' else '' end,
         cp.foto_path, coalesce(cp.status, 'ausente'), cp.recado
    from public.perfis p left join public.agentes a on a.id = p.agente_id left join public.liderancas l on l.id = p.lideranca_id
    left join public.chat_perfis cp on cp.perfil_id = p.id
   where p.ativo and p.perfil <> 'candidato' and public.chat_pode()
$$;

create or replace function public._chat_msg_json(m public.chat_msgs) returns jsonb language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object('id', m.id, 'conversa_id', m.conversa_id, 'de', m.de, 'criada_em', m.criada_em, 'tipo', m.tipo,
    'texto', case when m.texto is null then null else pgp_sym_decrypt(m.texto, public.chat_k()) end,
    'dados', m.dados, 'resp_id', m.resp_id, 'encaminhada', m.encaminhada, 'mencoes', m.mencoes, 'expira_em', m.expira_em, 'apagada', m.apagada)
$$;
revoke all on function public._chat_msg_json(public.chat_msgs) from public, anon, authenticated;

-- mensagens de uma conversa (decifradas), sem as apagadas "para mim" e sem as anteriores à limpeza
create or replace function public.chat_mensagens(p_conv uuid, p_lim int default 300) returns setof jsonb
language sql stable security definer set search_path = public as $$
  select x.j from (
    select public._chat_msg_json(m) j, m.criada_em from public.chat_msgs m
      join public.chat_part pt on pt.conversa_id = m.conversa_id and pt.perfil_id = auth.uid()
     where m.conversa_id = p_conv and (pt.limpo_em is null or m.criada_em > pt.limpo_em)
       and not exists (select 1 from public.chat_ocultas o where o.msg_id = m.id and o.perfil_id = auth.uid())
     order by m.criada_em desc limit greatest(1, least(p_lim, 1000))) x order by x.criada_em
$$;
create or replace function public.chat_msg(p_id uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select public._chat_msg_json(m) from public.chat_msgs m where m.id = p_id and public.chat_participa(m.conversa_id)
$$;

create or replace function public.chat_enviar(p_conv uuid, p_tipo text, p_texto text default null, p_dados jsonb default '{}'::jsonb,
  p_resp uuid default null, p_mencoes uuid[] default '{}', p_encaminhada boolean default false) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare c public.chat_conversas; v uuid;
begin
  if not public.chat_participa(p_conv) then raise exception 'Você não participa desta conversa.'; end if;
  if p_tipo not in ('txt', 'like', 'fig', 'img', 'arq', 'aud', 'enq', 'cham') then raise exception 'Tipo inválido.'; end if;
  if p_texto is not null and char_length(p_texto) > 5000 then raise exception 'Mensagem muito longa.'; end if;
  select * into c from public.chat_conversas where id = p_conv;
  insert into public.chat_msgs (conversa_id, de, tipo, texto, dados, resp_id, mencoes, encaminhada, expira_em)
  values (p_conv, auth.uid(), p_tipo, case when p_texto is null then null else pgp_sym_encrypt(p_texto, public.chat_k()) end,
          coalesce(p_dados, '{}'::jsonb), p_resp, coalesce(p_mencoes, '{}'), coalesce(p_encaminhada, false),
          case when c.exp_ms > 0 then now() + make_interval(secs => c.exp_ms / 1000.0) end)
  returning id into v;
  update public.chat_conversas set ultima_em = now() where id = p_conv;
  update public.chat_part set arq = false, oculta = false where conversa_id = p_conv and (arq or oculta);
  update public.chat_part set lido_ate = now(), nao_lida = false where conversa_id = p_conv and perfil_id = auth.uid();
  return v;
end $$;

create or replace function public._chat_sis(p_conv uuid, p_txt text) returns void language sql security definer set search_path = public, extensions as $$
  insert into public.chat_msgs (conversa_id, de, tipo, texto) values (p_conv, auth.uid(), 'sis', pgp_sym_encrypt(p_txt, public.chat_k()));
  update public.chat_conversas set ultima_em = now() where id = p_conv;
$$;
revoke all on function public._chat_sis(uuid, text) from public, anon, authenticated;

-- abre (ou cria) a conversa privada com um amigo
create or replace function public.chat_privada(p_outro uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not exists (select 1 from public.chat_amizades where status = 'aceita' and ((de = auth.uid() and para = p_outro) or (de = p_outro and para = auth.uid())))
    then raise exception 'Vocês precisam ser amigos para conversar.'; end if;
  select c.id into v from public.chat_conversas c where c.tipo = 'p'
     and exists (select 1 from public.chat_part where conversa_id = c.id and perfil_id = auth.uid())
     and exists (select 1 from public.chat_part where conversa_id = c.id and perfil_id = p_outro) limit 1;
  if v is null then
    insert into public.chat_conversas (tipo, criador) values ('p', auth.uid()) returning id into v;
    insert into public.chat_part (conversa_id, perfil_id) values (v, auth.uid()), (v, p_outro);
  else update public.chat_part set oculta = false where conversa_id = v and perfil_id = auth.uid(); end if;
  return v;
end $$;

-- grupo: só a gestão cria
create or replace function public.chat_grupo(p_nome text, p_membros uuid[], p_exp bigint default 0) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if public.meu_perfil() not in ('admin', 'lider', 'diretoria', 'suporte') then raise exception 'Só a gestão cria grupos.'; end if;
  if coalesce(trim(p_nome), '') = '' then raise exception 'Dê um nome ao grupo.'; end if;
  insert into public.chat_conversas (tipo, nome, criador, exp_ms) values ('g', trim(p_nome), auth.uid(), coalesce(p_exp, 0)) returning id into v;
  insert into public.chat_part (conversa_id, perfil_id, admin) values (v, auth.uid(), true);
  insert into public.chat_part (conversa_id, perfil_id) select v, x from unnest(p_membros) x
   where x <> auth.uid() and exists (select 1 from public.perfis p where p.id = x and p.ativo) on conflict do nothing;
  perform public._chat_sis(v, 'criou o grupo');
  return v;
end $$;

-- participantes do grupo (admins)
create or replace function public.chat_membro(p_conv uuid, p_perfil uuid, p_acao text) returns void
language plpgsql security definer set search_path = public as $$
declare n text;
begin
  if not exists (select 1 from public.chat_part pt join public.chat_conversas c on c.id = pt.conversa_id where pt.conversa_id = p_conv and pt.perfil_id = auth.uid() and pt.admin and c.tipo = 'g')
    then raise exception 'Só os admins do grupo fazem isso.'; end if;
  select coalesce(nome, '') into n from public.chat_pessoas() where id = p_perfil;
  if p_acao = 'adicionar' then insert into public.chat_part (conversa_id, perfil_id) values (p_conv, p_perfil) on conflict do nothing; perform public._chat_sis(p_conv, 'adicionou ' || n);
  elsif p_acao = 'remover' then delete from public.chat_part where conversa_id = p_conv and perfil_id = p_perfil; perform public._chat_sis(p_conv, 'removeu ' || n);
  elsif p_acao = 'admin' then update public.chat_part set admin = true where conversa_id = p_conv and perfil_id = p_perfil; perform public._chat_sis(p_conv, 'tornou ' || n || ' admin');
  elsif p_acao = 'tiraradmin' then update public.chat_part set admin = false where conversa_id = p_conv and perfil_id = p_perfil; perform public._chat_sis(p_conv, 'tirou ' || n || ' de admin');
  else raise exception 'Ação inválida.'; end if;
end $$;

create or replace function public.chat_sair(p_conv uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.chat_conversas where id = p_conv and tipo = 'g') then raise exception 'Só dá para sair de grupos.'; end if;
  perform public._chat_sis(p_conv, 'saiu do grupo');
  delete from public.chat_part where conversa_id = p_conv and perfil_id = auth.uid();
  if not exists (select 1 from public.chat_part where conversa_id = p_conv and admin) then
    update public.chat_part set admin = true where conversa_id = p_conv and perfil_id = (select perfil_id from public.chat_part where conversa_id = p_conv order by entrou_em limit 1);
  end if;
end $$;

-- tempo das mensagens temporárias, tema e emoji rápido
create or replace function public.chat_config(p_conv uuid, p_exp bigint default null, p_tema text default null, p_emoji text default null) returns void
language plpgsql security definer set search_path = public as $$
declare c public.chat_conversas;
begin
  if not public.chat_participa(p_conv) then raise exception 'Você não participa desta conversa.'; end if;
  select * into c from public.chat_conversas where id = p_conv;
  if p_exp is not null and p_exp <> c.exp_ms then
    if c.tipo = 'g' and not exists (select 1 from public.chat_part where conversa_id = p_conv and perfil_id = auth.uid() and admin) then raise exception 'Só os admins do grupo mudam.'; end if;
    update public.chat_conversas set exp_ms = p_exp where id = p_conv;
    perform public._chat_sis(p_conv, case when p_exp = 0 then 'desativou as mensagens temporárias' else 'ativou as mensagens temporárias: ' ||
      case p_exp when 60000 then '1 minuto' when 86400000 then '24 horas' else '48 horas' end end);
  end if;
  if p_tema is not null and p_tema <> c.tema then update public.chat_conversas set tema = left(p_tema, 20) where id = p_conv; perform public._chat_sis(p_conv, 'mudou o tema da conversa'); end if;
  if p_emoji is not null and p_emoji <> c.emoji then update public.chat_conversas set emoji = left(p_emoji, 16) where id = p_conv; perform public._chat_sis(p_conv, 'mudou o emoji rápido'); end if;
end $$;

create or replace function public._chat_guardar(m public.chat_msgs, p_motivo text) returns void language plpgsql security definer set search_path = public as $$
begin
  if public.chat_hc(m.conversa_id) then
    insert into public.chat_guarda (conversa_id, msg, motivo) values (m.conversa_id,
      jsonb_build_object('id', m.id, 'de', m.de, 'criada_em', m.criada_em, 'tipo', m.tipo, 'texto', encode(m.texto, 'base64'), 'dados', m.dados), p_motivo);
  end if;
end $$;
revoke all on function public._chat_guardar(public.chat_msgs, text) from public, anon, authenticated;

-- apagar para todos (só quem enviou)
create or replace function public.chat_apagar(p_msg uuid) returns void language plpgsql security definer set search_path = public as $$
declare m public.chat_msgs;
begin
  select * into m from public.chat_msgs where id = p_msg;
  if m.id is null or m.de <> auth.uid() then raise exception 'Só quem enviou apaga para todos.'; end if;
  perform public._chat_guardar(m, 'apagada');
  update public.chat_msgs set apagada = true, texto = null, dados = '{}'::jsonb where id = p_msg;
  delete from public.chat_fixadas where msg_id = p_msg;
end $$;

-- apagar a conversa para mim
create or replace function public.chat_limpar(p_conv uuid) returns void language plpgsql security definer set search_path = public as $$
declare corte timestamptz; m public.chat_msgs;
begin
  if not public.chat_participa(p_conv) then raise exception 'Você não participa desta conversa.'; end if;
  update public.chat_part set limpo_em = now(), oculta = true, nao_lida = false, lido_ate = now() where conversa_id = p_conv and perfil_id = auth.uid();
  select min(coalesce(limpo_em, '-infinity')) into corte from public.chat_part where conversa_id = p_conv;
  if corte > '-infinity' then
    for m in select * from public.chat_msgs where conversa_id = p_conv and criada_em <= corte loop perform public._chat_guardar(m, 'conversa apagada'); end loop;
    delete from public.chat_msgs where conversa_id = p_conv and criada_em <= corte;
  end if;
end $$;

-- limpeza periódica
create or replace function public.chat_limpeza() returns void language plpgsql security definer set search_path = public as $$
declare m public.chat_msgs;
begin
  for m in select * from public.chat_msgs where expira_em is not null and expira_em <= now() loop
    perform public._chat_guardar(m, 'temporária'); delete from public.chat_msgs where id = m.id;
  end loop;
  delete from public.chat_guarda where guardada_em < now() - interval '3 months';
end $$;
revoke all on function public.chat_limpeza() from public, anon, authenticated;
select cron.unschedule('chat_limpeza') where exists (select 1 from cron.job where jobname = 'chat_limpeza');
select cron.schedule('chat_limpeza', '* * * * *', 'select public.chat_limpeza()');

-- ---------- arquivos ----------
insert into storage.buckets (id, name, public, file_size_limit) values ('chat', 'chat', false, 26214400)
  on conflict (id) do update set file_size_limit = 26214400, public = false;
drop policy if exists chat_arq_ler on storage.objects;
create policy chat_arq_ler on storage.objects for select to authenticated using (bucket_id = 'chat' and (
  ((storage.foldername(name))[1] in ('fig', 'perfil') and public.chat_pode())
  or ((storage.foldername(name))[1] = 'conv' and public.chat_participa(((storage.foldername(name))[2])::uuid))));
drop policy if exists chat_arq_enviar on storage.objects;
create policy chat_arq_enviar on storage.objects for insert to authenticated with check (bucket_id = 'chat' and (
  ((storage.foldername(name))[1] in ('fig', 'perfil') and (storage.foldername(name))[2] = auth.uid()::text and public.chat_pode())
  or ((storage.foldername(name))[1] = 'conv' and public.chat_participa(((storage.foldername(name))[2])::uuid))));
drop policy if exists chat_arq_apagar on storage.objects;
create policy chat_arq_apagar on storage.objects for delete to authenticated using (bucket_id = 'chat' and (storage.foldername(name))[1] in ('fig', 'perfil') and (storage.foldername(name))[2] = auth.uid()::text);

-- ---------- tempo real ----------
alter publication supabase_realtime add table public.chat_msgs, public.chat_part, public.chat_reacoes, public.chat_votos,
  public.chat_fixadas, public.chat_amizades, public.chat_conversas, public.chat_perfis;

grant execute on function public.chat_pode(), public.chat_participa(uuid), public.chat_pessoas(), public.chat_mensagens(uuid, int), public.chat_msg(uuid),
  public.chat_enviar(uuid, text, text, jsonb, uuid, uuid[], boolean), public.chat_privada(uuid), public.chat_grupo(text, uuid[], bigint),
  public.chat_membro(uuid, uuid, text), public.chat_sair(uuid), public.chat_config(uuid, bigint, text, text), public.chat_apagar(uuid), public.chat_limpar(uuid) to authenticated;
revoke execute on function public.chat_pessoas(), public.chat_mensagens(uuid, int), public.chat_msg(uuid), public.chat_enviar(uuid, text, text, jsonb, uuid, uuid[], boolean),
  public.chat_privada(uuid), public.chat_grupo(text, uuid[], bigint), public.chat_membro(uuid, uuid, text), public.chat_sair(uuid),
  public.chat_config(uuid, bigint, text, text), public.chat_apagar(uuid), public.chat_limpar(uuid) from anon;

-- upsert do próprio perfil de chat envia perfil_id (a política mantém na própria linha)
grant update (perfil_id) on public.chat_perfis to authenticated;
