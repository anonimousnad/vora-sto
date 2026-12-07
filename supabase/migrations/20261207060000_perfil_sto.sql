/* Perfil STO: salário fixo e % de comissão da própria conta de administração (sobre o faturamento líquido das equipes).
   Sigiloso: cada conta só vê a própria linha. */
create table if not exists public.remuneracao_conta (
  perfil_id uuid primary key references public.perfis(id) on delete cascade,
  salario numeric(12,2),
  comissao_pct numeric(6,3),
  atualizado_em timestamptz not null default now()
);
alter table public.remuneracao_conta enable row level security;
drop policy if exists rem_conta_propria on public.remuneracao_conta;
create policy rem_conta_propria on public.remuneracao_conta for all to authenticated
  using (perfil_id = auth.uid() and public.is_admin()) with check (perfil_id = auth.uid() and public.is_admin());
grant select, insert, update, delete on public.remuneracao_conta to authenticated;

insert into public.remuneracao_conta (perfil_id, salario, comissao_pct)
select id, 2500, 0.8 from public.perfis where perfil = 'admin' and ativo
on conflict (perfil_id) do nothing;
