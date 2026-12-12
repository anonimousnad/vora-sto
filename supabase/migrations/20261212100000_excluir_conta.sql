-- Excluir conta (só STO): apaga o login e o perfil. Serve para conta criada por engano (ex.: link usado pela pessoa errada);
-- depois disso a pessoa pode receber um link de acesso novo. Não exclui a própria conta.
create or replace function public.excluir_conta(p_id uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then raise exception 'Só o STO pode excluir contas.'; end if;
  if p_id = auth.uid() then raise exception 'Você não pode excluir a própria conta.'; end if;
  if not exists (select 1 from public.perfis where id = p_id) then raise exception 'Conta não encontrada.'; end if;
  update public.funcionarios set perfil_id = null where perfil_id = p_id;
  delete from public.convites where usuario_id = p_id;
  delete from auth.users where id = p_id;   -- o perfil e o que é só dele saem junto
end $$;
revoke all on function public.excluir_conta(uuid) from public;
grant execute on function public.excluir_conta(uuid) to authenticated;
