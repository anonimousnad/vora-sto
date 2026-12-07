/* Financeiro, promoções e folha.
   1) Perfis 'financeiro' e 'suporte' (o suporte por enquanto só valida e cria promoções).
   2) Hora da conta (para a "última do dia").
   3) O financeiro mexe nas regras de remuneração; toda mudança fica registrada.
   4) Promoções: fixas (alto/altíssimo, rei da semana, imparável, última do dia) e esporádicas por faixa de contas.
      O sistema gera os registros; alto/altíssimo é validado à mão; as demais passam por 3 dias úteis de carência.
      Se uma conta que gerou a promoção sai da planilha, o registro vai para revisão até alguém justificar.
   5) Folha do mês: prévia com ajustes, disparo, confirmação ou contestação de cada pessoa. */

-- =========================================================
-- 1) perfis
-- =========================================================
alter table public.perfis drop constraint if exists perfis_perfil_check;
alter table public.perfis add constraint perfis_perfil_check check (perfil in ('admin','lider','diretoria','closer','agente','financeiro','suporte'));
alter table public.convites drop constraint if exists convites_perfil_check;
alter table public.convites add constraint convites_perfil_check check (perfil in ('admin','lider','diretoria','closer','agente','financeiro','suporte'));

create or replace function public.ve_financas() returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(public.meu_perfil() in ('admin','diretoria','financeiro'), false) $$;
create or replace function public.edita_financas() returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(public.meu_perfil() in ('admin','financeiro'), false) $$;
create or replace function public.valida_promo() returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(public.meu_perfil() in ('admin','financeiro','suporte'), false) $$;
create or replace function public.cria_promo() returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(public.meu_perfil() in ('admin','financeiro','diretoria','suporte'), false) $$;
create or replace function public.ve_promos() returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(public.meu_perfil() in ('admin','financeiro','diretoria','suporte'), false) $$;
revoke all on function public.ve_financas(), public.edita_financas(), public.valida_promo(), public.cria_promo(), public.ve_promos() from public, anon;
grant execute on function public.ve_financas(), public.edita_financas(), public.valida_promo(), public.cria_promo(), public.ve_promos() to authenticated;

-- financeiro e suporte leem o necessário para calcular (resultados, cadastro, configurações), sem o operacional
drop policy if exists fin_leitura on public.resultados_contas;
create policy fin_leitura on public.resultados_contas for select to authenticated using (public.meu_perfil() in ('financeiro','suporte'));
drop policy if exists fin_leitura on public.agentes;
create policy fin_leitura on public.agentes for select to authenticated using (public.meu_perfil() in ('financeiro','suporte'));
drop policy if exists fin_leitura on public.equipes;
create policy fin_leitura on public.equipes for select to authenticated using (public.meu_perfil() in ('financeiro','suporte'));
drop policy if exists fin_leitura on public.liderancas;
create policy fin_leitura on public.liderancas for select to authenticated using (public.meu_perfil() in ('financeiro','suporte'));
drop policy if exists fin_leitura on public.configuracoes;
create policy fin_leitura on public.configuracoes for select to authenticated using (public.meu_perfil() in ('financeiro','suporte'));
drop policy if exists fin_leitura on public.resultados_resumo;
create policy fin_leitura on public.resultados_resumo for select to authenticated using (public.meu_perfil() in ('financeiro','suporte'));

-- =========================================================
-- 2) hora da conta
-- =========================================================
alter table public.resultados_contas add column if not exists hora time;

-- =========================================================
-- 3) regras de remuneração: financeiro edita; histórico de mudanças
-- =========================================================
drop policy if exists rem_fin on public.remuneracao_lideranca;
create policy rem_fin on public.remuneracao_lideranca for all to authenticated using (public.meu_perfil() = 'financeiro') with check (public.meu_perfil() = 'financeiro');
drop policy if exists remc_fin on public.remuneracao_closer;
create policy remc_fin on public.remuneracao_closer for all to authenticated using (public.meu_perfil() = 'financeiro') with check (public.meu_perfil() = 'financeiro');
drop policy if exists rar_fin on public.remuneracao_agente_regra;
create policy rar_fin on public.remuneracao_agente_regra for all to authenticated using (public.meu_perfil() = 'financeiro') with check (public.meu_perfil() = 'financeiro');
drop policy if exists rem_conta_fin on public.remuneracao_conta;
create policy rem_conta_fin on public.remuneracao_conta for all to authenticated using (public.meu_perfil() = 'financeiro') with check (public.meu_perfil() = 'financeiro');
drop policy if exists metas_fin on public.metas_closer;
create policy metas_fin on public.metas_closer for all to authenticated using (public.meu_perfil() = 'financeiro') with check (public.meu_perfil() = 'financeiro');
drop policy if exists cfg_fin on public.configuracoes;
create policy cfg_fin on public.configuracoes for all to authenticated
  using (public.meu_perfil() = 'financeiro' and (chave like 'head\_%' or chave like 'closer\_%' or chave = 'meta_individual'))
  with check (public.meu_perfil() = 'financeiro' and (chave like 'head\_%' or chave like 'closer\_%' or chave = 'meta_individual'));
-- o financeiro precisa ver as contas (nome, perfil) para a folha
drop policy if exists fin_perfis on public.perfis;
create policy fin_perfis on public.perfis for select to authenticated using (public.meu_perfil() = 'financeiro');

create table if not exists public.log_remuneracao (
  id bigserial primary key,
  tabela text not null,
  antes jsonb,
  depois jsonb,
  por uuid default auth.uid(),
  em timestamptz not null default now()
);
alter table public.log_remuneracao enable row level security;
drop policy if exists log_rem_ver on public.log_remuneracao;
create policy log_rem_ver on public.log_remuneracao for select to authenticated using (public.ve_financas());
grant select on public.log_remuneracao to authenticated;

create or replace function public.registra_remuneracao() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'configuracoes' then
    declare k text := coalesce(to_jsonb(new) ->> 'chave', to_jsonb(old) ->> 'chave');
    begin
      if not (k like 'head\_%' or k like 'closer\_%' or k = 'meta_individual') then return coalesce(new, old); end if;
    end;
  end if;
  insert into log_remuneracao (tabela, antes, depois) values (tg_table_name, case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
do $$ declare t text; begin
  foreach t in array array['remuneracao_lideranca','remuneracao_closer','remuneracao_agente_regra','remuneracao_conta','metas_closer','configuracoes'] loop
    execute format('drop trigger if exists log_rem on public.%I', t);
    execute format('create trigger log_rem after insert or update or delete on public.%I for each row execute function public.registra_remuneracao()', t);
  end loop;
end $$;

-- =========================================================
-- 4) promoções
-- =========================================================
create table if not exists public.promocoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo text not null check (tipo in ('alto','rei','imparavel','ultima','faixas','pote')),
  alvo text not null default 'agentes' check (alvo in ('agentes','heads')),
  equipes text[],                                   -- null = todas
  inicio date,                                      -- null = desde sempre
  fim date,                                         -- null = contínua
  parametros jsonb not null default '{}'::jsonb,
  ativo boolean not null default true,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now()
);
alter table public.promocoes enable row level security;
drop policy if exists promo_ver on public.promocoes;
create policy promo_ver on public.promocoes for select to authenticated
  using (public.ve_promos() or public.meu_perfil() in ('lider','agente'));
drop policy if exists promo_criar on public.promocoes;
create policy promo_criar on public.promocoes for insert to authenticated with check (public.cria_promo() and tipo = 'faixas');
drop policy if exists promo_editar on public.promocoes;
create policy promo_editar on public.promocoes for update to authenticated using (public.cria_promo()) with check (public.cria_promo());
grant select, insert, update on public.promocoes to authenticated;

insert into public.promocoes (id, nome, tipo, parametros, criado_por) values
  ('00000000-0000-0000-0000-0000000000b1', 'Cliente de perfil alto ou altíssimo', 'alto', '{"valor":100}', null),
  ('00000000-0000-0000-0000-0000000000b2', 'Rei da semana', 'rei', '{"minimo":4,"valor":300}', null),
  ('00000000-0000-0000-0000-0000000000b3', 'Agente imparável', 'imparavel', '{"dois":50,"tres":80}', null),
  ('00000000-0000-0000-0000-0000000000b4', 'Última do dia', 'ultima', '{"apos":"19:00","valor":50}', null)
on conflict (id) do nothing;
insert into public.promocoes (id, nome, tipo, inicio, fim, parametros, criado_por) values
  ('00000000-0000-0000-0000-0000000000b5', 'Início do mês', 'faixas', '2026-12-01', '2026-12-09', '{"faixas":[{"min":5,"valor":500},{"min":7,"valor":800}]}', null)
on conflict (id) do nothing;

alter table public.promocoes drop constraint if exists promocoes_tipo_check;
alter table public.promocoes add constraint promocoes_tipo_check check (tipo in ('alto','rei','imparavel','ultima','faixas','pote'));
insert into public.promocoes (id, nome, tipo, parametros, criado_por) values
  ('00000000-0000-0000-0000-0000000000b6', 'Pote de ouro', 'pote',
   '{"ponto_meta":10,"ponto_alto":14,"cofre_meta":50,"cofre_alto":50,"minimo":50,"dias_uteis":23,"pct_agente":30,"pct_escritorio":10,"pct_time":60}', null)
on conflict (id) do nothing;

create table if not exists public.promo_registros (
  id uuid primary key default gen_random_uuid(),
  promocao_id uuid not null references public.promocoes(id) on delete cascade,
  agente_id uuid references public.agentes(id) on delete cascade,
  lideranca_id uuid references public.liderancas(id) on delete cascade,
  benef text not null,                             -- 'ag:<id>' ou 'lid:<id>'
  referencia text not null,                        -- dia, semana (segunda) ou período
  mes_pagamento date not null,                     -- 1º dia do mês em que entra no salário
  valor numeric(12,2) not null default 0,          -- valor que vale se validado
  qtd int,                                          -- alto: contas de perfil alto no dia
  qtd_validada int,
  contas jsonb not null default '{}'::jsonb,       -- { "AAAA-MM-DD": n } contas que sustentam a promoção
  status text not null check (status in ('andamento','carencia','validacao','validada','recusada','revisao','cancelada')),
  status_antes text,
  libera_em date,
  detalhe text,
  motivo text,
  validado_por uuid,
  validado_em timestamptz,
  atualizado_em timestamptz not null default now(),
  unique (promocao_id, benef, referencia)
);
create index if not exists promo_reg_mes on public.promo_registros (mes_pagamento, status);
alter table public.promo_registros enable row level security;
drop policy if exists preg_ver on public.promo_registros;
create policy preg_ver on public.promo_registros for select to authenticated
  using (public.ve_promos()
     or (public.meu_perfil() = 'lider' and (lideranca_id = (select lideranca_id from perfis where id = auth.uid())
          or exists (select 1 from agentes a where a.id = agente_id and a.equipe_id = public.minha_equipe())))
     or (public.sou_agente() and agente_id = public.meu_agente()));
grant select on public.promo_registros to authenticated;

create or replace function public.mais_dias_uteis(d date, n int) returns date
language plpgsql immutable as $$
declare r date := d; k int := 0;
begin
  while k < n loop r := r + 1; if extract(isodow from r) < 6 then k := k + 1; end if; end loop;
  return r;
end $$;

/* grava ou atualiza um registro gerado automaticamente, respeitando o que já foi decidido à mão */
create or replace function public.promo_upsert(p_promo uuid, p_ag uuid, p_lid uuid, p_ref text, p_mes date, p_valor numeric, p_qtd int,
                                               p_contas jsonb, p_status text, p_libera date, p_detalhe text) returns void
language plpgsql security definer set search_path = public as $$
declare r promo_registros; b text := case when p_ag is not null then 'ag:' || p_ag else 'lid:' || p_lid end;
begin
  select * into r from promo_registros where promocao_id = p_promo and benef = b and referencia = p_ref;
  if not found then
    insert into promo_registros (promocao_id, agente_id, lideranca_id, benef, referencia, mes_pagamento, valor, qtd, contas, status, libera_em, detalhe)
    values (p_promo, p_ag, p_lid, b, p_ref, p_mes, p_valor, p_qtd, p_contas, p_status, p_libera, p_detalhe);
    return;
  end if;
  -- voltou a ser o ganhador da semana (rei ou pote): sai da revisão automática
  if r.status = 'revisao' and r.motivo in ('O resultado da semana mudou', 'O resultado do pote mudou') then
    update promo_registros set status = coalesce(status_antes, p_status), status_antes = null, motivo = null, atualizado_em = now() where id = r.id returning * into r;
  end if;
  if r.status in ('recusada','cancelada','revisao') then return; end if;
  -- mudou para melhor (mais contas, sequência maior): atualiza e, se precisar, volta para carência ou validação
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
  end if;
end $$;

/* POTE DE OURO: pontos e cofre de uma semana (segunda a domingo).
   Meta do dia da equipe = meta de contas do mês (planilha) ÷ dias úteis; cliente alto/altíssimo conta ao lançar e sai se a validação recusar. */
create or replace function public.pote_calc(p_seg date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  w date := date_trunc('week', p_seg)::date; pr promocoes; par jsonb; res jsonb; venc record; top1 record; top2 record; cofre numeric;
begin
  select * into pr from promocoes where tipo = 'pote' order by ativo desc, criado_em limit 1;
  if not found then return null; end if;
  par := pr.parametros;
  create temp table if not exists _pc (agente_id uuid, equipe_id text, data date, faturamento numeric, alto int) on commit drop;
  create temp table if not exists _pd (equipe_id text, data date, contas int, meta_dia int, bateu boolean) on commit drop;
  delete from _pc where true; delete from _pd where true;
  -- contas da semana; alto vale 1, a menos que a validação tenha recusado ou reduzido
  insert into _pc
  select rc.agente_id, rc.equipe_id, rc.data, coalesce(rc.faturamento, 0),
         case when norm_nome(rc.potencial) in ('alto','altissimo') then 1 else 0 end
    from resultados_contas rc
   where rc.agente_id is not null and rc.data between w and w + 6 and (pr.equipes is null or rc.equipe_id = any(pr.equipes));
  update _pc c set alto = 0 where c.alto = 1 and exists (
    select 1 from promo_registros g join promocoes a on a.id = g.promocao_id and a.tipo = 'alto'
     where g.agente_id = c.agente_id and g.referencia = c.data::text and g.status in ('recusada','cancelada'));
  -- validação parcial: mantém só a quantidade validada (as primeiras da lista)
  update _pc c set alto = 0 from (
    select c2.ctid t, row_number() over (partition by c2.agente_id, c2.data order by c2.faturamento desc) rn, g.qtd_validada q
      from _pc c2 join promo_registros g on g.agente_id = c2.agente_id and g.referencia = c2.data::text and g.status = 'validada' and g.qtd_validada is not null
      join promocoes a on a.id = g.promocao_id and a.tipo = 'alto' where c2.alto = 1) v
   where c.ctid = v.t and v.rn > v.q;
  -- meta do dia por equipe
  insert into _pd
  select e.id, d::date, (select count(*) from _pc where equipe_id = e.id and data = d::date),
         ceil(m.meta / greatest(coalesce((par->>'dias_uteis')::numeric, 23), 1))::int, false
    from equipes e cross join generate_series(w, w + 6, '1 day') d
    join lateral (select (r.valor #>> '{}')::numeric meta from resultados_resumo r
                   where r.mes = date_trunc('month', d)::date and r.chave like 'meta_equipe:%'
                     and split_part(norm_nome(substr(r.chave, 13)), ' ', 1) = split_part(norm_nome(e.nome), ' ', 1)
                     and jsonb_typeof(r.valor) in ('number','string') limit 1) m on m.meta > 0
   where e.ativo and (pr.equipes is null or e.id = any(pr.equipes));
  update _pd set bateu = contas >= meta_dia and contas > 0 where true;

  with eq as (
    select e.id, e.nome, e.ordem,
      coalesce((select count(*) from _pd where equipe_id = e.id and bateu), 0) dias_meta,
      coalesce((select sum(alto) from _pc where equipe_id = e.id), 0) altos,
      coalesce((select sum(faturamento) from _pc where equipe_id = e.id), 0) fat,
      (select max(meta_dia) from _pd where equipe_id = e.id) meta_dia
    from equipes e where e.ativo and (pr.equipes is null or e.id = any(pr.equipes))),
  eqp as (select *, dias_meta * (par->>'ponto_meta')::numeric + altos * (par->>'ponto_alto')::numeric pontos from eq),
  ag as (
    select c.agente_id id, a.nome, c.equipe_id,
      sum(c.alto) * (par->>'ponto_alto')::numeric
        + (select count(distinct d.data) from _pd d where d.equipe_id = c.equipe_id and d.bateu and exists (select 1 from _pc c3 where c3.agente_id = c.agente_id and c3.data = d.data)) * (par->>'ponto_meta')::numeric pontos,
      sum(c.faturamento) fat, sum(c.alto) altos
    from _pc c join agentes a on a.id = c.agente_id group by c.agente_id, a.nome, c.equipe_id)
  select jsonb_build_object(
    'semana', w, 'fim', w + 6, 'parametros', par, 'nome', pr.nome,
    'cofre', (select coalesce(sum(dias_meta), 0) * (par->>'cofre_meta')::numeric + coalesce(sum(altos), 0) * (par->>'cofre_alto')::numeric from eq),
    'equipes', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'pontos', pontos, 'dias_meta', dias_meta, 'altos', altos, 'meta_dia', meta_dia, 'fat', fat,
                  'dias', (select coalesce(jsonb_agg(jsonb_build_object('data', d.data, 'contas', d.contas, 'bateu', d.bateu,
                                 'altos', (select coalesce(sum(alto), 0) from _pc where equipe_id = eqp.id and data = d.data)) order by d.data), '[]') from _pd d where d.equipe_id = eqp.id)
                ) order by pontos desc, fat desc, ordem), '[]') from eqp),
    'agentes', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'equipe_id', equipe_id, 'pontos', pontos, 'altos', altos) order by pontos desc, fat desc), '[]')
                  from (select * from ag where pontos > 0 order by pontos desc, fat desc limit 10) t)
  ) into res;

  cofre := (res->>'cofre')::numeric;
  select * into venc from jsonb_to_recordset(res->'equipes') as x(id text, nome text, pontos numeric, fat numeric)
   where pontos >= coalesce((par->>'minimo')::numeric, 50) order by pontos desc, fat desc limit 1;
  if venc.id is not null then
    select c.agente_id id, a.nome, sum(c.alto) * (par->>'ponto_alto')::numeric
        + (select count(distinct d.data) from _pd d where d.equipe_id = venc.id and d.bateu and exists (select 1 from _pc c3 where c3.agente_id = c.agente_id and c3.data = d.data)) * (par->>'ponto_meta')::numeric pontos,
        sum(c.faturamento) fat
      into top1 from _pc c join agentes a on a.id = c.agente_id where c.equipe_id = venc.id
     group by c.agente_id, a.nome order by 3 desc, 4 desc limit 1;
    select c.agente_id id, a.nome, sum(c.alto) * (par->>'ponto_alto')::numeric
        + (select count(distinct d.data) from _pd d where d.equipe_id = c.equipe_id and d.bateu and exists (select 1 from _pc c3 where c3.agente_id = c.agente_id and c3.data = d.data)) * (par->>'ponto_meta')::numeric pontos,
        sum(c.faturamento) fat
      into top2 from _pc c join agentes a on a.id = c.agente_id where c.agente_id is distinct from top1.id
     group by c.agente_id, a.nome, c.equipe_id order by 3 desc, 4 desc limit 1;
    res := res || jsonb_build_object(
      'vencedor', jsonb_build_object('id', venc.id, 'nome', venc.nome, 'pontos', venc.pontos),
      'agente_time', case when top1.id is not null and top1.pontos > 0 then jsonb_build_object('id', top1.id, 'nome', top1.nome, 'pontos', top1.pontos, 'valor', round(cofre * (par->>'pct_agente')::numeric / 100, 2)) end,
      'agente_escritorio', case when top2.id is not null and top2.pontos > 0 then jsonb_build_object('id', top2.id, 'nome', top2.nome, 'pontos', top2.pontos, 'valor', round(cofre * (par->>'pct_escritorio')::numeric / 100, 2)) end,
      'happy_hour', round(cofre * (par->>'pct_time')::numeric / 100, 2));
  end if;
  return res;
end $$;
revoke all on function public.pote_calc(date) from public, anon, authenticated;

/* leitura do pote pelas telas: heads e quem cuida das promoções (STO, financeiro, suporte, diretoria) */
create or replace function public.pote_semana(p_seg date) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not (public.ve_promos() or public.meu_perfil() = 'lider') then raise exception 'Sem permissão.'; end if;
  return public.pote_calc(p_seg);
end $$;
revoke all on function public.pote_semana(date) from public, anon;
grant execute on function public.pote_semana(date) to authenticated;

/* recalcula as promoções do mês (chamada pela sincronização da planilha e pelas telas de promoções) */
create or replace function public.gerar_promocoes(p_mes date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m_ini date := date_trunc('month', p_mes)::date; m_fim date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  p promocoes; r record; w date; n_gerados int := 0;
begin
  if auth.uid() is not null and not (public.ve_promos() or public.meu_perfil() in ('lider','agente')) then raise exception 'Sem permissão.'; end if;

  -- base: contas válidas do período (agente e data conhecidos)
  create temp table if not exists _c (agente_id uuid, equipe_id text, data date, hora time, faturamento numeric, potencial text) on commit drop;
  delete from _c where true;
  insert into _c select agente_id, equipe_id, data, hora, coalesce(faturamento, 0), norm_nome(potencial)
    from resultados_contas where agente_id is not null and data between m_ini - 7 and m_fim + 7;

  for p in select * from promocoes pr where pr.ativo and (pr.inicio is null or pr.inicio <= m_fim) and (pr.fim is null or pr.fim >= m_ini) loop
    -- ALTO / ALTÍSSIMO: por agente e dia, validação manual
    if p.tipo = 'alto' then
      for r in select agente_id, data, count(*) n from _c
               where data between greatest(m_ini, coalesce(p.inicio, m_ini)) and least(m_fim, coalesce(p.fim, m_fim)) and potencial in ('alto','altissimo')
                 and (p.equipes is null or equipe_id = any(p.equipes)) group by 1, 2 loop
        perform promo_upsert(p.id, r.agente_id, null, r.data::text, m_ini, (p.parametros->>'valor')::numeric * r.n, r.n::int,
                             jsonb_build_object(r.data::text, r.n), 'validacao', null, r.n || ' conta' || case when r.n > 1 then 's' else '' end || ' de perfil alto/altíssimo');
        n_gerados := n_gerados + 1;
      end loop;

    -- REI DA SEMANA: semana de segunda a domingo; entra no mês do domingo; só depois que a semana termina
    elsif p.tipo = 'rei' then
      for w in select generate_series(date_trunc('week', m_ini)::date, m_fim, '7 days')::date loop
        continue when w + 6 < m_ini or w + 6 > m_fim or w + 6 >= hoje;
        select agente_id, count(*) n, sum(faturamento) f into r from _c
          where data between w and w + 6 and (p.equipes is null or equipe_id = any(p.equipes))
          group by agente_id having count(*) >= (p.parametros->>'minimo')::int order by 2 desc, 3 desc limit 1;
        if found then
          perform promo_upsert(p.id, r.agente_id, null, w::text, m_ini, (p.parametros->>'valor')::numeric, r.n::int,
            (select jsonb_object_agg(d::text, k) from (select data d, count(*) k from _c where agente_id = r.agente_id and data between w and w + 6 group by 1) x),
            'carencia', mais_dias_uteis(w + 6, 3), r.n || ' contas na semana de ' || to_char(w, 'DD/MM') || ' a ' || to_char(w + 6, 'DD/MM'));
          n_gerados := n_gerados + 1;
          -- se antes havia outro rei nesta semana, ele vai para revisão
          update promo_registros set status_antes = status, status = 'revisao', motivo = 'O resultado da semana mudou', atualizado_em = now()
           where promocao_id = p.id and referencia = w::text and benef <> 'ag:' || r.agente_id and status not in ('recusada','cancelada','revisao');
        end if;
      end loop;

    -- AGENTE IMPARÁVEL: maior sequência de dias seguidos com conta dentro da semana (seg a dom); 2 dias e 3 ou mais
    elsif p.tipo = 'imparavel' then
      for r in
        with dias as (select distinct agente_id, data, date_trunc('week', data)::date sem from _c
                      where data between date_trunc('week', m_ini)::date and m_fim and data < hoje and (p.equipes is null or equipe_id = any(p.equipes))),
        grp as (select *, data - (row_number() over (partition by agente_id, sem order by data))::int g from dias),
        seq as (select agente_id, sem, min(data) a, max(data) b, count(*) n from grp group by agente_id, sem, g),
        melhor as (select distinct on (agente_id, sem) * from seq order by agente_id, sem, n desc, b)
        select * from melhor where n >= 2 and b between m_ini and m_fim
      loop
        perform promo_upsert(p.id, r.agente_id, null, r.sem::text, m_ini,
          case when r.n >= 3 then (p.parametros->>'tres')::numeric else (p.parametros->>'dois')::numeric end, r.n::int,
          (select jsonb_object_agg(d::text, k) from (select data d, count(*) k from _c where agente_id = r.agente_id and data between r.a and r.b group by 1) x),
          'carencia', mais_dias_uteis(r.b, 3), r.n || ' dias seguidos (' || to_char(r.a, 'DD/MM') || ' a ' || to_char(r.b, 'DD/MM') || ')');
        n_gerados := n_gerados + 1;
      end loop;

    -- ÚLTIMA DO DIA: a última conta do dia depois do horário; um agente só; empate vai para validação
    elsif p.tipo = 'ultima' then
      for r in
        select data, max(hora) h from _c where data between m_ini and m_fim and data < hoje and hora >= (p.parametros->>'apos')::time
          and (p.equipes is null or equipe_id = any(p.equipes)) group by data
      loop
        declare quem uuid[]; begin
          select array_agg(distinct agente_id) into quem from _c where data = r.data and hora = r.h;
          perform promo_upsert(p.id, quem[1], null, r.data::text, m_ini, (p.parametros->>'valor')::numeric, 1, jsonb_build_object(r.data::text, 1),
            case when array_length(quem, 1) > 1 then 'validacao' else 'carencia' end, mais_dias_uteis(r.data, 3),
            'Última conta do dia às ' || to_char(r.h, 'HH24:MI') || case when array_length(quem, 1) > 1 then ' (empate de horário: confira)' else '' end);
          n_gerados := n_gerados + 1;
        end;
      end loop;

    -- POTE DE OURO (equipes): semana de segunda a domingo; paga 30% ao agente que mais pontuou no time vencedor
    -- e 10% a quem mais pontuou no escritório (outra pessoa); os 60% do happy hour aparecem na tela do pote
    elsif p.tipo = 'pote' then
      for w in select generate_series(date_trunc('week', m_ini)::date, m_fim, '7 days')::date loop
        continue when w + 6 < m_ini or w + 6 > m_fim or w + 6 >= hoje;
        declare j jsonb := public.pote_calc(w); ganhadores text[] := '{}'; x jsonb; rot text; begin
          for x, rot in select j->'agente_time', 'maior pontuação do time vencedor (' || (j->'vencedor'->>'nome') || ')' union all select j->'agente_escritorio', 'maior pontuação do escritório' loop
            continue when x is null or jsonb_typeof(x) <> 'object';
            perform promo_upsert(p.id, (x->>'id')::uuid, null, w::text, m_ini, (x->>'valor')::numeric, (x->>'pontos')::int,
              (select coalesce(jsonb_object_agg(d::text, k), '{}'::jsonb) from (select data d, count(*) k from _c where agente_id = (x->>'id')::uuid and data between w and w + 6 group by 1) z),
              'carencia', mais_dias_uteis(w + 6, 3), (x->>'pontos') || ' pontos, ' || rot || ' na semana de ' || to_char(w, 'DD/MM'));
            ganhadores := ganhadores || ('ag:' || (x->>'id'));
            n_gerados := n_gerados + 1;
          end loop;
          update promo_registros set status_antes = status, status = 'revisao', motivo = 'O resultado do pote mudou', atualizado_em = now()
           where promocao_id = p.id and referencia = w::text and not (benef = any(ganhadores)) and status not in ('recusada','cancelada','revisao');
        end;
      end loop;

    -- FAIXAS (promoções esporádicas): contas no período; vale a faixa mais alta; entra no mês em que o período termina
    elsif p.tipo = 'faixas' and p.inicio is not null and p.fim is not null and p.fim between m_ini and m_fim then
      for r in
        select case when p.alvo = 'heads' then null else c.agente_id end ag, case when p.alvo = 'heads' then l.id end lid, count(*) n
          from _c c left join liderancas l on l.equipe_id = c.equipe_id and l.ativo
         where c.data between p.inicio and p.fim and (p.equipes is null or c.equipe_id = any(p.equipes)) and (p.alvo <> 'heads' or l.id is not null)
         group by 1, 2
      loop
        declare v numeric; begin
          select max((f->>'valor')::numeric) into v from jsonb_array_elements(p.parametros->'faixas') f where r.n >= (f->>'min')::int;
          continue when v is null;
          perform promo_upsert(p.id, r.ag, r.lid, p.inicio::text || '..' || p.fim::text, m_ini, v, r.n::int,
            (select jsonb_object_agg(d::text, k) from (select c2.data d, count(*) k from _c c2 left join liderancas l2 on l2.equipe_id = c2.equipe_id and l2.ativo
               where c2.data between p.inicio and p.fim and (case when p.alvo = 'heads' then l2.id = r.lid else c2.agente_id = r.ag end) group by 1) x),
            case when p.fim >= hoje then 'andamento' else 'carencia' end, mais_dias_uteis(p.fim, 3),
            r.n || ' contas de ' || to_char(p.inicio, 'DD/MM') || ' a ' || to_char(p.fim, 'DD/MM'));
          n_gerados := n_gerados + 1;
        end;
      end loop;
    end if;
  end loop;

  -- contas que saíram da planilha: se hoje há menos contas do que as que sustentaram a promoção, vai para revisão
  update promo_registros g set status_antes = g.status, status = 'revisao', motivo = 'Conta saiu da planilha', atualizado_em = now()
   where g.mes_pagamento = m_ini and g.status in ('andamento','carencia','validacao','validada')
     and exists (select 1 from jsonb_each_text(g.contas) e
                 where (select count(*) from resultados_contas rc
                         where rc.data = e.key::date
                           and (case when g.agente_id is not null then rc.agente_id = g.agente_id
                                     else rc.equipe_id = (select equipe_id from liderancas where id = g.lideranca_id) end)
                           and ((select tipo from promocoes where id = g.promocao_id) <> 'alto' or norm_nome(rc.potencial) in ('alto','altissimo'))
                       ) < e.value::int);

  -- m_fim da carência: libera
  update promo_registros set status = 'validada', validado_em = now(), atualizado_em = now()
   where status = 'carencia' and libera_em <= hoje;

  return jsonb_build_object('ok', true, 'avaliados', n_gerados);
end $$;
revoke all on function public.gerar_promocoes(date) from public, anon;
grant execute on function public.gerar_promocoes(date) to authenticated;

/* decisões manuais: validar alto/altíssimo (total ou parcial), recusar, justificar revisão */
create or replace function public.decidir_promocao(p_id uuid, p_acao text, p_qtd int default null, p_motivo text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r promo_registros; t text;
begin
  select * into r from promo_registros where id = p_id; if not found then raise exception 'Registro não encontrado.'; end if;
  select tipo into t from promocoes where id = r.promocao_id;
  if not public.valida_promo() then raise exception 'Sem permissão para validar promoções.'; end if;
  if p_acao = 'validar' then
    update promo_registros set status = 'validada', qtd_validada = coalesce(p_qtd, qtd), motivo = nullif(trim(coalesce(p_motivo, '')), ''),
      valor = case when t = 'alto' then (select (parametros->>'valor')::numeric from promocoes where id = r.promocao_id) * coalesce(p_qtd, qtd) else valor end,
      validado_por = auth.uid(), validado_em = now(), atualizado_em = now() where id = p_id;
  elsif p_acao = 'recusar' then
    update promo_registros set status = 'recusada', motivo = nullif(trim(coalesce(p_motivo, '')), ''), validado_por = auth.uid(), validado_em = now(), atualizado_em = now() where id = p_id;
  elsif p_acao = 'reembolso' then
    update promo_registros set status = 'cancelada', motivo = 'Reembolso' || coalesce(': ' || nullif(trim(p_motivo), ''), ''), validado_por = auth.uid(), validado_em = now(), atualizado_em = now() where id = p_id;
  elsif p_acao = 'manter' then
    -- a linha saiu por erro de lançamento: a promoção continua e passa a considerar as contas de agora
    update promo_registros set status = coalesce(status_antes, 'carencia'), status_antes = null,
      motivo = 'Mantida: ' || coalesce(nullif(trim(p_motivo), ''), 'erro de lançamento'),
      contas = (select coalesce(jsonb_object_agg(d::text, k), '{}'::jsonb) from (
                  select rc.data d, count(*) k from resultados_contas rc
                   where rc.data in (select key::date from jsonb_each_text(r.contas))
                     and (case when r.agente_id is not null then rc.agente_id = r.agente_id else rc.equipe_id = (select equipe_id from liderancas where id = r.lideranca_id) end)
                     and (t <> 'alto' or norm_nome(rc.potencial) in ('alto','altissimo'))
                   group by 1) x),
      validado_por = auth.uid(), atualizado_em = now() where id = p_id;
  else raise exception 'Ação inválida.'; end if;
end $$;
revoke all on function public.decidir_promocao(uuid, text, int, text) from public, anon;
grant execute on function public.decidir_promocao(uuid, text, int, text) to authenticated;

-- a sincronização da planilha passa a gravar a hora e a recalcular as promoções dos meses enviados
create or replace function public.sync_resultados(p_token text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare a jsonb; n_linhas int := 0; n_cl int := 0; m date; meses date[] := '{}';
begin
  if not exists (select 1 from public.integracoes where nome = 'planilha' and token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')) then
    raise exception 'Chave da planilha inválida.';
  end if;

  for a in select * from jsonb_array_elements(coalesce(p_payload->'abas', '[]'::jsonb)) loop
    m := (a->>'mes')::date; meses := meses || m;
    delete from public.resultados_contas where aba = a->>'aba';
    insert into public.resultados_contas (aba, linha, mes, data, marca, agente_nome, agente_id, auxiliar_nome, auxiliar_id,
      equipe_nome, equipe_id, faturamento, potencial, origem, tratativa, primeiro_contato, cadencia, hora)
    select a->>'aba', (l->>'linha')::int, m, nullif(l->>'data', '')::date, nullif(l->>'marca', ''),
           l->>'agente', public.achar_agente(l->>'agente'),
           nullif(nullif(trim(l->>'auxiliar'), ''), '-'), public.achar_agente(nullif(nullif(trim(l->>'auxiliar'), ''), '-')),
           l->>'equipe', public.achar_equipe(l->>'equipe'),
           nullif(l->>'faturamento', '')::numeric, nullif(l->>'potencial', ''), nullif(l->>'origem', ''), nullif(l->>'tratativa', ''),
           nullif(l->>'primeiro_contato', '')::date, nullif(l->>'cadencia', '')::int,
           case when coalesce(l->>'hora', '') ~ '^\d{1,2}:\d{2}' then (l->>'hora')::time end
    from jsonb_array_elements(coalesce(a->'linhas', '[]'::jsonb)) l
    where coalesce(trim(l->>'agente'), '') <> '';
    get diagnostics n_linhas = row_count;

    delete from public.resultados_resumo where mes = m;
    insert into public.resultados_resumo (mes, chave, valor)
    select m, r->>'chave', r->'valor' from jsonb_array_elements(coalesce(a->'resumo', '[]'::jsonb)) r
    on conflict (mes, chave) do update set valor = excluded.valor, sincronizado_em = now();
  end loop;

  insert into public.closers_produtividade (data, closer_id, assumidas, espelhadas)
  select (c->>'data')::date, public.achar_agente(c->>'closer'), coalesce((c->>'assumidas')::int, 0), coalesce((c->>'espelhadas')::int, 0)
  from jsonb_array_elements(coalesce(p_payload->'closers', '[]'::jsonb)) c
  where public.achar_agente(c->>'closer') is not null
  on conflict (data, closer_id) do update set assumidas = excluded.assumidas, espelhadas = excluded.espelhadas;
  get diagnostics n_cl = row_count;

  foreach m in array meses loop perform public.gerar_promocoes(m); end loop;

  update public.integracoes set ultimo_envio = now() where nome = 'planilha';
  return jsonb_build_object('ok', true, 'linhas_ultima_aba', n_linhas, 'closers', n_cl);
end $$;
revoke all on function public.sync_resultados(text, jsonb) from public;
grant execute on function public.sync_resultados(text, jsonb) to anon, authenticated;

-- =========================================================
-- 5) folha do mês
-- =========================================================
create table if not exists public.folha_meses (
  mes date primary key,
  status text not null default 'aberta' check (status in ('aberta','disparada','fechada')),
  disparada_em timestamptz,
  disparada_por uuid,
  prazo_dias int not null default 3
);
create table if not exists public.folha_itens (
  id uuid primary key default gen_random_uuid(),
  mes date not null references public.folha_meses(mes) on delete cascade,
  pessoa text not null,                           -- 'sto:<perfil>' · 'lid:<id>' · 'clo:<id>' · 'ag:<id>'
  perfil_id uuid references public.perfis(id) on delete set null,   -- conta que recebe a confirmação
  nome text not null,
  papel text not null,
  equipe text,
  calculo jsonb not null default '{}'::jsonb,     -- fixo, comissão, promoções e explicação, como estava no disparo
  ajustes jsonb not null default '[]'::jsonb,     -- [{ "tipo": "desconto|acrescimo", "motivo": "multa|falta|outro|valor faltante", "descricao": "", "valor": 0 }]
  total numeric(12,2) not null default 0,
  status text not null default 'previa' check (status in ('previa','enviada','confirmada','contestada')),
  versao int not null default 1,
  enviada_em timestamptz,
  prazo timestamptz,
  respondida_em timestamptz,
  contestacao text,
  atualizado_em timestamptz not null default now(),
  unique (mes, pessoa)
);
alter table public.folha_meses enable row level security;
alter table public.folha_itens enable row level security;
drop policy if exists fm_ver on public.folha_meses;
create policy fm_ver on public.folha_meses for select to authenticated using (true);
drop policy if exists fm_fin on public.folha_meses;
create policy fm_fin on public.folha_meses for all to authenticated using (public.edita_financas()) with check (public.edita_financas());
drop policy if exists fi_fin on public.folha_itens;
create policy fi_fin on public.folha_itens for all to authenticated using (public.edita_financas()) with check (public.edita_financas());
drop policy if exists fi_dir on public.folha_itens;
create policy fi_dir on public.folha_itens for select to authenticated using (public.meu_perfil() = 'diretoria' and pessoa not like 'sto:%');
drop policy if exists fi_proprio on public.folha_itens;
create policy fi_proprio on public.folha_itens for select to authenticated using (perfil_id = auth.uid() and status <> 'previa');
grant select, insert, update, delete on public.folha_meses, public.folha_itens to authenticated;

/* resposta da pessoa ao demonstrativo */
create or replace function public.responder_folha(p_id uuid, p_confirma boolean, p_texto text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r folha_itens;
begin
  select * into r from folha_itens where id = p_id;
  if not found or r.perfil_id is distinct from auth.uid() or r.status = 'previa' then raise exception 'Sem acesso a este demonstrativo.'; end if;
  if not p_confirma and nullif(trim(coalesce(p_texto, '')), '') is null then raise exception 'Conte o que está errado.'; end if;
  update folha_itens set status = case when p_confirma then 'confirmada' else 'contestada' end,
    contestacao = case when p_confirma then null else trim(p_texto) end, respondida_em = now(), atualizado_em = now() where id = p_id;
  update folha_meses set status = 'fechada'
   where mes = r.mes and not exists (select 1 from folha_itens where mes = r.mes and perfil_id is not null and status <> 'confirmada');
end $$;
revoke all on function public.responder_folha(uuid, boolean, text) from public, anon;
grant execute on function public.responder_folha(uuid, boolean, text) to authenticated;
