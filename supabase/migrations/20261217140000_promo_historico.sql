-- Antes de dezembro/2026 as promoções foram pagas fora do sistema: guarda só o total recebido por pessoa e mês
-- (aparece no histórico salarial do agente). Os registros detalhados desses meses são apagados.
create table if not exists public.promo_historico (
  agente_id uuid not null references public.agentes(id) on delete cascade,
  mes date not null,
  total numeric(12,2) not null check (total >= 0),
  primary key (agente_id, mes)
);
alter table public.promo_historico enable row level security;
drop policy if exists ph_ver on public.promo_historico;
create policy ph_ver on public.promo_historico for select to authenticated
  using (agente_id = public.meu_agente() or public.ve_promos() or public.meu_perfil() in ('admin', 'diretoria', 'financeiro')
         or (public.meu_perfil() in ('lider', 'closer') and public.pode_ver_agente(agente_id)));
drop policy if exists ph_gerir on public.promo_historico;
create policy ph_gerir on public.promo_historico for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.promo_historico to authenticated;

delete from public.promo_registros where mes_pagamento < '2026-12-01';
