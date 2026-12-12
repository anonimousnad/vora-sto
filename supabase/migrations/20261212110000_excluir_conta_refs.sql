-- Excluir conta: antes de apagar o login, limpa as marcas de autoria ("criado por", "usado por", "aplicado por"…)
-- que apontam para a conta, deixando-as vazias. O registro em si (feedback, ocorrência, link…) continua.
create or replace function public.excluir_conta(p_id uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
declare r record;
begin
  if not public.is_admin() then raise exception 'Só o STO pode excluir contas.'; end if;
  if p_id = auth.uid() then raise exception 'Você não pode excluir a própria conta.'; end if;
  if not exists (select 1 from public.perfis where id = p_id) then raise exception 'Conta não encontrada.'; end if;
  delete from public.convites where usuario_id = p_id;
  for r in
    select c.conrelid::regclass as tab, a.attname as col
      from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and c.confrelid in ('auth.users'::regclass, 'public.perfis'::regclass)
       and c.confdeltype in ('a', 'r') and not a.attnotnull and array_length(c.conkey, 1) = 1
  loop
    execute format('update %s set %I = null where %I = $1', r.tab, r.col, r.col) using p_id;
  end loop;
  update public.funcionarios set perfil_id = null where perfil_id = p_id;
  delete from auth.users where id = p_id;   -- o perfil e o que é só dele saem junto
end $$;
revoke all on function public.excluir_conta(uuid) from public;
grant execute on function public.excluir_conta(uuid) to authenticated;
