-- VORA STO · O T.I. só responde chamados; não abre.
drop policy if exists ch_abrir on public.chamados;
create policy ch_abrir on public.chamados for insert to authenticated
  with check (coalesce(public.meu_perfil() not in ('candidato', 'ti'), false));
