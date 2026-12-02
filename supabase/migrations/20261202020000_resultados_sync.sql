-- VORA STO · recebimento dos resultados enviados pela planilha (Apps Script)
-- A planilha se identifica com uma chave própria; guardamos só o hash.
create table public.integracoes (
  nome text primary key,
  token_hash text not null,
  criado_em timestamptz not null default now(),
  ultimo_envio timestamptz
);
alter table public.integracoes enable row level security;
create policy admin_tudo on public.integracoes for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Gera (ou troca) a chave da planilha. A chave aparece uma única vez.
create or replace function public.gerar_chave_planilha() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare tk text;
begin
  if not public.is_admin() then raise exception 'Sem permissão.'; end if;
  tk := encode(gen_random_bytes(24), 'hex');
  insert into public.integracoes (nome, token_hash) values ('planilha', encode(digest(tk, 'sha256'), 'hex'))
  on conflict (nome) do update set token_hash = excluded.token_hash, criado_em = now();
  return tk;
end $$;
revoke all on function public.gerar_chave_planilha() from public, anon;
grant execute on function public.gerar_chave_planilha() to authenticated;

-- Nome normalizado (sem acento, minúsculo, espaços simples)
create or replace function public.norm_nome(t text) returns text
language sql immutable set search_path = public, extensions as $$
  select regexp_replace(lower(extensions.unaccent(coalesce(t, ''))), '\s+', ' ', 'g')
$$;

create or replace function public.achar_agente(t text) returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select id from (
    select a.id, 1 as p from public.agentes a where public.norm_nome(a.nome) = public.norm_nome(trim(t))
    union all
    select n.agente_id, 2 from public.agente_nomes n where public.norm_nome(n.nome) = public.norm_nome(trim(t))
  ) x order by p limit 1
$$;

create or replace function public.achar_equipe(t text) returns text
language sql stable security definer set search_path = public, extensions as $$
  select e.id from public.equipes e
  where public.norm_nome(e.nome) = public.norm_nome(trim(t))
     or split_part(public.norm_nome(e.nome), ' ', 1) = split_part(public.norm_nome(trim(t)), ' ', 1)
  order by (public.norm_nome(e.nome) = public.norm_nome(trim(t))) desc limit 1
$$;

/* Recebe o envio da planilha.
   p_payload = {
     abas: [{ aba, mes: 'yyyy-mm-01',
              linhas: [{linha, data, marca, agente, auxiliar, equipe, faturamento, potencial, origem, tratativa, primeiro_contato, cadencia}],
              resumo: [{chave, valor}] }],
     closers: [{ data, closer, assumidas, espelhadas }]
   }  */
create or replace function public.sync_resultados(p_token text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare a jsonb; n_linhas int := 0; n_cl int := 0; m date;
begin
  if not exists (select 1 from public.integracoes where nome = 'planilha' and token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')) then
    raise exception 'Chave da planilha inválida.';
  end if;

  for a in select * from jsonb_array_elements(coalesce(p_payload->'abas', '[]'::jsonb)) loop
    m := (a->>'mes')::date;
    delete from public.resultados_contas where aba = a->>'aba';
    insert into public.resultados_contas (aba, linha, mes, data, marca, agente_nome, agente_id, auxiliar_nome, auxiliar_id,
      equipe_nome, equipe_id, faturamento, potencial, origem, tratativa, primeiro_contato, cadencia)
    select a->>'aba', (l->>'linha')::int, m, nullif(l->>'data', '')::date, nullif(l->>'marca', ''),
           l->>'agente', public.achar_agente(l->>'agente'),
           nullif(nullif(trim(l->>'auxiliar'), ''), '-'), public.achar_agente(nullif(nullif(trim(l->>'auxiliar'), ''), '-')),
           l->>'equipe', public.achar_equipe(l->>'equipe'),
           nullif(l->>'faturamento', '')::numeric, nullif(l->>'potencial', ''), nullif(l->>'origem', ''), nullif(l->>'tratativa', ''),
           nullif(l->>'primeiro_contato', '')::date, nullif(l->>'cadencia', '')::int
    from jsonb_array_elements(coalesce(a->'linhas', '[]'::jsonb)) l
    where coalesce(trim(l->>'agente'), '') <> '';
    get diagnostics n_linhas = row_count;

    delete from public.resultados_resumo where mes = m;
    insert into public.resultados_resumo (mes, chave, valor)
    select m, r->>'chave', r->'valor' from jsonb_array_elements(coalesce(a->'resumo', '[]'::jsonb)) r
    on conflict (mes, chave) do update set valor = excluded.valor, sincronizado_em = now();
  end loop;

  insert into public.closers_produtividade (data, closer_id, assumidas, espelhadas)
  select (c->>'data')::date, public.achar_agente(c->>'closer'), coalesce((c->>'assumidas')::int, 0), coalesce((c->>'espelhadas')::int, 0)
  from jsonb_array_elements(coalesce(p_payload->'closers', '[]'::jsonb)) c
  where public.achar_agente(c->>'closer') is not null
  on conflict (data, closer_id) do update set assumidas = excluded.assumidas, espelhadas = excluded.espelhadas;
  get diagnostics n_cl = row_count;

  update public.integracoes set ultimo_envio = now() where nome = 'planilha';
  return jsonb_build_object('ok', true, 'linhas_ultima_aba', n_linhas, 'closers', n_cl);
end $$;
revoke all on function public.sync_resultados(text, jsonb) from public;
grant execute on function public.sync_resultados(text, jsonb) to anon, authenticated;

-- Dados da planilha que não batem com o cadastro (nome de agente/equipe desconhecido)
create or replace view public.resultados_sem_cadastro with (security_invoker = true) as
  select aba, linha, agente_nome, equipe_nome from public.resultados_contas where agente_id is null or equipe_id is null;
