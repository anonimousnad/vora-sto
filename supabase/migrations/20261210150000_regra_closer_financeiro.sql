-- VORA STO · Regra do closer (agentes da meta de contas e faturamento pelos auxílios) fica no Financeiro:
--   quem edita salários e comissões (financeiro, diretoria e suporte) define; o resto do cadastro do closer não muda.
create or replace function public.definir_regra_closer(p_closer uuid, p_agentes uuid[], p_fat_auxilios boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.edita_remuneracao() then raise exception 'Sem permissão.'; end if;
  update agentes set meta_agentes = case when coalesce(array_length(p_agentes, 1), 0) = 0 then null else p_agentes end,
                     fat_auxilios = coalesce(p_fat_auxilios, false)
   where id = p_closer and papel = 'closer';
  if not found then raise exception 'Closer não encontrado.'; end if;
end $$;
revoke all on function public.definir_regra_closer(uuid, uuid[], boolean) from public, anon;
grant execute on function public.definir_regra_closer(uuid, uuid[], boolean) to authenticated;
