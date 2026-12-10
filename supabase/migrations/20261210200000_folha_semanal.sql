-- VORA STO · Folha semanal: promoções pagas na semana, fora da folha de salário.
--   pagamento = 'semanal' (agente imparável, perfil alto/altíssimo, pote de ouro, rei da semana e campanhas diárias de closers)
--   ou 'salario' (última do dia e campanhas por período, como as de 5 e 7 contas na semana). O financeiro marca o que já pagou.
alter table public.promocoes add column if not exists pagamento text;
update public.promocoes set pagamento = case
    when tipo in ('imparavel', 'alto', 'pote', 'rei') then 'semanal'
    when alvo = 'closers' and apuracao = 'dia' then 'semanal'
    else 'salario' end
 where pagamento is null;
alter table public.promocoes alter column pagamento set default 'salario';
alter table public.promocoes alter column pagamento set not null;
alter table public.promocoes drop constraint if exists promocoes_pagamento_check;
alter table public.promocoes add constraint promocoes_pagamento_check check (pagamento in ('salario', 'semanal'));

alter table public.promo_registros add column if not exists pago_em timestamptz;
alter table public.promo_registros add column if not exists pago_por uuid;

-- financeiro (e diretoria) marcam ou desmarcam como pago o que já foi validado
create or replace function public.marcar_promos_pagas(p_ids uuid[], p_pago boolean default true) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not coalesce(public.meu_perfil() in ('financeiro', 'diretoria'), false) then raise exception 'Sem permissão.'; end if;
  update promo_registros set pago_em = case when p_pago then now() end, pago_por = case when p_pago then auth.uid() end, atualizado_em = now()
   where id = any(p_ids) and (not p_pago or status = 'validada');
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.marcar_promos_pagas(uuid[], boolean) from public, anon;
grant execute on function public.marcar_promos_pagas(uuid[], boolean) to authenticated;
