-- VORA STO · Caixa da empresa (Financeiro e Diretoria): entradas e saídas pela data do pagamento, gastos fixos
--   (mensais e semanais, inclusive o percentual sobre o faturamento), categorias, comprovantes, contas a pagar,
--   fechamento do mês com histórico de quem lançou e alterou.
--   Salários e promoções da folha semanal marcados como pagos viram saídas sozinhos (sem digitar duas vezes).

create or replace function public.ve_caixa() returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(public.meu_perfil() in ('financeiro', 'diretoria'), false) $$;
revoke all on function public.ve_caixa() from public, anon;
grant execute on function public.ve_caixa() to authenticated;

-- categorias
create table if not exists public.fin_categorias (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (length(trim(nome)) between 1 and 60),
  tipo text not null default 'saida' check (tipo in ('entrada', 'saida')),
  sistema text unique,                         -- categorias usadas pelos lançamentos automáticos
  ordem int not null default 0,
  ativo boolean not null default true
);
insert into public.fin_categorias (nome, tipo, sistema, ordem) values
  ('Faturamento', 'entrada', 'faturamento', 1), ('Outras entradas', 'entrada', null, 2),
  ('Salários', 'saida', 'salario', 10), ('Folha semanal', 'saida', 'semanal', 11), ('Desconto sobre o faturamento', 'saida', 'desconto', 12),
  ('Aluguel', 'saida', null, 20), ('Energia', 'saida', null, 21), ('Água', 'saida', null, 22), ('Internet e telefonia', 'saida', null, 23),
  ('Impostos e taxas', 'saida', null, 24), ('Leads e marketing', 'saida', null, 25), ('Fornecedores', 'saida', null, 26),
  ('Manutenção', 'saida', null, 27), ('Material de escritório', 'saida', null, 28), ('Alimentação', 'saida', null, 29),
  ('Equipamentos', 'saida', null, 30), ('Outras saídas', 'saida', null, 99)
on conflict (nome) do nothing;

-- gastos fixos: valor fixo ou percentual do faturamento bruto do mês
create table if not exists public.fin_fixos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 80),
  categoria_id uuid not null references public.fin_categorias(id),
  valor numeric(12,2) check (valor is null or valor >= 0),
  pct_faturamento numeric(6,3) check (pct_faturamento is null or pct_faturamento between 0 and 100),
  frequencia text not null check (frequencia in ('mensal', 'semanal')),
  dia int not null,                            -- mensal: dia do vencimento (1-31) · semanal: dia da semana (1 = segunda … 7 = domingo)
  inicio date not null default (now() at time zone 'America/Sao_Paulo')::date,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  check ((valor is not null) <> (pct_faturamento is not null)),
  check ((frequencia = 'mensal' and dia between 1 and 31) or (frequencia = 'semanal' and dia between 1 and 7))
);
-- os 10% do faturamento como custo fixo mensal (vence no último dia do mês)
insert into public.fin_fixos (nome, categoria_id, pct_faturamento, frequencia, dia, inicio)
select 'Desconto de 10% sobre o faturamento', c.id, 10, 'mensal', 31, date_trunc('month', now())::date
  from public.fin_categorias c where c.sistema = 'desconto'
   and not exists (select 1 from public.fin_fixos f where f.categoria_id = c.id);

-- lançamentos: pago (com data do pagamento) ou previsto (com vencimento)
create table if not exists public.fin_lancamentos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('entrada', 'saida')),
  categoria_id uuid not null references public.fin_categorias(id),
  descricao text not null default '',
  valor numeric(12,2) not null check (valor >= 0),
  status text not null default 'pago' check (status in ('previsto', 'pago')),
  vencimento date,
  data_pagamento date,
  origem text not null default 'manual' check (origem in ('manual', 'fixo', 'salario', 'semanal', 'faturamento')),
  ref text,                                    -- chave do lançamento automático (ex.: fixo:<id>:<data>, sal:<item>, sem:<promoção>)
  fixo_id uuid references public.fin_fixos(id) on delete set null,
  comprovante text,                            -- caminho no bucket "comprovantes"
  criado_por uuid default auth.uid(), criado_em timestamptz not null default now(),
  atualizado_por uuid, atualizado_em timestamptz not null default now(),
  check (status <> 'pago' or data_pagamento is not null),
  check (status <> 'previsto' or vencimento is not null)
);
create unique index if not exists fin_lanc_ref on public.fin_lancamentos (origem, ref) where ref is not null;
create index if not exists fin_lanc_pag on public.fin_lancamentos (data_pagamento);
create index if not exists fin_lanc_venc on public.fin_lancamentos (vencimento) where status = 'previsto';

-- meses fechados: nada muda num mês fechado (pela data do pagamento, ou do vencimento se ainda previsto)
create table if not exists public.fin_meses (
  mes date primary key check (mes = date_trunc('month', mes)::date),
  fechado_em timestamptz not null default now(),
  fechado_por uuid default auth.uid()
);

-- histórico: quem lançou, alterou ou apagou
create table if not exists public.fin_log (
  id bigint generated always as identity primary key,
  lancamento_id uuid,
  acao text not null,
  antes jsonb, depois jsonb,
  por uuid default auth.uid(),
  em timestamptz not null default now()
);

alter table public.fin_categorias enable row level security;
alter table public.fin_fixos enable row level security;
alter table public.fin_lancamentos enable row level security;
alter table public.fin_meses enable row level security;
alter table public.fin_log enable row level security;
do $$ declare t text; begin
  foreach t in array array['fin_categorias', 'fin_fixos', 'fin_lancamentos', 'fin_meses'] loop
    execute format('drop policy if exists caixa on public.%I', t);
    execute format('create policy caixa on public.%I for all to authenticated using (public.ve_caixa()) with check (public.ve_caixa())', t);
  end loop;
end $$;
drop policy if exists caixa_ver on public.fin_log;
create policy caixa_ver on public.fin_log for select to authenticated using (public.ve_caixa());
grant select, insert, update, delete on public.fin_categorias, public.fin_fixos, public.fin_lancamentos, public.fin_meses to authenticated;
grant select on public.fin_log to authenticated;

create or replace function public.fin_mes_fechado(d date) returns boolean
language sql stable security definer set search_path = public as $$
  select d is not null and exists (select 1 from fin_meses where mes = date_trunc('month', d)::date)
$$;

create or replace function public.fin_lanc_guarda() returns trigger language plpgsql security definer set search_path = public as $$
declare dv date; dn date;
begin
  if tg_op <> 'INSERT' then dv := coalesce(old.data_pagamento, old.vencimento); end if;
  if tg_op <> 'DELETE' then dn := coalesce(new.data_pagamento, new.vencimento); end if;
  if public.fin_mes_fechado(dv) or public.fin_mes_fechado(dn) then
    raise exception 'O mês de % está fechado. Reabra o mês para alterar.', to_char(coalesce(dn, dv), 'MM/YYYY');
  end if;
  if tg_op = 'UPDATE' then new.atualizado_em := now(); new.atualizado_por := auth.uid(); end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists fin_lanc_guarda on public.fin_lancamentos;
create trigger fin_lanc_guarda before insert or update or delete on public.fin_lancamentos for each row execute function public.fin_lanc_guarda();

create or replace function public.fin_lanc_log() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into fin_log (lancamento_id, acao, antes, depois)
  values (coalesce(new.id, old.id), lower(tg_op), case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
drop trigger if exists fin_lanc_log on public.fin_lancamentos;
create trigger fin_lanc_log after insert or update or delete on public.fin_lancamentos for each row execute function public.fin_lanc_log();

-- comprovantes (foto ou PDF), só Financeiro e Diretoria
insert into storage.buckets (id, name, public, file_size_limit) values ('comprovantes', 'comprovantes', false, 10485760) on conflict (id) do nothing;
drop policy if exists comprovantes_caixa on storage.objects;
create policy comprovantes_caixa on storage.objects for all to authenticated
  using (bucket_id = 'comprovantes' and public.ve_caixa()) with check (bucket_id = 'comprovantes' and public.ve_caixa());

-- previstos do mês: gastos fixos (mensais e semanais) e a entrada do faturamento do mês (bruto da planilha)
create or replace function public.fin_gerar_mes(p_mes date) returns int
language plpgsql security definer set search_path = public as $$
declare m0 date := date_trunc('month', p_mes)::date; m1 date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
        hoje date := (now() at time zone 'America/Sao_Paulo')::date; f record; d date; v numeric; fat numeric; n int := 0;
        cfat uuid := (select id from fin_categorias where sistema = 'faturamento');
begin
  if not public.ve_caixa() then raise exception 'Sem permissão.'; end if;
  select coalesce(sum(faturamento), 0) into fat from resultados_contas where mes = m0;
  -- faturamento do mês: uma entrada, atualizada enquanto o mês não fecha (data: hoje no mês vigente, último dia nos anteriores)
  if not public.fin_mes_fechado(m0) and m0 <= hoje then
    insert into fin_lancamentos (tipo, categoria_id, descricao, valor, status, data_pagamento, origem, ref)
    values ('entrada', cfat, 'Faturamento do mês (planilha de resultados)', fat, 'pago', least(m1, hoje), 'faturamento', 'fat:' || to_char(m0, 'YYYY-MM'))
    on conflict (origem, ref) where ref is not null do update set valor = excluded.valor, data_pagamento = excluded.data_pagamento
      where fin_lancamentos.valor is distinct from excluded.valor or fin_lancamentos.data_pagamento is distinct from excluded.data_pagamento;
  end if;
  for f in select * from fin_fixos where ativo and inicio <= m1 loop
    for d in
      select case when f.frequencia = 'mensal' then least(m0 + (f.dia - 1), m1) end where f.frequencia = 'mensal'
      union all
      select g::date from generate_series(m0, m1, interval '1 day') g where f.frequencia = 'semanal' and extract(isodow from g) = f.dia
    loop
      continue when d < f.inicio or public.fin_mes_fechado(d);
      v := coalesce(f.valor, round(fat * f.pct_faturamento / 100, 2));
      insert into fin_lancamentos (tipo, categoria_id, descricao, valor, status, vencimento, origem, ref, fixo_id)
      values ('saida', f.categoria_id, f.nome, v, 'previsto', d, 'fixo', 'fixo:' || f.id || ':' || d, f.id)
      on conflict (origem, ref) where ref is not null do update set valor = excluded.valor
        where fin_lancamentos.status = 'previsto' and fin_lancamentos.valor is distinct from excluded.valor;
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function public.fin_gerar_mes(date) from public, anon;
grant execute on function public.fin_gerar_mes(date) to authenticated;

-- salário pago: marca o item da folha e lança a saída (desfazer apaga a saída)
alter table public.folha_itens add column if not exists pago_em date;
create or replace function public.marcar_salarios_pagos(p_ids uuid[], p_pago boolean, p_data date default null) returns int
language plpgsql security definer set search_path = public as $$
declare i record; n int := 0; cs uuid := (select id from fin_categorias where sistema = 'salario');
        d date := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date);
begin
  if not public.ve_caixa() then raise exception 'Sem permissão.'; end if;
  if p_pago and d > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data do pagamento não pode ser no futuro.'; end if;
  for i in select * from folha_itens where id = any(p_ids) loop
    if p_pago then
      update folha_itens set pago_em = d where id = i.id;
      insert into fin_lancamentos (tipo, categoria_id, descricao, valor, status, data_pagamento, origem, ref)
      values ('saida', cs, 'Salário de ' || to_char(i.mes, 'MM/YYYY') || ' · ' || i.nome || ' (' || i.papel || ')', i.total, 'pago', d, 'salario', 'sal:' || i.id)
      on conflict (origem, ref) where ref is not null do update set valor = excluded.valor, data_pagamento = excluded.data_pagamento, descricao = excluded.descricao;
    else
      delete from fin_lancamentos where origem = 'salario' and ref = 'sal:' || i.id;
      update folha_itens set pago_em = null where id = i.id;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.marcar_salarios_pagos(uuid[], boolean, date) from public, anon;
grant execute on function public.marcar_salarios_pagos(uuid[], boolean, date) to authenticated;

-- promoção semanal paga: também vira saída no caixa
create or replace function public.marcar_promos_pagas(p_ids uuid[], p_pago boolean default true, p_data date default null) returns int
language plpgsql security definer set search_path = public as $$
declare n int; cs uuid := (select id from fin_categorias where sistema = 'semanal');
begin
  if not coalesce(public.meu_perfil() in ('financeiro', 'diretoria'), false) then raise exception 'Sem permissão.'; end if;
  if p_pago and p_data is not null and p_data > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data do pagamento não pode ser no futuro.'; end if;
  update promo_registros
     set pago_em = case when p_pago then coalesce((p_data::timestamp + time '12:00') at time zone 'America/Sao_Paulo', now()) end,
         pago_por = case when p_pago then auth.uid() end, atualizado_em = now()
   where id = any(p_ids) and (not p_pago or status = 'validada');
  get diagnostics n = row_count;
  if p_pago then
    insert into fin_lancamentos (tipo, categoria_id, descricao, valor, status, data_pagamento, origem, ref)
    select 'saida', cs, coalesce(p.nome, 'Promoção') || ' · ' || coalesce(a.nome, l.nome, '') || coalesce(' · ' || g.detalhe, ''), g.valor, 'pago',
           (g.pago_em at time zone 'America/Sao_Paulo')::date, 'semanal', 'sem:' || g.id
      from promo_registros g left join promocoes p on p.id = g.promocao_id left join agentes a on a.id = g.agente_id left join liderancas l on l.id = g.lideranca_id
     where g.id = any(p_ids) and g.pago_em is not null
    on conflict (origem, ref) where ref is not null do update set valor = excluded.valor, data_pagamento = excluded.data_pagamento;
  else
    delete from fin_lancamentos where origem = 'semanal' and ref = any(select 'sem:' || x from unnest(p_ids) x);
  end if;
  return n;
end $$;
revoke all on function public.marcar_promos_pagas(uuid[], boolean, date) from public, anon;
grant execute on function public.marcar_promos_pagas(uuid[], boolean, date) to authenticated;

-- promoções que já tinham sido marcadas como pagas: entram no caixa
insert into public.fin_lancamentos (tipo, categoria_id, descricao, valor, status, data_pagamento, origem, ref)
select 'saida', (select id from public.fin_categorias where sistema = 'semanal'), coalesce(p.nome, 'Promoção') || ' · ' || coalesce(a.nome, l.nome, '') || coalesce(' · ' || g.detalhe, ''),
       g.valor, 'pago', (g.pago_em at time zone 'America/Sao_Paulo')::date, 'semanal', 'sem:' || g.id
  from public.promo_registros g left join public.promocoes p on p.id = g.promocao_id left join public.agentes a on a.id = g.agente_id left join public.liderancas l on l.id = g.lideranca_id
 where g.pago_em is not null
on conflict (origem, ref) where ref is not null do nothing;
