-- VORA STO · Acessos e contas também para o financeiro (mesmas regras do T.I.):
--   links de primeiro acesso e de nova senha, ativar e desativar contas; contas do STO e da diretoria continuam só com o STO.
--   e_ti() só é usada por ti_contas, criar_convite, criar_redefinicao e ti_conta_ativa.
create or replace function public.e_ti() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('ti', 'financeiro'), false) $$;
