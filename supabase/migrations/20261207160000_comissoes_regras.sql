-- VORA STO · Comissões adicionais fixas (valem todo mês até serem encerradas), separadas das promoções.
--   percentual: % sobre o valor das contas do mês · goal: bônus a cada N contas no mês (acumula)

create table if not exists public.comissoes_regras (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 80),
  alvo text not null default 'agentes' check (alvo in ('agentes', 'heads', 'closers')),
  equipes text[],                                   -- null = todas
  tipo text not null check (tipo in ('percentual', 'goal')),
  parametros jsonb not null default '{}'::jsonb,    -- { pct } ou { a_cada, valor }
  inicio date not null default date_trunc('month', now())::date,   -- 1º mês em que vale
  fim date,                                         -- último mês em que vale (null = sem fim)
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now()
);
alter table public.comissoes_regras enable row level security;
drop policy if exists cr_ver on public.comissoes_regras;
create policy cr_ver on public.comissoes_regras for select to authenticated using (public.meu_perfil() is not null);
drop policy if exists cr_fin on public.comissoes_regras;
create policy cr_fin on public.comissoes_regras for all to authenticated using (public.edita_financas()) with check (public.edita_financas());
grant select, insert, update, delete on public.comissoes_regras to authenticated;

drop trigger if exists log_rem on public.comissoes_regras;
create trigger log_rem after insert or update or delete on public.comissoes_regras for each row execute function public.registra_remuneracao();

-- os dois tipos saem das promoções (promoção é só do mês); o que já tiver sido criado como promoção fica encerrado
update public.promocoes set ativo = false where tipo in ('percentual', 'goal') and ativo;
drop policy if exists promo_criar on public.promocoes;
create policy promo_criar on public.promocoes for insert to authenticated with check (public.cria_promo() and tipo = 'faixas');
