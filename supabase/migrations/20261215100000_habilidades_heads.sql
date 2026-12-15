-- Habilidades: o head avalia e ajusta o estágio dos agentes da própria equipe (o STO continua com tudo).
drop policy if exists hab_lider_insere on public.avaliacoes_habilidade;
create policy hab_lider_insere on public.avaliacoes_habilidade for insert to authenticated
  with check (public.meu_perfil() = 'lider' and public.pode_ver_agente(agente_id) and por = auth.uid());
drop policy if exists hab_lider_ajuste on public.avaliacoes_habilidade;
create policy hab_lider_ajuste on public.avaliacoes_habilidade for delete to authenticated
  using (public.meu_perfil() = 'lider' and public.pode_ver_agente(agente_id) and origem = 'ajuste');
