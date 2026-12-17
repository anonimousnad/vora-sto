-- Habilidades: "não avaliar" (origem 'na') com justificativa — fica fora das médias, gaps e relatórios.
alter table public.avaliacoes_habilidade drop constraint if exists avaliacoes_habilidade_origem_check;
alter table public.avaliacoes_habilidade add constraint avaliacoes_habilidade_origem_check check (origem in ('rubrica','ajuste','na'));
drop policy if exists hab_lider_ajuste on public.avaliacoes_habilidade;
create policy hab_lider_ajuste on public.avaliacoes_habilidade for delete to authenticated
  using (public.meu_perfil() = 'lider' and public.pode_ver_agente(agente_id) and origem in ('ajuste','na'));
