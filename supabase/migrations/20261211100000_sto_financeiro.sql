-- VORA STO · O STO passa a ver o Financeiro e a cadastrar salários (Financeiro e fichas de Funcionários).
--   Continua sem alterar o PRÓPRIO salário e a própria comissão.
create or replace function public.edita_remuneracao() returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(public.meu_perfil() in ('financeiro', 'diretoria', 'suporte', 'admin'), false) $$;
grant execute on function public.edita_remuneracao() to authenticated;

drop policy if exists rem_conta_ger on public.remuneracao_conta;
create policy rem_conta_ger on public.remuneracao_conta for all to authenticated
  using (public.edita_remuneracao() and not (public.is_admin() and perfil_id = auth.uid()))
  with check (public.edita_remuneracao() and not (public.is_admin() and perfil_id = auth.uid()));

-- ficha: o STO grava salário dos outros, mas não o da própria ficha
create or replace function public.salario_sem_sto() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.meu_perfil() = 'admin' and new.perfil_id is not distinct from auth.uid() and auth.uid() is not null then
    new.salario := case when tg_op = 'UPDATE' then old.salario else null end;
  end if;
  return new;
end $$;

create or replace function public.definir_salario(p_id uuid, p_valor numeric) returns void
language plpgsql security definer set search_path = public as $$
declare eq text; pid uuid;
begin
  select equipe_id, perfil_id into eq, pid from funcionarios where id = p_id;
  if not found then raise exception 'Funcionário não encontrado.'; end if;
  if public.meu_perfil() = 'admin' and pid = auth.uid() then raise exception 'O STO não altera o próprio salário.'; end if;
  if not (public.meu_perfil() in ('suporte', 'diretoria', 'financeiro', 'admin') or (public.meu_perfil() = 'lider' and eq is not null and eq = public.minha_equipe())) then
    raise exception 'Sem permissão para editar o salário deste funcionário.';
  end if;
  if p_valor is not null and p_valor < 0 then raise exception 'Valor inválido.'; end if;
  update funcionarios set salario = p_valor where id = p_id;
end $$;
revoke all on function public.definir_salario(uuid, numeric) from public, anon;
grant execute on function public.definir_salario(uuid, numeric) to authenticated;
