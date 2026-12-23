-- Pesquisas: heads, STO e diretoria veem todas as respostas, de todos os closers, com o nome de quem respondeu.
-- O closer vê só as respostas sobre ele mesmo (e as perguntas marcadas para closers), sem nomes.
create or replace function public.pesquisa_resultados(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare pf text := public.meu_perfil(); q pesquisas; meu uuid; eq text; out jsonb; nresp int; c record;
        kc text[]; kg text[]; kv text[];
begin
  select * into q from pesquisas where id = p_id; if not found then return null; end if;
  select array_agg(e->>'k') filter (where coalesce((e->>'closer')::boolean, false)),
         array_agg(e->>'k') filter (where not coalesce((e->>'closer')::boolean, false)),
         array_agg(e->>'k') filter (where coalesce((e->>'closers_veem')::boolean, false))
    into kc, kg, kv from jsonb_array_elements(q.perguntas) e;
  if pf = 'closer' then
    select p.agente_id into meu from perfis p where p.id = auth.uid();
    nresp := pesquisa_conta(p_id, meu, false, null);
    if nresp < q.minimo then return jsonb_build_object('papel', pf, 'n', nresp, 'minimo', q.minimo, 'bloqueado', true); end if;
    eq := (select escopo_equipe_id from agentes where id = meu);
    return jsonb_build_object('papel', pf, 'n', nresp, 'minimo', q.minimo,
      'closers', jsonb_build_array(jsonb_build_object('id', meu, 'nome', (select nome from agentes where id = meu), 'n', nresp, 'perguntas', pesquisa_bloco(p_id, kc, meu, false, null))),
      'geral', pesquisa_bloco(p_id, coalesce(kv, '{}'), null, true, eq));
  elsif pf in ('admin', 'diretoria', 'lider') then
    nresp := pesquisa_conta(p_id, null, true, null);
    if nresp < q.minimo then return jsonb_build_object('papel', pf, 'n', nresp, 'minimo', q.minimo, 'bloqueado', true); end if;
    out := jsonb_build_object('papel', pf, 'n', nresp, 'minimo', q.minimo, 'geral', pesquisa_bloco(p_id, kg, null, true, null, true), 'closers', '[]'::jsonb, 'nomes', true);
    for c in select a.id, a.nome from agentes a where a.papel = 'closer' and a.ativo order by a.escopo_equipe_id is null, a.nome loop
      nresp := pesquisa_conta(p_id, c.id, false, null);
      out := jsonb_set(out, '{closers}', (out->'closers') || jsonb_build_array(case when nresp < q.minimo
               then jsonb_build_object('id', c.id, 'nome', c.nome, 'n', nresp, 'bloqueado', true)
               else jsonb_build_object('id', c.id, 'nome', c.nome, 'n', nresp, 'perguntas', pesquisa_bloco(p_id, kc, c.id, false, null, true)) end));
    end loop;
    return out;
  end if;
  return jsonb_build_object('papel', pf, 'bloqueado', true, 'sem_acesso', true);
end $$;
