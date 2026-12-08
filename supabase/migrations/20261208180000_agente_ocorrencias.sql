-- VORA STO · Agente vê as próprias ocorrências já decididas (advertências, multas, suspensões…),
-- numa página separada do Meu perfil. Ocorrência ainda sem decisão ou "Sem providência" não aparece para ele.
-- O catálogo de erros passa a ser lido por todos os perfis (é a lista de erros, sem dado de ninguém).

drop policy if exists oc_agente on public.ocorrencias;
create policy oc_agente on public.ocorrencias for select to authenticated
  using (public.sou_agente() and agente_id = public.meu_agente()
         and (desconto > 0 or (providencia is not null and providencia <> 'Sem providência')));

drop policy if exists leitura_todos on public.erros_catalogo;
create policy leitura_todos on public.erros_catalogo for select to authenticated using (public.meu_perfil() is not null);
