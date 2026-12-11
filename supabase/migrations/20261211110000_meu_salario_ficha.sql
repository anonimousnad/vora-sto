-- VORA STO · Meu perfil: sem salário definido no Financeiro, vale o salário da ficha da própria pessoa em Funcionários
--   (a pessoa não lê a tabela de fichas; esta função devolve só o próprio salário).
create or replace function public.meu_salario_ficha() returns numeric
language sql stable security definer set search_path = public as $$
  select f.salario from funcionarios f
   where f.status <> 'desligado' and f.salario is not null
     and ((public.meu_agente() is not null and f.agente_id = public.meu_agente()) or f.perfil_id = auth.uid())
   order by (f.perfil_id = auth.uid()) desc limit 1
$$;
revoke all on function public.meu_salario_ficha() from public, anon;
grant execute on function public.meu_salario_ficha() to authenticated;
