-- Faltas não justificadas na folha: mesma regra do espelho do ponto.
-- Falta = dia de expediente (dia em que o escritório bateu ponto), antes de hoje e depois da ativação do ponto,
-- sem nenhuma batida da pessoa e sem justificativa (atestado, folga, férias…), ou dia lançado como "Falta".
-- Quem não bate ponto pelo sistema só tem falta quando ela é lançada. Antes da admissão não conta.
-- Na folha, cada falta desconta o dia + o DSR: (salário ÷ 30) × 2.
create or replace function public.ponto_faltas(p_ini date, p_fim date) returns table (perfil_id uuid, agente_id uuid, dia date)
language sql stable security definer set search_path = public as $$
  with cfg as (select coalesce(((select valor from configuracoes where chave = 'ponto_ativo')->>'ativo')::boolean, false) ativo,
                      ((select valor from configuracoes where chave = 'ponto_ativo')->>'desde')::date desde,
                      (now() at time zone 'America/Sao_Paulo')::date hoje),
  pes as (
    select p.id pid, p.agente_id ag, true conta,
           greatest(coalesce((select f.admissao from funcionarios f where f.perfil_id = p.id or (p.agente_id is not null and f.agente_id = p.agente_id) order by f.admissao desc nulls last limit 1), p.criado_em::date), p.criado_em::date) ini
      from perfis p where p.ativo and p.perfil in ('agente', 'closer', 'suporte', 'lider', 'admin')
    union all
    select null, a.id, false, null from agentes a where a.ativo and not exists (select 1 from perfis p where p.agente_id = a.id and p.ativo)),
  exp as (select distinct b.dia from ponto_batidas b, cfg where b.dia between greatest(p_ini, coalesce(cfg.desde, p_ini)) and least(p_fim, cfg.hoje - 1)),
  just as (select j.* from ponto_justificativas j where j.inicio <= p_fim and j.fim >= p_ini),
  cand as (
    -- dias de expediente sem batida
    select pes.pid, pes.ag, e.dia from pes, exp e where pes.conta and e.dia >= coalesce(pes.ini, e.dia)
       and not exists (select 1 from ponto_batidas b where b.perfil_id = pes.pid and b.dia = e.dia)
    union
    -- dias lançados como Falta
    select pes.pid, pes.ag, d::date from pes, just j, generate_series(greatest(j.inicio, p_ini), least(j.fim, p_fim), interval '1 day') d
     where j.tipo = 'Falta' and ((j.perfil_id is not null and j.perfil_id = pes.pid) or (j.agente_id is not null and j.agente_id = pes.ag)))
  select c.pid, c.ag, c.dia from cand c, cfg
   where cfg.ativo and c.dia >= coalesce(cfg.desde, c.dia) and extract(isodow from c.dia) <> 7
     and not exists (select 1 from just j where j.tipo <> 'Falta' and c.dia between j.inicio and j.fim
                      and ((j.perfil_id is null and j.agente_id is null) or j.perfil_id = c.pid or (j.agente_id is not null and j.agente_id = c.ag)))
     and (coalesce(public.meu_perfil(), '') in ('financeiro', 'diretoria', 'suporte', 'admin'))
   order by 3 $$;
revoke all on function public.ponto_faltas(date, date) from public, anon;
grant execute on function public.ponto_faltas(date, date) to authenticated;
