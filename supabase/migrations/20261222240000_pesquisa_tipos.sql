-- Pesquisas: novos tipos de pergunta.
--   aberta: texto obrigatório
--   nota:   0 a 10 (texto opcional)
--   notas:  várias características, cada uma de 0 a 10 (itens), com "por quê" opcional
--   opcao:  uma das opções (opcoes)
-- Cada característica vira uma linha (item); o "por quê" fica no item '_obs'.
alter table public.pesquisa_respostas add column if not exists item text;
alter table public.pesquisa_respostas alter column texto set default '';

-- grava a resposta de uma pergunta (usada para cada closer ou para a pergunta geral)
create or replace function public.pesquisa_gravar(p_id uuid, p_eq text, p_closer uuid, p_nome text, pg jsonb, x jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare tp text := coalesce(pg->>'tipo', 'aberta'); it text; v jsonb; txt text := trim(coalesce(x->>'texto', '')); sob text := coalesce(' sobre ' || p_nome, '');
begin
  if x is null then raise exception 'Responda todas as perguntas (falta: %).', (pg->>'txt') || sob; end if;
  if tp = 'aberta' then
    if length(txt) < 2 then raise exception 'Responda todas as perguntas (falta: %).', (pg->>'txt') || sob; end if;
    insert into pesquisa_respostas (pesquisa_id, equipe_id, closer_id, pergunta, texto) values (p_id, p_eq, p_closer, pg->>'k', left(txt, 4000));
  elsif tp = 'nota' then
    if (x->>'nota') is null or (x->>'nota')::int not between 0 and 10 then raise exception 'Responda todas as perguntas (falta a nota: %).', (pg->>'txt') || sob; end if;
    insert into pesquisa_respostas (pesquisa_id, equipe_id, closer_id, pergunta, nota, texto) values (p_id, p_eq, p_closer, pg->>'k', (x->>'nota')::int, left(txt, 4000));
  elsif tp = 'opcao' then
    if not exists (select 1 from jsonb_array_elements_text(pg->'opcoes') o where o = txt) then raise exception 'Responda todas as perguntas (falta: %).', (pg->>'txt') || sob; end if;
    insert into pesquisa_respostas (pesquisa_id, equipe_id, closer_id, pergunta, texto) values (p_id, p_eq, p_closer, pg->>'k', txt);
  elsif tp = 'notas' then
    for it in select * from jsonb_array_elements_text(pg->'itens') loop
      v := x->'notas'->it;
      if v is null or jsonb_typeof(v) = 'null' or (v #>> '{}')::int not between 0 and 10 then raise exception 'Dê nota para "%"%.', it, sob; end if;
      insert into pesquisa_respostas (pesquisa_id, equipe_id, closer_id, pergunta, item, nota) values (p_id, p_eq, p_closer, pg->>'k', it, (v #>> '{}')::int);
    end loop;
    if length(txt) > 0 then insert into pesquisa_respostas (pesquisa_id, equipe_id, closer_id, pergunta, item, texto) values (p_id, p_eq, p_closer, pg->>'k', '_obs', left(txt, 4000)); end if;
  else
    raise exception 'Tipo de pergunta desconhecido.';
  end if;
end $$;
revoke all on function public.pesquisa_gravar(uuid, text, uuid, text, jsonb, jsonb) from public, anon, authenticated;

create or replace function public.responder_pesquisa(p_id uuid, p_resp jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare q pesquisas; eq text; pg jsonb; c record; x jsonb;
begin
  if public.meu_perfil() <> 'agente' then raise exception 'Esta pesquisa é para os agentes.'; end if;
  select * into q from pesquisas where id = p_id for share;
  if not found or not q.aberta then raise exception 'Esta pesquisa não está aberta.'; end if;
  select a.equipe_id into eq from perfis p join agentes a on a.id = p.agente_id where p.id = auth.uid() and a.ativo;
  if eq is null then raise exception 'Seu cadastro não tem equipe.'; end if;
  insert into pesquisa_respondeu (pesquisa_id, perfil_id) values (p_id, auth.uid()) on conflict do nothing;
  if not found then raise exception 'Você já respondeu esta pesquisa.'; end if;
  for pg in select * from jsonb_array_elements(q.perguntas) loop
    if coalesce((pg->>'closer')::boolean, false) then
      for c in select * from pesquisa_closers_da_equipe(eq) loop
        select e into x from jsonb_array_elements(p_resp) e where e->>'k' = pg->>'k' and e->>'closer_id' = c.id::text limit 1;
        perform pesquisa_gravar(p_id, eq, c.id, c.nome, pg, x);
      end loop;
    else
      select e into x from jsonb_array_elements(p_resp) e where e->>'k' = pg->>'k' and coalesce(e->>'closer_id', '') = '' limit 1;
      perform pesquisa_gravar(p_id, eq, null, null, pg, x);
    end if;
  end loop;
end $$;

-- respostas de uma pergunta, embaralhadas (filtros: closer, equipe)
create or replace function public.pesquisa_bloco(p_id uuid, p_ks text[], p_closer uuid, p_geral boolean, p_eq text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('k', k, 'respostas',
    (select coalesce(jsonb_agg(jsonb_build_object('t', nullif(r.texto, ''), 'n', r.nota, 'i', r.item) order by random()), '[]')
       from pesquisa_respostas r where r.pesquisa_id = p_id and r.pergunta = k
        and (case when p_geral then r.closer_id is null else r.closer_id = p_closer end)
        and (p_eq is null or r.equipe_id = p_eq))) order by o), '[]')
  from unnest(p_ks) with ordinality as u(k, o)
$$;
revoke all on function public.pesquisa_bloco(uuid, text[], uuid, boolean, text) from public, anon, authenticated;

-- quantas pessoas responderam (conta uma linha por pessoa: pergunta de linha única)
create or replace function public.pesquisa_conta(p_id uuid, p_closer uuid, p_geral boolean, p_eq text)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from pesquisa_respostas r, pesquisas q
   where q.id = p_id and r.pesquisa_id = p_id and (p_eq is null or r.equipe_id = p_eq)
     and (case when p_geral then r.closer_id is null else r.closer_id = p_closer end)
     and r.item is null
     and r.pergunta = (select e->>'k' from jsonb_array_elements(q.perguntas) e
                        where coalesce((e->>'closer')::boolean, false) = not p_geral and coalesce(e->>'tipo', 'aberta') <> 'notas' limit 1)
$$;
revoke all on function public.pesquisa_conta(uuid, uuid, boolean, text) from public, anon, authenticated;

create or replace function public.pesquisa_resultados(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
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
  elsif pf = 'lider' then
    eq := public.minha_equipe();
    nresp := coalesce(pesquisa_conta(p_id, null, true, eq), 0);
    if eq is null or nresp < q.minimo then return jsonb_build_object('papel', pf, 'n', nresp, 'minimo', q.minimo, 'bloqueado', true); end if;
    out := jsonb_build_object('papel', pf, 'n', nresp, 'minimo', q.minimo, 'geral', pesquisa_bloco(p_id, kg, null, true, eq), 'closers', '[]'::jsonb);
    for c in select * from pesquisa_closers_da_equipe(eq) loop
      out := jsonb_set(out, '{closers}', (out->'closers') || jsonb_build_array(jsonb_build_object('id', c.id, 'nome', c.nome,
               'n', pesquisa_conta(p_id, c.id, false, eq), 'perguntas', pesquisa_bloco(p_id, kc, c.id, false, eq))));
    end loop;
    return out;
  elsif pf in ('admin', 'diretoria') then
    nresp := pesquisa_conta(p_id, null, true, null);
    if nresp < q.minimo then return jsonb_build_object('papel', pf, 'n', nresp, 'minimo', q.minimo, 'bloqueado', true); end if;
    out := jsonb_build_object('papel', pf, 'n', nresp, 'minimo', q.minimo, 'geral', pesquisa_bloco(p_id, kg, null, true, null), 'closers', '[]'::jsonb);
    for c in select a.id, a.nome from agentes a where a.papel = 'closer' and a.ativo order by a.escopo_equipe_id is null, a.nome loop
      nresp := pesquisa_conta(p_id, c.id, false, null);
      out := jsonb_set(out, '{closers}', (out->'closers') || jsonb_build_array(case when nresp < q.minimo
               then jsonb_build_object('id', c.id, 'nome', c.nome, 'n', nresp, 'bloqueado', true)
               else jsonb_build_object('id', c.id, 'nome', c.nome, 'n', nresp, 'perguntas', pesquisa_bloco(p_id, kc, c.id, false, null)) end));
    end loop;
    return out;
  end if;
  return jsonb_build_object('papel', pf, 'bloqueado', true, 'sem_acesso', true);
end $$;
