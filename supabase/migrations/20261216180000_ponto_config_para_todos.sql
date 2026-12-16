-- VORA STO · Todos os logados leem se o ponto está ativo e os horários do ponto
--   (antes agentes não liam essas chaves, e o "Meu ponto" não aparecia para eles).
drop policy if exists cfg_ponto on public.configuracoes;
create policy cfg_ponto on public.configuracoes for select to authenticated
  using (chave in ('ponto_ativo', 'ponto_horarios'));
