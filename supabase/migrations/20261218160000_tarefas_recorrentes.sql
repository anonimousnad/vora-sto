-- Tarefas que se repetem (diária, semanal, mensal). A tarefa com recorrência é o modelo: não entra no quadro;
-- a cada dia que bate com a regra, nasce a tarefa do dia (prazo = o dia, checklist desmarcado).
-- recorrencia = { "tipo": "diaria" | "semanal" | "mensal", "dias": [..], "pausada": false }
--   diaria/semanal: dias da semana (1 = segunda … 7 = domingo); mensal: dias do mês (1–31; 31 vira o último dia em meses menores).

alter table public.tarefas add column if not exists recorrencia jsonb;
alter table public.tarefas add column if not exists modelo_id uuid references public.tarefas(id) on delete set null;
create unique index if not exists tarefas_modelo_dia on public.tarefas (modelo_id, prazo) where modelo_id is not null;
alter table public.tarefas drop constraint if exists tarefas_recorrencia_ok;
alter table public.tarefas add constraint tarefas_recorrencia_ok check (recorrencia is null or (
  recorrencia->>'tipo' in ('diaria', 'semanal', 'mensal') and jsonb_typeof(recorrencia->'dias') = 'array' and jsonb_array_length(recorrencia->'dias') > 0));

create or replace function public.tarefa_bate(r jsonb, d date) returns boolean language sql immutable as $$
  select case r->>'tipo'
    when 'mensal' then exists (select 1 from jsonb_array_elements_text(r->'dias') x
                                where least(x::int, extract(day from (date_trunc('month', d) + interval '1 month - 1 day'))::int) = extract(day from d)::int)
    else exists (select 1 from jsonb_array_elements_text(r->'dias') x where x::int = extract(isodow from d)::int) end
$$;

-- cria as tarefas do dia (pode rodar mais de uma vez: não duplica)
create or replace function public.tarefas_gerar(p_dia date default (now() at time zone 'America/Sao_Paulo')::date) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.tarefas (agente_id, para_perfil, titulo, descricao, prazo, status, checklist, criado_por, modelo_id)
  select m.agente_id, m.para_perfil, m.titulo, m.descricao, p_dia, 'afazer',
         coalesce((select jsonb_agg(jsonb_build_object('t', x->>'t', 'ok', false)) from jsonb_array_elements(m.checklist) x), '[]'::jsonb),
         m.criado_por, m.id
    from public.tarefas m
   where m.recorrencia is not null and coalesce((m.recorrencia->>'pausada')::boolean, false) = false
     and m.criado_em::date <= p_dia and public.tarefa_bate(m.recorrencia, p_dia)
  on conflict (modelo_id, prazo) where modelo_id is not null do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.tarefas_gerar(date) from public, anon;
grant execute on function public.tarefas_gerar(date) to authenticated;

-- todo dia às 00:05 (Brasília)
select cron.unschedule('tarefas_gerar') where exists (select 1 from cron.job where jobname = 'tarefas_gerar');
select cron.schedule('tarefas_gerar', '5 3 * * *', $c$ select public.tarefas_gerar() $c$);
