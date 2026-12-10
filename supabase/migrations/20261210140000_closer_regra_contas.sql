-- VORA STO · Regra do closer: meta de contas só com agentes escolhidos (contas em que ele entrou como auxílio)
--   e, se marcado, faturamento da comissão só das contas em que ele entrou como auxílio.
--   Closer sem agentes escolhidos e sem a marcação continua como antes (todas as contas do escopo).
alter table public.agentes add column if not exists meta_agentes uuid[];
alter table public.agentes add column if not exists fat_auxilios boolean not null default false;
