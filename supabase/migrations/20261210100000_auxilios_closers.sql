-- VORA STO · Closers acompanham os outros closers só pela quantidade de auxílios no mês.
-- Devolve, para cada closer ativo, quantas contas do mês tiveram ele como auxílio. Nada além da contagem.
create or replace function public.auxilios_closers(p_mes date) returns table (closer_id uuid, nome text, rotulo text, auxilios int)
language sql stable security definer set search_path = public as $$
  select a.id, a.nome, coalesce(a.rotulo, e.nome, 'Geral'),
         (select count(*)::int from resultados_contas r where r.auxiliar_id = a.id and r.mes = date_trunc('month', p_mes)::date)
    from agentes a left join equipes e on e.id = a.escopo_equipe_id
   where public.tem_acesso() and a.papel = 'closer' and a.ativo
   order by 4 desc, a.nome
$$;
grant execute on function public.auxilios_closers(date) to authenticated;
