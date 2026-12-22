-- Corrigir o valor pago de uma promoção da folha semanal (ex.: prêmio de R$ 80 pago como R$ 100).
-- Substitui os pagamentos lançados por um único pagamento com o total certo; o prêmio continua com o valor da regra.
create or replace function public.corrigir_pagto_promo(p_id uuid, p_total numeric, p_data date default null, p_obs text default null)
returns void language plpgsql security definer set search_path = public as $$
declare r promo_registros; d date; v numeric := round(coalesce(p_total, 0), 2); pg bigint; nome text;
        cs uuid := (select id from fin_categorias where sistema = 'semanal');
begin
  if not coalesce(public.meu_perfil() in ('financeiro', 'diretoria'), false) then raise exception 'Sem permissão.'; end if;
  select * into r from promo_registros where id = p_id for update;
  if not found then raise exception 'Promoção não encontrada.'; end if;
  if r.status not in ('validada', 'carencia') then raise exception 'Esta promoção não está liberada para pagamento.'; end if;
  if v <= 0 then raise exception 'Informe o valor pago. Para tirar o pagamento, use Desfazer.'; end if;
  d := coalesce(p_data, (select max(data) from promo_pagamentos where registro_id = p_id), (r.pago_em at time zone 'America/Sao_Paulo')::date, (now() at time zone 'America/Sao_Paulo')::date);
  if d > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data do pagamento não pode ser no futuro.'; end if;
  delete from fin_lancamentos where origem = 'semanal' and (ref = 'sem:' || p_id or ref in (select 'semp:' || id from promo_pagamentos where registro_id = p_id));
  delete from promo_pagamentos where registro_id = p_id;
  insert into promo_pagamentos (registro_id, valor, data, integral, obs, por)
  values (p_id, v, d, v >= r.valor, coalesce(nullif(trim(coalesce(p_obs, '')), ''), 'Valor pago corrigido'), auth.uid()) returning id into pg;
  update promo_registros set valor_pago = v,
         pago_em = case when v >= valor then (d::timestamp + time '12:00') at time zone 'America/Sao_Paulo' else null end,
         pago_por = auth.uid(), atualizado_em = now()
   where id = p_id;
  select coalesce(p.nome, 'Promoção') || ' · ' || coalesce(a.nome, l.nome, '') || coalesce(' · ' || r.detalhe, '') into nome
    from promocoes p left join agentes a on a.id = r.agente_id left join liderancas l on l.id = r.lideranca_id where p.id = r.promocao_id;
  insert into fin_lancamentos (tipo, categoria_id, descricao, valor, status, data_pagamento, origem, ref)
  values ('saida', cs, nome || case when v < r.valor then ' (parcial)' when v > r.valor then ' (pago a mais)' else '' end, v, 'pago', d, 'semanal', 'semp:' || pg)
  on conflict (origem, ref) where ref is not null do update set valor = excluded.valor, data_pagamento = excluded.data_pagamento;
end $$;
revoke all on function public.corrigir_pagto_promo(uuid, numeric, date, text) from public, anon;
grant execute on function public.corrigir_pagto_promo(uuid, numeric, date, text) to authenticated;
