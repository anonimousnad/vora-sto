-- VORA STO · Leads enviados pelo Master, por agente e dia (só a contagem; nenhum dado de cliente é guardado).

create table if not exists public.leads_dia (
  data date not null,
  agente_id uuid not null references public.agentes(id) on delete cascade,
  qtd int not null check (qtd >= 0),
  importado_em timestamptz not null default now(),
  primary key (data, agente_id)
);
alter table public.leads_dia enable row level security;
drop policy if exists escopo on public.leads_dia;
create policy escopo on public.leads_dia for select to authenticated
  using (public.meu_perfil() in ('lider', 'diretoria') or public.pode_ver_agente(agente_id));
drop policy if exists admin_tudo on public.leads_dia;
create policy admin_tudo on public.leads_dia for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.leads_dia to authenticated;
