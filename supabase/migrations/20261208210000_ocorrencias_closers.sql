-- VORA STO · Ocorrências também para closers (erro técnico ou administrativa); multa entra no salário do closer.
--   O head registra para agentes e para o closer que atende a equipe dele; o closer vê as próprias ocorrências decididas.

drop policy if exists oc_criar on public.ocorrencias;
create policy oc_criar on public.ocorrencias for insert to authenticated
  with check (criado_por = auth.uid() and (
    public.meu_perfil() in ('suporte', 'diretoria')
    or (public.meu_perfil() = 'lider' and exists (select 1 from agentes a where a.id = agente_id and coalesce(a.equipe_id, a.escopo_equipe_id) = public.minha_equipe()))));

drop policy if exists oc_closer on public.ocorrencias;
create policy oc_closer on public.ocorrencias for select to authenticated
  using (public.meu_perfil() = 'closer' and agente_id = public.meu_agente()
         and (desconto > 0 or (providencia is not null and providencia <> 'Sem providência')));
