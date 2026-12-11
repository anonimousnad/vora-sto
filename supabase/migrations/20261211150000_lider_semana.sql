-- Líder da semana (segunda a domingo, dentro do mês) com pelo menos 4 contas: o agente que chegou ao prêmio vê a própria comemoração.
-- Só devolve quem lidera e quantas contas tem; nada de faturamento nem de outros agentes.
create or replace function public.lider_semana() returns table (agente_id uuid, contas int, semana date)
language sql stable security definer set search_path = public as $$
  with h as (select (now() at time zone 'America/Sao_Paulo')::date as d),
  w as (select greatest(date_trunc('week', d)::date, date_trunc('month', d)::date) as ini, d as hoje from h),
  c as (
    select r.agente_id, count(*)::int as contas, coalesce(sum(r.faturamento), 0) as fat
      from resultados_contas r, w
     where r.agente_id is not null and r.data between w.ini and w.hoje
     group by r.agente_id
  )
  select c.agente_id, c.contas, (select ini from w) from c
   where public.meu_perfil() is not null and c.contas >= 4
   order by c.contas desc, c.fat desc limit 1
$$;
grant execute on function public.lider_semana() to authenticated;
