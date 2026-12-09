-- VORA STO · O STO também cadastra e edita o inventário (junto com o financeiro e a TI).
create or replace function public.inv_gere() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('financeiro', 'ti', 'admin'), false) $$;
