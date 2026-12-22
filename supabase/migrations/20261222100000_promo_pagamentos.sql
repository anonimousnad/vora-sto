-- Folha semanal: pagamento de promoção um a um, integral ou parcial (com o que falta), também em carência.
-- Promoção paga (no todo ou em parte) não volta para carência quando a apuração roda de novo.

alter table public.promo_registros add column if not exists valor_pago numeric not null default 0;

create table if not exists public.promo_pagamentos (
  id bigserial primary key,
  registro_id uuid not null references public.promo_registros(id) on delete cascade,
  valor numeric not null check (valor > 0),
  data date not null,
  integral boolean not null default true,
  obs text,
  por uuid references public.perfis(id) on delete set null,
  em timestamptz not null default now()
);
create index if not exists promo_pagamentos_reg on public.promo_pagamentos (registro_id);
alter table public.promo_pagamentos enable row level security;
revoke all on public.promo_pagamentos from anon, authenticated;
grant select on public.promo_pagamentos to authenticated;
drop policy if exists pp_ver on public.promo_pagamentos;
create policy pp_ver on public.promo_pagamentos for select to authenticated
  using (exists (select 1 from promo_registros r where r.id = registro_id));   -- quem vê a promoção vê os pagamentos dela

-- o que já estava pago entra como pagamento integral
insert into public.promo_pagamentos (registro_id, valor, data, integral, por, em)
select r.id, r.valor, (r.pago_em at time zone 'America/Sao_Paulo')::date, true, r.pago_por, r.pago_em
  from public.promo_registros r
 where r.pago_em is not null and r.valor > 0 and not exists (select 1 from public.promo_pagamentos p where p.registro_id = r.id);
update public.promo_registros set valor_pago = valor where pago_em is not null and valor_pago = 0;

-- financeiro ou diretoria paga uma promoção (valor nulo = o que falta)
create or replace function public.pagar_promo(p_id uuid, p_valor numeric default null, p_data date default null, p_obs text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r promo_registros; falta numeric; v numeric; d date := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date);
        cs uuid := (select id from fin_categorias where sistema = 'semanal'); pg bigint; nome text;
begin
  if not coalesce(public.meu_perfil() in ('financeiro', 'diretoria'), false) then raise exception 'Sem permissão.'; end if;
  if d > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data do pagamento não pode ser no futuro.'; end if;
  select * into r from promo_registros where id = p_id for update;
  if not found then raise exception 'Promoção não encontrada.'; end if;
  if r.status not in ('validada', 'carencia') then raise exception 'Esta promoção não está liberada para pagamento.'; end if;
  falta := round(r.valor - r.valor_pago, 2);
  if falta <= 0 then raise exception 'Esta promoção já está paga.'; end if;
  v := round(coalesce(p_valor, falta), 2);
  if v <= 0 then raise exception 'Informe o valor pago.'; end if;
  if v > falta then raise exception 'O valor é maior do que falta pagar (R$ %).', replace(to_char(falta, 'FM999G990D00'), '.', ','); end if;
  insert into promo_pagamentos (registro_id, valor, data, integral, obs, por) values (p_id, v, d, v = falta and r.valor_pago = 0, nullif(trim(coalesce(p_obs, '')), ''), auth.uid())
    returning id into pg;
  update promo_registros set valor_pago = valor_pago + v,
         pago_em = case when valor_pago + v >= valor then (d::timestamp + time '12:00') at time zone 'America/Sao_Paulo' else null end,
         pago_por = auth.uid(), atualizado_em = now()
   where id = p_id;
  select coalesce(p.nome, 'Promoção') || ' · ' || coalesce(a.nome, l.nome, '') || coalesce(' · ' || r.detalhe, '') into nome
    from promocoes p left join agentes a on a.id = r.agente_id left join liderancas l on l.id = r.lideranca_id where p.id = r.promocao_id;
  insert into fin_lancamentos (tipo, categoria_id, descricao, valor, status, data_pagamento, origem, ref)
  values ('saida', cs, nome || case when v < falta then ' (parcial)' else '' end, v, 'pago', d, 'semanal', 'semp:' || pg)
  on conflict (origem, ref) where ref is not null do update set valor = excluded.valor, data_pagamento = excluded.data_pagamento;
end $$;

-- desfaz todos os pagamentos de uma promoção
create or replace function public.desfazer_pagto_promo(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.meu_perfil() in ('financeiro', 'diretoria'), false) then raise exception 'Sem permissão.'; end if;
  delete from fin_lancamentos where origem = 'semanal' and (ref = 'sem:' || p_id or ref in (select 'semp:' || id from promo_pagamentos where registro_id = p_id));
  delete from promo_pagamentos where registro_id = p_id;
  update promo_registros set valor_pago = 0, pago_em = null, pago_por = null, atualizado_em = now() where id = p_id;
end $$;

-- marcar_promos_pagas (vários de uma vez) passa a usar o mesmo registro de pagamento
drop function if exists public.marcar_promos_pagas(uuid[], boolean, date);
create function public.marcar_promos_pagas(p_ids uuid[], p_pago boolean, p_data date default null) returns integer
language plpgsql security definer set search_path = public as $$
declare i uuid; n int := 0;
begin
  if not coalesce(public.meu_perfil() in ('financeiro', 'diretoria'), false) then raise exception 'Sem permissão.'; end if;
  foreach i in array p_ids loop
    if p_pago then
      if exists (select 1 from promo_registros where id = i and status in ('validada', 'carencia') and valor > valor_pago) then perform public.pagar_promo(i, null, p_data); n := n + 1; end if;
    else perform public.desfazer_pagto_promo(i); n := n + 1; end if;
  end loop;
  return n;
end $$;

revoke all on function public.pagar_promo(uuid, numeric, date, text), public.desfazer_pagto_promo(uuid), public.marcar_promos_pagas(uuid[], boolean, date) from public, anon;
grant execute on function public.pagar_promo(uuid, numeric, date, text), public.desfazer_pagto_promo(uuid), public.marcar_promos_pagas(uuid[], boolean, date) to authenticated;

-- apuração de novo: o que já teve pagamento não volta para carência
create or replace function public.promo_upsert(p_promo uuid, p_ag uuid, p_lid uuid, p_ref text, p_mes date, p_valor numeric, p_qtd integer, p_contas jsonb, p_status text, p_libera date, p_detalhe text) returns void
language plpgsql security definer set search_path = public as $$
declare r promo_registros; b text := case when p_ag is not null then 'ag:' || p_ag else 'lid:' || p_lid end;
begin
  select * into r from promo_registros where promocao_id = p_promo and benef = b and referencia = p_ref;
  if not found then
    insert into promo_registros (promocao_id, agente_id, lideranca_id, benef, referencia, mes_pagamento, valor, qtd, contas, status, libera_em, detalhe)
    values (p_promo, p_ag, p_lid, b, p_ref, p_mes, p_valor, p_qtd, p_contas, p_status, p_libera, p_detalhe);
    return;
  end if;
  if r.status = 'revisao' and r.motivo in ('O resultado da semana mudou', 'O resultado do pote mudou') then
    update promo_registros set status = coalesce(status_antes, p_status), status_antes = null, motivo = null, atualizado_em = now() where id = r.id returning * into r;
  end if;
  if r.status in ('recusada','cancelada','revisao') then return; end if;
  -- já teve pagamento: atualiza só os números (o que falta pagar aparece na folha), sem mexer na situação
  if r.valor_pago > 0 then
    if p_valor <> r.valor or coalesce(p_qtd, -1) <> coalesce(r.qtd, -1) or p_contas <> r.contas or p_detalhe is distinct from r.detalhe then
      update promo_registros set valor = greatest(p_valor, r.valor), qtd = p_qtd, contas = p_contas, detalhe = p_detalhe,
        pago_em = case when r.valor_pago >= greatest(p_valor, r.valor) then r.pago_em end, atualizado_em = now()
       where id = r.id;
    end if;
    return;
  end if;
  if p_valor <> r.valor or coalesce(p_qtd, -1) <> coalesce(r.qtd, -1) or p_contas <> r.contas then
    update promo_registros set valor = p_valor, qtd = p_qtd, contas = p_contas, detalhe = p_detalhe, mes_pagamento = p_mes,
      status = case when r.status = 'validada' and p_status = 'validacao' then 'validacao'
                    when r.status = 'validada' and p_status in ('carencia','andamento') then p_status
                    when r.status in ('andamento','carencia') then p_status else r.status end,
      libera_em = case when p_status in ('carencia') then p_libera else r.libera_em end,
      atualizado_em = now()
    where id = r.id;
  elsif r.status = 'andamento' and p_status = 'carencia' then
    update promo_registros set status = 'carencia', libera_em = p_libera, atualizado_em = now() where id = r.id;
  elsif p_detalhe is distinct from r.detalhe then
    update promo_registros set detalhe = p_detalhe, atualizado_em = now() where id = r.id;
  end if;
end $$;
