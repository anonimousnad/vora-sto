-- VORA STO · Ramais também para as contas dos outros setores (heads, suporte, STO, TI, financeiro, diretoria),
-- cadastrados em Configurações → Agentes, ramais e nomes, no mesmo formato dos agentes.
create table if not exists public.perfil_ramais (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  ramal text not null check (ramal ~ '^\d+$'),
  desde date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  ate date,
  criado_em timestamptz not null default now()
);
create index if not exists perfil_ramais_perfil on public.perfil_ramais (perfil_id);
alter table public.perfil_ramais enable row level security;
drop policy if exists pr_ver on public.perfil_ramais;
create policy pr_ver on public.perfil_ramais for select to authenticated using (public.tem_acesso() or public.ve_ponto());
drop policy if exists pr_ger on public.perfil_ramais;
create policy pr_ger on public.perfil_ramais for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.perfil_ramais from anon;
grant select, insert, update, delete on public.perfil_ramais to authenticated;
