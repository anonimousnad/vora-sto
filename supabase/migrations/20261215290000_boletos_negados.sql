-- VORA STO · Boletos e negados (carência de clientes) + código da venda (coluna "Cód" da planilha)
-- · O agente (ou closer) registra o cliente para quem gerou boleto ou passou um negado: nome, e-mail, tipo e data.
-- · A carência vale até o fim do 7º dia depois da data (ex.: 15/12 → até 22/12, 23:59). Depois, qualquer um pode ativar.
-- · Lista com busca. Agentes e closers veem só o que está em carência (e-mail dos outros parcial); vencidos e ativados: suporte e gestão.
-- · "Ativo": o próprio agente marca os seus (só tira da lista). Se ele não souber, o suporte marca e informa o Cód da conta.
--   Quem é dono da conta continua sendo o da planilha: se precisar, o suporte troca o agente lá.

-- (limpeza de uma versão de teste que não chegou a ir para o banco)
drop trigger if exists conta_transferida on public.resultados_contas;
drop function if exists public.conta_transferida();
drop function if exists public.confirmar_ativacao(uuid, uuid);
drop function if exists public.boleto_contas_possiveis(uuid);

-- código da venda, que vem da coluna "Cód" da planilha
alter table public.resultados_contas add column if not exists codigo text;
create index if not exists rc_codigo on public.resultados_contas (upper(codigo));

create table if not exists public.boletos_negados (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('boleto', 'negado')),
  cliente_nome text not null,
  cliente_email text not null,
  gerado_em date not null,
  ate date generated always as (gerado_em + 7) stored,
  agente_id uuid not null references public.agentes(id),
  perfil_id uuid references public.perfis(id) on delete set null,
  obs text,
  situacao text not null default 'aberto' check (situacao in ('aberto', 'ativado', 'cancelado')),
  ativado_quem text check (ativado_quem in ('proprio', 'suporte')),
  conta_codigo text,
  conta_agente text,          -- agente da conta na planilha no momento da marcação
  conta_data date,
  ativado_por uuid references public.perfis(id) on delete set null,
  ativado_em timestamptz,
  criado_em timestamptz not null default now()
);
create index if not exists bn_email on public.boletos_negados (lower(cliente_email));

create or replace function public.ve_boletos() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('agente', 'closer', 'lider', 'admin', 'diretoria', 'suporte'), false) $$;
create or replace function public.gere_boletos() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('admin', 'suporte'), false) $$;
revoke all on function public.ve_boletos() from public, anon;
revoke all on function public.gere_boletos() from public, anon;
grant execute on function public.ve_boletos() to authenticated;
grant execute on function public.gere_boletos() to authenticated;

alter table public.boletos_negados enable row level security;
-- leitura direta (com e-mail completo): o próprio registro, suporte e gestão. Agentes e closers usam boletos_lista().
drop policy if exists bn_ver on public.boletos_negados;
create policy bn_ver on public.boletos_negados for select to authenticated
  using (perfil_id = auth.uid() or public.gere_boletos() or coalesce(public.meu_perfil() in ('lider', 'diretoria'), false));
drop policy if exists bn_ger on public.boletos_negados;
create policy bn_ger on public.boletos_negados for update to authenticated using (public.gere_boletos()) with check (public.gere_boletos());
drop policy if exists bn_apagar on public.boletos_negados;
create policy bn_apagar on public.boletos_negados for delete to authenticated using (public.gere_boletos());
grant select, update, delete on public.boletos_negados to authenticated;

-- e-mail parcial: mari***@gmail.com
create or replace function public.email_parcial(e text) returns text language sql immutable set search_path = public as $$
  select case when position('@' in coalesce(e, '')) > 1 then left(split_part(e, '@', 1), least(4, greatest(1, length(split_part(e, '@', 1)) - 1))) || '***@' || split_part(e, '@', 2) else '***' end $$;

drop function if exists public.boletos_lista(text);
create or replace function public.boletos_lista(p_busca text default null)
returns table (id uuid, tipo text, cliente_nome text, cliente_email text, gerado_em date, ate date, situacao text, em_carencia boolean,
               responsavel text, equipe text, meu boolean, obs text, ativado_quem text, conta_codigo text, conta_agente text, conta_data date, criado_em timestamptz)
language sql stable security definer set search_path = public as $$
  select b.id, b.tipo, b.cliente_nome,
         case when b.perfil_id = auth.uid() or public.gere_boletos() or public.meu_perfil() in ('lider', 'diretoria') then b.cliente_email else public.email_parcial(b.cliente_email) end,
         b.gerado_em, b.ate, b.situacao,
         b.situacao = 'aberto' and (now() at time zone 'America/Sao_Paulo')::date <= b.ate,
         a.nome, e.nome, b.perfil_id = auth.uid(),
         case when b.perfil_id = auth.uid() or public.gere_boletos() or public.meu_perfil() in ('lider', 'diretoria') then b.obs end,
         b.ativado_quem, b.conta_codigo, b.conta_agente, b.conta_data, b.criado_em
    from boletos_negados b join agentes a on a.id = b.agente_id left join equipes e on e.id = a.equipe_id
   where public.ve_boletos() and b.situacao <> 'cancelado'
     -- agentes e closers: só o que está em carência
     and (public.meu_perfil() not in ('agente', 'closer') or (b.situacao = 'aberto' and (now() at time zone 'America/Sao_Paulo')::date <= b.ate))
     and (coalesce(trim(p_busca), '') = ''
          or public.nome_chave(b.cliente_nome) like '%' || public.nome_chave(p_busca) || '%'
          or lower(b.cliente_email) like '%' || lower(trim(p_busca)) || '%')
   order by (b.situacao = 'aberto' and (now() at time zone 'America/Sao_Paulo')::date <= b.ate) desc, b.gerado_em desc, b.criado_em desc
   limit 500
$$;
revoke all on function public.boletos_lista(text) from public, anon;
grant execute on function public.boletos_lista(text) to authenticated;

create or replace function public.registrar_boleto(p_tipo text, p_nome text, p_email text, p_data date, p_obs text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare ag uuid := public.meu_agente(); hoje date := (now() at time zone 'America/Sao_Paulo')::date; em text := lower(trim(coalesce(p_email, ''))); x record; novo uuid;
begin
  if public.meu_perfil() not in ('agente', 'closer') or ag is null then raise exception 'Só agentes e closers registram boletos e negados.'; end if;
  if p_tipo not in ('boleto', 'negado') then raise exception 'Tipo inválido.'; end if;
  if length(trim(coalesce(p_nome, ''))) < 5 or position(' ' in trim(p_nome)) = 0 then raise exception 'Informe o nome completo do cliente.'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail do cliente inválido.'; end if;
  if p_data is null or p_data > hoje or p_data < hoje - 7 then raise exception 'A data precisa ser de hoje ou dos últimos 7 dias.'; end if;
  select b.ate, a.nome into x from boletos_negados b join agentes a on a.id = b.agente_id
   where lower(b.cliente_email) = em and b.situacao = 'aberto' and b.ate >= hoje order by b.ate desc limit 1;
  if found then raise exception 'Este cliente já está em carência com % até %.', x.nome, to_char(x.ate, 'DD/MM'); end if;
  insert into boletos_negados (tipo, cliente_nome, cliente_email, gerado_em, agente_id, perfil_id, obs)
  values (p_tipo, trim(p_nome), em, p_data, ag, auth.uid(), nullif(trim(coalesce(p_obs, '')), '')) returning id into novo;
  return novo;
end $$;
revoke all on function public.registrar_boleto(text, text, text, date, text) from public, anon;
grant execute on function public.registrar_boleto(text, text, text, date, text) to authenticated;

create or replace function public.cancelar_boleto(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update boletos_negados set situacao = 'cancelado' where id = p_id and situacao = 'aberto' and (perfil_id = auth.uid() or public.gere_boletos());
  if not found then raise exception 'Registro não encontrado ou já tratado.'; end if;
end $$;
revoke all on function public.cancelar_boleto(uuid) from public, anon;
grant execute on function public.cancelar_boleto(uuid) to authenticated;

-- marcar como ativo: o próprio agente (só tira da lista) ou o suporte (com o Cód da conta)
create or replace function public.marcar_boleto_ativo(p_id uuid, p_codigo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare b boletos_negados; c resultados_contas; cod text := upper(nullif(trim(coalesce(p_codigo, '')), '')); resp text;
begin
  select * into b from boletos_negados where id = p_id for update;
  if not found or b.situacao <> 'aberto' then raise exception 'Registro não encontrado ou já tratado.'; end if;
  if b.perfil_id = auth.uid() and not public.gere_boletos() then
    update boletos_negados set situacao = 'ativado', ativado_quem = 'proprio', ativado_por = auth.uid(), ativado_em = now() where id = p_id;
    return jsonb_build_object('ok', true);
  end if;
  if not public.gere_boletos() then raise exception 'Só quem registrou, o suporte ou o STO marcam como ativo.'; end if;
  if cod is null then raise exception 'Informe o Cód da conta.'; end if;
  select * into c from resultados_contas where upper(codigo) = cod order by data desc limit 1;
  if not found then raise exception 'Nenhuma conta com o Cód %. Confira na planilha (a conta aparece aqui depois do próximo envio).', cod; end if;
  select nome into resp from agentes where id = b.agente_id;
  update boletos_negados set situacao = 'ativado', ativado_quem = 'suporte', conta_codigo = cod, conta_agente = c.agente_nome, conta_data = c.data,
         ativado_por = auth.uid(), ativado_em = now() where id = p_id;
  return jsonb_build_object('ok', true, 'conta_agente', c.agente_nome, 'conta_data', c.data, 'responsavel', resp,
         'mesmo_agente', c.agente_id = b.agente_id, 'na_carencia', c.data between b.gerado_em and b.ate);
end $$;
revoke all on function public.marcar_boleto_ativo(uuid, text) from public, anon;
grant execute on function public.marcar_boleto_ativo(uuid, text) to authenticated;

-- envio da planilha: agora traz o Cód de cada venda
create or replace function public.sync_resultados(p_token text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare a jsonb; n_linhas int := 0; n_cl int := 0; m date; meses date[] := '{}';
begin
  if not exists (select 1 from public.integracoes where nome = 'planilha' and token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')) then
    raise exception 'Chave da planilha inválida.';
  end if;

  for a in select * from jsonb_array_elements(coalesce(p_payload->'abas', '[]'::jsonb)) loop
    m := (a->>'mes')::date; meses := meses || m;
    delete from public.resultados_contas where aba = a->>'aba';
    insert into public.resultados_contas (aba, linha, mes, data, marca, agente_nome, agente_id, auxiliar_nome, auxiliar_id,
      equipe_nome, equipe_id, faturamento, potencial, origem, tratativa, primeiro_contato, cadencia, hora, criacao, codigo)
    select a->>'aba', (l->>'linha')::int, m, nullif(l->>'data', '')::date, nullif(l->>'marca', ''),
           l->>'agente', public.achar_agente(l->>'agente'),
           nullif(nullif(trim(l->>'auxiliar'), ''), '-'), public.achar_agente(nullif(nullif(trim(l->>'auxiliar'), ''), '-')),
           l->>'equipe', public.achar_equipe(l->>'equipe'),
           nullif(l->>'faturamento', '')::numeric, nullif(l->>'potencial', ''), nullif(l->>'origem', ''), nullif(l->>'tratativa', ''),
           nullif(l->>'primeiro_contato', '')::date, nullif(l->>'cadencia', '')::int,
           case when coalesce(l->>'hora', '') ~ '^\d{1,2}:\d{2}' then (l->>'hora')::time end,
           case when coalesce(l->>'criacao', '') ~ '^\d{4}-\d{2}-\d{2}' then (l->>'criacao')::date end,
           nullif(upper(trim(coalesce(l->>'codigo', ''))), '')
    from jsonb_array_elements(coalesce(a->'linhas', '[]'::jsonb)) l
    where coalesce(trim(l->>'agente'), '') <> '';
    get diagnostics n_linhas = row_count;

    delete from public.resultados_resumo where mes = m;
    insert into public.resultados_resumo (mes, chave, valor)
    select m, r->>'chave', r->'valor' from jsonb_array_elements(coalesce(a->'resumo', '[]'::jsonb)) r
    on conflict (mes, chave) do update set valor = excluded.valor, sincronizado_em = now();
  end loop;

  insert into public.closers_produtividade (data, closer_id, assumidas, espelhadas, prospectos)
  select (c->>'data')::date, public.achar_agente(c->>'closer'), coalesce((c->>'assumidas')::int, 0), coalesce((c->>'espelhadas')::int, 0),
         case when coalesce(c->>'prospectos', '') ~ '^\d+$' then (c->>'prospectos')::int end
  from jsonb_array_elements(coalesce(p_payload->'closers', '[]'::jsonb)) c
  where public.achar_agente(c->>'closer') is not null
  on conflict (data, closer_id) do update set assumidas = excluded.assumidas, espelhadas = excluded.espelhadas,
    prospectos = coalesce(excluded.prospectos, closers_produtividade.prospectos);
  get diagnostics n_cl = row_count;

  foreach m in array meses loop perform public.gerar_promocoes(m); end loop;

  update public.integracoes set ultimo_envio = now() where nome = 'planilha';
  return jsonb_build_object('ok', true, 'linhas_ultima_aba', n_linhas, 'closers', n_cl);
end $$;
revoke all on function public.sync_resultados(text, jsonb) from public;
grant execute on function public.sync_resultados(text, jsonb) to anon, authenticated;
