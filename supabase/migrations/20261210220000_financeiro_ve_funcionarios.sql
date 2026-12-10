-- VORA STO · Financeiro vê as fichas dos funcionários (salário inicial, setor e cargo) para montar a folha de todos,
--   inclusive da equipe interna (financeiro, suporte, TI, diretoria). Continua sem editar as fichas.
create or replace function public.ve_funcionario(p_equipe text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('suporte', 'diretoria', 'admin', 'financeiro')
         or (public.meu_perfil() = 'lider' and p_equipe is not null and p_equipe = public.minha_equipe()), false) $$;
drop policy if exists setores_ver on public.setores;
create policy setores_ver on public.setores for select to authenticated using (coalesce(public.meu_perfil() in ('suporte', 'diretoria', 'lider', 'financeiro', 'admin'), false));
