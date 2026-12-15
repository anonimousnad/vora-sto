-- VORA STO · "Manter" vale: depois que alguém decide manter uma promoção (conta saiu, resultado mudou),
-- o recálculo automático não a manda de novo para "Contas que saíram". Vale para todas as promoções (pote, rei, campanhas, duplas).

create or replace function public.promo_mantida_fica() returns trigger language plpgsql as $$
begin
  if new.status = 'revisao' and old.status is distinct from 'revisao' and coalesce(old.motivo, '') like 'Mantida%' then
    new.status := old.status; new.status_antes := old.status_antes; new.motivo := old.motivo; new.atualizado_em := old.atualizado_em;
  end if;
  return new;
end $$;
alter function public.promo_mantida_fica() set search_path = public;
drop trigger if exists promo_mantida_fica on public.promo_registros;
create trigger promo_mantida_fica before update of status on public.promo_registros
  for each row execute function public.promo_mantida_fica();
