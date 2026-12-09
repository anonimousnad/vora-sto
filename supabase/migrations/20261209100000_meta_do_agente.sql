-- VORA STO · O agente lê a própria meta individual (meta_agente:<nome>) para o gráfico "Minha evolução".
--   Só a dele: a chave precisa bater com o nome do agente (ou um dos nomes alternativos), sem acento e em maiúsculas.

create or replace function public.nome_chave(p text) returns text language sql immutable as $$
  select upper(regexp_replace(trim(translate(coalesce(p, ''),
    'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN')), '\s+', ' ', 'g'))
$$;

drop policy if exists agente_minha_meta on public.resultados_resumo;
create policy agente_minha_meta on public.resultados_resumo for select to authenticated
  using (public.sou_agente() and chave like 'meta\_agente:%' and substr(chave, 13) in (
    select public.nome_chave(a.nome) from public.agentes a where a.id = public.meu_agente()
    union select public.nome_chave(n.nome) from public.agente_nomes n where n.agente_id = public.meu_agente()));
