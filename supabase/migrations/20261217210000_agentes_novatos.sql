-- Novatos (admissão há menos de 90 dias): só os ids, para os Relatórios priorizarem as habilidades certas.
create or replace function public.agentes_novatos()
returns setof uuid language sql stable security definer set search_path = public as $$
  select f.agente_id from public.funcionarios f
  where public.tem_acesso() and f.agente_id is not null and f.admissao is not null
    and f.admissao > current_date - 90 and f.desligamento is null
$$;
revoke all on function public.agentes_novatos() from public, anon;
grant execute on function public.agentes_novatos() to authenticated;
