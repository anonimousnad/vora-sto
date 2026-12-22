-- Pesquisas: justificativa obrigatória em perguntas de nota por característica e de opção ("justifica"),
-- pergunta aberta opcional ("opcional"). Na opção, a escolha vem em "opcao" e a justificativa em "texto" (linha item '_obs').
create or replace function public.pesquisa_gravar(p_id uuid, p_eq text, p_closer uuid, p_nome text, pg jsonb, x jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare tp text := coalesce(pg->>'tipo', 'aberta'); it text; v jsonb; txt text := trim(coalesce(x->>'texto', ''));
        sob text := coalesce(' sobre ' || p_nome, ''); jus boolean := coalesce((pg->>'justifica')::boolean, false);
        op text := trim(coalesce(x->>'opcao', x->>'texto', ''));
begin
  if x is null and not (tp = 'aberta' and coalesce((pg->>'opcional')::boolean, false)) then
    raise exception 'Responda todas as perguntas (falta: %).', (pg->>'txt') || sob;
  end if;
  if tp = 'aberta' then
    if length(txt) < 2 then
      if coalesce((pg->>'opcional')::boolean, false) then return; end if;
      raise exception 'Responda todas as perguntas (falta: %).', (pg->>'txt') || sob;
    end if;
    insert into pesquisa_respostas (pesquisa_id, equipe_id, closer_id, pergunta, texto) values (p_id, p_eq, p_closer, pg->>'k', left(txt, 4000));
  elsif tp = 'nota' then
    if (x->>'nota') is null or (x->>'nota')::int not between 0 and 10 then raise exception 'Responda todas as perguntas (falta a nota: %).', (pg->>'txt') || sob; end if;
    insert into pesquisa_respostas (pesquisa_id, equipe_id, closer_id, pergunta, nota, texto) values (p_id, p_eq, p_closer, pg->>'k', (x->>'nota')::int, left(txt, 4000));
  elsif tp = 'opcao' then
    if (x ? 'opcao') then null; else txt := ''; end if;   -- formato antigo: a escolha vinha no texto
    if not exists (select 1 from jsonb_array_elements_text(pg->'opcoes') o where o = op) then raise exception 'Responda todas as perguntas (falta: %).', (pg->>'txt') || sob; end if;
    if jus and length(txt) < 2 then raise exception 'Justifique a resposta: %.', (pg->>'txt') || sob; end if;
    insert into pesquisa_respostas (pesquisa_id, equipe_id, closer_id, pergunta, texto) values (p_id, p_eq, p_closer, pg->>'k', op);
    if length(txt) > 0 then insert into pesquisa_respostas (pesquisa_id, equipe_id, closer_id, pergunta, item, texto) values (p_id, p_eq, p_closer, pg->>'k', '_obs', left(txt, 4000)); end if;
  elsif tp = 'notas' then
    for it in select * from jsonb_array_elements_text(pg->'itens') loop
      v := x->'notas'->it;
      if v is null or jsonb_typeof(v) = 'null' or (v #>> '{}')::int not between 0 and 10 then raise exception 'Dê nota para "%"%.', it, sob; end if;
      insert into pesquisa_respostas (pesquisa_id, equipe_id, closer_id, pergunta, item, nota) values (p_id, p_eq, p_closer, pg->>'k', it, (v #>> '{}')::int);
    end loop;
    if jus and length(txt) < 2 then raise exception 'Justifique as notas%.', sob; end if;
    if length(txt) > 0 then insert into pesquisa_respostas (pesquisa_id, equipe_id, closer_id, pergunta, item, texto) values (p_id, p_eq, p_closer, pg->>'k', '_obs', left(txt, 4000)); end if;
  else
    raise exception 'Tipo de pergunta desconhecido.';
  end if;
end $$;
revoke all on function public.pesquisa_gravar(uuid, text, uuid, text, jsonb, jsonb) from public, anon, authenticated;
