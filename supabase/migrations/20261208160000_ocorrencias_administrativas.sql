-- VORA STO · Ocorrências: além do erro técnico na ligação, ocorrências administrativas/disciplinares
-- (atraso, falta, conduta, descumprimento de regra…). Multas de qualquer tipo continuam virando desconto no salário.

alter table public.ocorrencias add column if not exists tipo text not null default 'tecnica';
alter table public.ocorrencias drop constraint if exists ocorrencias_tipo_check;
alter table public.ocorrencias add constraint ocorrencias_tipo_check check (tipo in ('tecnica', 'administrativa'));
alter table public.ocorrencias add column if not exists motivo text check (motivo is null or length(motivo) <= 80);
update public.ocorrencias set tipo = 'tecnica' where tipo is null;
