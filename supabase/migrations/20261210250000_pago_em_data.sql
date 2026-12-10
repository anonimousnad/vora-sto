-- VORA STO · Folha semanal: o financeiro informa a data em que pagou (padrão: hoje).
drop function if exists public.marcar_promos_pagas(uuid[], boolean);
create or replace function public.marcar_promos_pagas(p_ids uuid[], p_pago boolean default true, p_data date default null) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not coalesce(public.meu_perfil() in ('financeiro', 'diretoria'), false) then raise exception 'Sem permissão.'; end if;
  if p_pago and p_data is not null and p_data > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data do pagamento não pode ser no futuro.'; end if;
  update promo_registros
     set pago_em = case when p_pago then coalesce((p_data::timestamp + time '12:00') at time zone 'America/Sao_Paulo', now()) end,
         pago_por = case when p_pago then auth.uid() end, atualizado_em = now()
   where id = any(p_ids) and (not p_pago or status = 'validada');
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.marcar_promos_pagas(uuid[], boolean, date) from public, anon;
grant execute on function public.marcar_promos_pagas(uuid[], boolean, date) to authenticated;
