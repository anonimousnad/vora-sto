-- VORA STO · Closer na gestão dos agentes do escopo (equipe que atende, ou todos se for geral):
--   atribui tarefas, vê as ocorrências, vê os feedbacks da equipe e registra feedback aplicado (como o head).
drop policy if exists tarefas_closer on public.tarefas;
create policy tarefas_closer on public.tarefas for all to authenticated
  using (public.meu_perfil() = 'closer' and agente_id is not null and exists (select 1 from agentes a where a.id = agente_id and a.papel = 'agente' and public.pode_ver_agente(a.id)))
  with check (public.meu_perfil() = 'closer' and agente_id is not null and exists (select 1 from agentes a where a.id = agente_id and a.papel = 'agente' and public.pode_ver_agente(a.id)));

drop policy if exists oc_closer_equipe on public.ocorrencias;
create policy oc_closer_equipe on public.ocorrencias for select to authenticated
  using (public.meu_perfil() = 'closer' and agente_id is distinct from public.meu_agente()
         and exists (select 1 from agentes a where a.id = agente_id and a.papel = 'agente') and public.pode_ver_agente(agente_id));

drop policy if exists closer_equipe on public.feedbacks;
create policy closer_equipe on public.feedbacks for select to authenticated
  using (public.meu_perfil() = 'closer' and public.pode_ver_agente(agente_id));
drop policy if exists closer_registra on public.feedbacks;
create policy closer_registra on public.feedbacks for insert to authenticated
  with check (public.meu_perfil() = 'closer' and atribuido_a = public.minha_atribuicao()
              and status = 'aplicado' and public.pode_ver_agente(agente_id));
