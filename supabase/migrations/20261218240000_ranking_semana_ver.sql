-- Ranking da semana para todos verem (agentes na tela Equipe): posição, nome do sistema, equipe e contas.
-- Mesma régua de Resultados: semana de segunda a domingo dentro do mês atual, por contas (desempate no faturamento,
-- que não é mostrado). Rei da semana: o 1º, com pelo menos 4 contas.
create or replace function public.ranking_semana_ver() returns table (pos int, agente_id uuid, nome text, equipe text, contas int, eu boolean, ini date, fim date)
language sql stable security definer set search_path = public as $$
  with d as (select (now() at time zone 'America/Sao_Paulo')::date hoje),
  s as (select greatest(hoje - ((extract(isodow from hoje)::int + 6) % 7), date_trunc('month', hoje)::date) ini,
               least(hoje - ((extract(isodow from hoje)::int + 6) % 7) + 6, (date_trunc('month', hoje) + interval '1 month - 1 day')::date) fim from d),
  c as (select r.agente_id, count(*)::int q, sum(coalesce(r.faturamento, 0)) v from resultados_contas r, s
         where r.agente_id is not null and r.data between s.ini and s.fim group by r.agente_id)
  select (row_number() over (order by c.q desc, c.v desc, c.agente_id))::int, c.agente_id, a.nome, e.nome, c.q,
         c.agente_id = public.meu_agente(), s.ini, s.fim
    from c join agentes a on a.id = c.agente_id left join equipes e on e.id = a.equipe_id, s
   where public.meu_perfil() is not null and public.meu_perfil() <> 'candidato'
   order by 1
$$;
revoke all on function public.ranking_semana_ver() from public, anon;
grant execute on function public.ranking_semana_ver() to authenticated;
