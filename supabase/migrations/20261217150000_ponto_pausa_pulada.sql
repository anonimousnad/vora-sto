-- Head e STO podem pular a pausa de 10 min; fica gravado no banco (vale em qualquer computador).
create table if not exists public.ponto_pausa_pulada (
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  dia date not null,
  em timestamptz not null default now(),
  primary key (perfil_id, dia)
);
alter table public.ponto_pausa_pulada enable row level security;
drop policy if exists ppp_meu on public.ponto_pausa_pulada;
create policy ppp_meu on public.ponto_pausa_pulada for all to authenticated
  using (perfil_id = auth.uid())
  with check (perfil_id = auth.uid() and public.meu_perfil() in ('lider', 'admin') and dia = (now() at time zone 'America/Sao_Paulo')::date);
drop policy if exists ppp_gestao on public.ponto_pausa_pulada;
create policy ppp_gestao on public.ponto_pausa_pulada for select to authenticated using (public.gere_ponto() or public.meu_perfil() = 'diretoria');
grant select, insert, delete on public.ponto_pausa_pulada to authenticated;
