/* Perfil do head (liderança): faturamento da equipe, comissão e salário.
   Comissão = % sobre o faturamento líquido (bruto menos o desconto). Os percentuais ficam em configurações.
   O salário fixo é sigiloso: só a administração e o próprio head veem. */
create table if not exists public.remuneracao_lideranca (
  lideranca_id uuid primary key references public.liderancas(id) on delete cascade,
  salario numeric(12,2),
  atualizado_em timestamptz not null default now()
);
alter table public.remuneracao_lideranca enable row level security;
drop policy if exists rem_admin on public.remuneracao_lideranca;
create policy rem_admin on public.remuneracao_lideranca for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists rem_proprio on public.remuneracao_lideranca;
create policy rem_proprio on public.remuneracao_lideranca for select to authenticated
  using (lideranca_id = (select p.lideranca_id from public.perfis p where p.id = auth.uid() and p.perfil = 'lider' and p.ativo));
grant select, insert, update, delete on public.remuneracao_lideranca to authenticated;

insert into public.configuracoes (chave, valor) values
  ('head_comissao_pct', '20'::jsonb),
  ('head_desconto_liquido_pct', '10'::jsonb)
on conflict (chave) do nothing;
