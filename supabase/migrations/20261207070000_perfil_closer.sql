/* Perfil do closer: salário fixo, metas do mês (em contas ou em faturamento, à escolha do closer) e comissão
   sobre o faturamento líquido da equipe que ele atende: 2% ao bater a meta 1 e mais 2% ao bater a meta 2 (4% no total).
   O salário é sigiloso (só a administração e o próprio closer). As metas, o próprio closer define. */
create or replace function public.meu_agente() returns uuid
language sql stable security definer set search_path = public as $$
  select agente_id from perfis where id = auth.uid() and ativo;
$$;
revoke all on function public.meu_agente() from public, anon;
grant execute on function public.meu_agente() to authenticated;

create table if not exists public.remuneracao_closer (
  closer_id uuid primary key references public.agentes(id) on delete cascade,
  salario numeric(12,2),
  atualizado_em timestamptz not null default now()
);
alter table public.remuneracao_closer enable row level security;
drop policy if exists remc_admin on public.remuneracao_closer;
create policy remc_admin on public.remuneracao_closer for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists remc_proprio on public.remuneracao_closer;
create policy remc_proprio on public.remuneracao_closer for select to authenticated using (closer_id = public.meu_agente() and public.meu_perfil() = 'closer');
grant select, insert, update, delete on public.remuneracao_closer to authenticated;

create table if not exists public.metas_closer (
  closer_id uuid not null references public.agentes(id) on delete cascade,
  mes date not null,                                    -- 1º dia do mês
  unidade text not null check (unidade in ('contas','faturamento')),
  meta1 numeric(12,2),
  meta2 numeric(12,2),
  atualizado_em timestamptz not null default now(),
  primary key (closer_id, mes)
);
alter table public.metas_closer enable row level security;
drop policy if exists metas_admin on public.metas_closer;
create policy metas_admin on public.metas_closer for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists metas_proprio on public.metas_closer;
create policy metas_proprio on public.metas_closer for all to authenticated
  using (closer_id = public.meu_agente() and public.meu_perfil() = 'closer')
  with check (closer_id = public.meu_agente() and public.meu_perfil() = 'closer');
grant select, insert, update, delete on public.metas_closer to authenticated;

insert into public.configuracoes (chave, valor) values
  ('closer_pct_meta1', '2'::jsonb),
  ('closer_pct_meta2', '2'::jsonb)
on conflict (chave) do nothing;

insert into public.remuneracao_closer (closer_id, salario)
select id, 2500 from public.agentes where papel = 'closer' and ativo
on conflict (closer_id) do nothing;
