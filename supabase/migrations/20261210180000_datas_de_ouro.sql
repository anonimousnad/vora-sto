-- VORA STO · Datas de ouro: data de criação do lead no CRM (coluna CRIAÇÃO da planilha de resultados).
--   Mostra em que dias entraram os leads que mais viraram contas.
alter table public.resultados_contas add column if not exists criacao date;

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
      equipe_nome, equipe_id, faturamento, potencial, origem, tratativa, primeiro_contato, cadencia, hora, criacao)
    select a->>'aba', (l->>'linha')::int, m, nullif(l->>'data', '')::date, nullif(l->>'marca', ''),
           l->>'agente', public.achar_agente(l->>'agente'),
           nullif(nullif(trim(l->>'auxiliar'), ''), '-'), public.achar_agente(nullif(nullif(trim(l->>'auxiliar'), ''), '-')),
           l->>'equipe', public.achar_equipe(l->>'equipe'),
           nullif(l->>'faturamento', '')::numeric, nullif(l->>'potencial', ''), nullif(l->>'origem', ''), nullif(l->>'tratativa', ''),
           nullif(l->>'primeiro_contato', '')::date, nullif(l->>'cadencia', '')::int,
           case when coalesce(l->>'hora', '') ~ '^\d{1,2}:\d{2}' then (l->>'hora')::time end,
           case when coalesce(l->>'criacao', '') ~ '^\d{4}-\d{2}-\d{2}' then (l->>'criacao')::date end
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
