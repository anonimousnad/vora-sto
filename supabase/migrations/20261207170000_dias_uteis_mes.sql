-- VORA STO · Dias úteis por mês (base da meta do dia do pote de ouro), editáveis por head, suporte, financeiro e STO.
--   A meta do dia vale de segunda a sábado; domingo não conta.

create table if not exists public.dias_uteis_mes (
  mes date primary key check (mes = date_trunc('month', mes)::date),
  dias int not null check (dias between 1 and 31),
  definido_por uuid default auth.uid(),
  definido_em timestamptz not null default now()
);
alter table public.dias_uteis_mes enable row level security;
drop policy if exists du_ver on public.dias_uteis_mes;
create policy du_ver on public.dias_uteis_mes for select to authenticated using (public.meu_perfil() is not null);
drop policy if exists du_editar on public.dias_uteis_mes;
create policy du_editar on public.dias_uteis_mes for all to authenticated
  using (public.meu_perfil() in ('admin', 'lider', 'suporte', 'financeiro'))
  with check (public.meu_perfil() in ('admin', 'lider', 'suporte', 'financeiro'));
grant select, insert, update, delete on public.dias_uteis_mes to authenticated;
-- dezembro de 2026 já combinado: 23 dias úteis
insert into public.dias_uteis_mes (mes, dias, definido_por) values ('2026-12-01', 23, null) on conflict (mes) do nothing;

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
         ceil(m.meta / greatest(coalesce((select du.dias from dias_uteis_mes du where du.mes = date_trunc('month', d)::date), (par->>'dias_uteis')::numeric, 23), 1))::int, false
    from equipes e cross join generate_series(w, w + 6, '1 day') d
    join lateral (select (r.valor #>> '{}')::numeric meta from resultados_resumo r
                   where r.mes = date_trunc('month', d)::date and r.chave like 'meta_equipe:%'
                     and split_part(norm_nome(substr(r.chave, 13)), ' ', 1) = split_part(norm_nome(e.nome), ' ', 1)
                     and jsonb_typeof(r.valor) in ('number','string') limit 1) m on m.meta > 0
   where e.ativo and (pr.equipes is null or e.id = any(pr.equipes))
     and extract(isodow from d) < 7;   -- meta do dia vale de segunda a sábado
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
