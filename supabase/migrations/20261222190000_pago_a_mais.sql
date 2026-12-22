-- Promoção paga a mais (ex.: prêmio de R$ 80 pago como R$ 100):
-- a diferença é descontada da próxima promoção semanal paga à mesma pessoa;
-- o que sobrar sai do salário do mês em que o pagamento a mais aconteceu.

create table if not exists public.promo_pago_mais (
  registro_id uuid primary key references public.promo_registros(id) on delete cascade,
  agente_id uuid not null,
  valor numeric(12,2) not null,           -- quanto foi pago a mais
  data date not null,                     -- data do pagamento a mais (define o mês do salário)
  compensado numeric(12,2) not null default 0,   -- quanto já foi descontado de outras promoções
  atualizado_em timestamptz not null default now()
);
alter table public.promo_pago_mais enable row level security;
create policy ppm_ver on public.promo_pago_mais for select to authenticated
  using ((select public.meu_perfil()) in ('admin', 'financeiro', 'diretoria') or agente_id = (select public.meu_agente()));
create index if not exists promo_pago_mais_agente on public.promo_pago_mais (agente_id);

-- pagamentos que foram desconto do pago a mais (não saem do caixa)
alter table public.promo_pagamentos add column if not exists compensa jsonb;   -- [{registro_id, valor}] de onde veio o desconto

-- a folha do mês já foi enviada para a pessoa: o pago a mais daquele mês fica no salário
create or replace function public.pago_mais_no_salario(p_agente uuid, p_data date) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from folha_itens f where f.mes = date_trunc('month', p_data)::date
                  and f.pessoa in ('ag:' || p_agente, 'clo:' || p_agente) and (f.status <> 'previa' or f.pago_em is not null))
$$;

-- mantém o registro do pago a mais quando o valor pago muda
create or replace function public.promo_pago_mais_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare ex numeric := round(coalesce(new.valor_pago, 0) - coalesce(new.valor, 0), 2); d date;
begin
  if new.agente_id is null then return new; end if;
  if ex > 0 then
    d := coalesce((select max(data) from promo_pagamentos where registro_id = new.id and compensa is null), (new.pago_em at time zone 'America/Sao_Paulo')::date, (now() at time zone 'America/Sao_Paulo')::date);
    insert into promo_pago_mais (registro_id, agente_id, valor, data) values (new.id, new.agente_id, ex, d)
    on conflict (registro_id) do update set valor = excluded.valor, data = excluded.data, atualizado_em = now();
  else
    delete from promo_pago_mais where registro_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists promo_pago_mais_sync on public.promo_registros;
create trigger promo_pago_mais_sync after update of valor_pago, valor on public.promo_registros
  for each row when (old.valor_pago is distinct from new.valor_pago or old.valor is distinct from new.valor)
  execute function public.promo_pago_mais_sync();

-- devolve os descontos feitos por pagamentos desta promoção (desfazer / corrigir)
create or replace function public.pago_mais_devolver(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare x record;
begin
  for x in select (e->>'registro_id')::uuid rid, (e->>'valor')::numeric v
             from promo_pagamentos p, jsonb_array_elements(p.compensa) e where p.registro_id = p_id and p.compensa is not null loop
    update promo_pago_mais set compensado = greatest(0, compensado - x.v), atualizado_em = now() where registro_id = x.rid;
  end loop;
end $$;

-- o pago a mais desta promoção já foi usado para descontar outra: não deixa reduzir abaixo disso
create or replace function public.pago_mais_conferir(p_id uuid, p_novo_pago numeric) returns void
language plpgsql security definer set search_path = public as $$
declare c numeric; v numeric;
begin
  select compensado into c from promo_pago_mais where registro_id = p_id;
  select valor into v from promo_registros where id = p_id;
  if coalesce(c, 0) > 0 and round(p_novo_pago - v, 2) < c then
    raise exception 'R$ % do valor pago a mais nesta promoção já foram descontados de outra promoção. Desfaça aquele pagamento antes.', replace(to_char(c, 'FM999G990D00'), '.', ',');
  end if;
end $$;

-- pagar: primeiro desconta o pago a mais em aberto da mesma pessoa, depois paga o resto em dinheiro
create or replace function public.pagar_promo(p_id uuid, p_valor numeric default null, p_data date default null, p_obs text default null)
returns void language plpgsql security definer set search_path = public as $$
declare r promo_registros; falta numeric; v numeric; d date := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date);
        cs uuid := (select id from fin_categorias where sistema = 'semanal'); pg bigint; nome text;
        comp numeric := 0; usa numeric; lst jsonb := '[]'; m record;
begin
  if not coalesce(public.meu_perfil() in ('financeiro', 'diretoria'), false) then raise exception 'Sem permissão.'; end if;
  if d > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data do pagamento não pode ser no futuro.'; end if;
  select * into r from promo_registros where id = p_id for update;
  if not found then raise exception 'Promoção não encontrada.'; end if;
  if r.status not in ('validada', 'carencia') then raise exception 'Esta promoção não está liberada para pagamento.'; end if;
  falta := round(r.valor - r.valor_pago, 2);
  if falta <= 0 then raise exception 'Esta promoção já está paga.'; end if;
  -- desconto do pago a mais (o mais antigo primeiro), só o que ainda não foi para o salário
  if r.agente_id is not null then
    for m in select * from promo_pago_mais where agente_id = r.agente_id and registro_id <> p_id and valor > compensado
               and not public.pago_mais_no_salario(agente_id, data) order by data, registro_id for update loop
      exit when comp >= falta;
      usa := least(m.valor - m.compensado, falta - comp);
      update promo_pago_mais set compensado = compensado + usa, atualizado_em = now() where registro_id = m.registro_id;
      lst := lst || jsonb_build_object('registro_id', m.registro_id, 'valor', usa);
      comp := comp + usa;
    end loop;
  end if;
  if comp > 0 then
    insert into promo_pagamentos (registro_id, valor, data, integral, obs, por, compensa)
    values (p_id, comp, d, false, 'Desconto de pagamento a mais em promoção anterior', auth.uid(), lst);
  end if;
  v := round(coalesce(p_valor, falta - comp), 2);
  if v < 0 or (v = 0 and comp = 0) then raise exception 'Informe o valor pago.'; end if;
  if v > falta - comp then raise exception 'O valor é maior do que falta pagar (R$ %).', replace(to_char(falta - comp, 'FM999G990D00'), '.', ','); end if;
  if v > 0 then
    insert into promo_pagamentos (registro_id, valor, data, integral, obs, por) values (p_id, v, d, v = falta and r.valor_pago = 0, nullif(trim(coalesce(p_obs, '')), ''), auth.uid())
      returning id into pg;
  end if;
  update promo_registros set valor_pago = valor_pago + comp + v,
         pago_em = case when valor_pago + comp + v >= valor then (d::timestamp + time '12:00') at time zone 'America/Sao_Paulo' else null end,
         pago_por = auth.uid(), atualizado_em = now()
   where id = p_id;
  if v > 0 then
    select coalesce(p.nome, 'Promoção') || ' · ' || coalesce(a.nome, l.nome, '') || coalesce(' · ' || r.detalhe, '') into nome
      from promocoes p left join agentes a on a.id = r.agente_id left join liderancas l on l.id = r.lideranca_id where p.id = r.promocao_id;
    insert into fin_lancamentos (tipo, categoria_id, descricao, valor, status, data_pagamento, origem, ref)
    values ('saida', cs, nome || case when comp > 0 then ' (descontado ' || replace(to_char(comp, 'FM999G990D00'), '.', ',') || ' pago a mais)' when v < falta then ' (parcial)' else '' end, v, 'pago', d, 'semanal', 'semp:' || pg)
    on conflict (origem, ref) where ref is not null do update set valor = excluded.valor, data_pagamento = excluded.data_pagamento;
  end if;
end $$;

create or replace function public.desfazer_pagto_promo(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.meu_perfil() in ('financeiro', 'diretoria'), false) then raise exception 'Sem permissão.'; end if;
  perform public.pago_mais_conferir(p_id, 0);
  perform public.pago_mais_devolver(p_id);
  delete from fin_lancamentos where origem = 'semanal' and (ref = 'sem:' || p_id or ref in (select 'semp:' || id from promo_pagamentos where registro_id = p_id));
  delete from promo_pagamentos where registro_id = p_id;
  update promo_registros set valor_pago = 0, pago_em = null, pago_por = null, atualizado_em = now() where id = p_id;
end $$;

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
  perform public.pago_mais_conferir(p_id, v);
  d := coalesce(p_data, (select max(data) from promo_pagamentos where registro_id = p_id), (r.pago_em at time zone 'America/Sao_Paulo')::date, (now() at time zone 'America/Sao_Paulo')::date);
  if d > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data do pagamento não pode ser no futuro.'; end if;
  -- o valor corrigido é o que saiu do caixa: descontos de pago a mais feitos aqui são devolvidos
  perform public.pago_mais_devolver(p_id);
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

-- saldo de pago a mais em aberto por pessoa (para a folha semanal e o salário)
create or replace function public.pago_mais_aberto(p_mes date default null)
returns table (agente_id uuid, registro_id uuid, data date, saldo numeric, nome text)
language sql stable security definer set search_path = public as $$
  select m.agente_id, m.registro_id, m.data, m.valor - m.compensado, coalesce(p.nome, 'Promoção')
    from promo_pago_mais m join promo_registros r on r.id = m.registro_id join promocoes p on p.id = r.promocao_id
   where m.valor > m.compensado
     and (p_mes is null or date_trunc('month', m.data)::date = date_trunc('month', p_mes)::date)
     and ((select public.meu_perfil()) in ('admin', 'financeiro', 'diretoria', 'suporte') or m.agente_id = (select public.meu_agente()))
$$;

revoke all on function public.pago_mais_no_salario(uuid, date), public.promo_pago_mais_sync(), public.pago_mais_devolver(uuid), public.pago_mais_conferir(uuid, numeric) from public, anon, authenticated;
revoke all on function public.pago_mais_aberto(date) from public, anon;
grant execute on function public.pago_mais_aberto(date) to authenticated;

-- quem já foi pago a mais antes desta atualização
insert into public.promo_pago_mais (registro_id, agente_id, valor, data)
select r.id, r.agente_id, round(r.valor_pago - r.valor, 2),
       coalesce((select max(data) from promo_pagamentos where registro_id = r.id), (r.pago_em at time zone 'America/Sao_Paulo')::date)
  from public.promo_registros r where r.agente_id is not null and r.valor_pago > r.valor
on conflict (registro_id) do nothing;
