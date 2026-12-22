-- Desempenho: o escopo "quem eu posso ver" era calculado linha a linha (pode_ver_agente em cada registro).
-- Agora é calculado uma vez por consulta: vejo_todos() ou a lista agentes_que_vejo(). Mesma regra de antes.

create or replace function public.vejo_todos() returns boolean
language sql stable security definer set search_path = public as $$
  select public.tem_acesso() and public.minha_equipe() is null
$$;

create or replace function public.agentes_que_vejo() returns uuid[]
language sql stable security definer set search_path = public as $$
  select case when not public.tem_acesso() then '{}'::uuid[] else coalesce((
    select array_agg(a.id) from public.agentes a
     where public.minha_equipe() is null
        or coalesce(a.equipe_id, a.escopo_equipe_id) = public.minha_equipe()
        or a.id = (select p.agente_id from public.perfis p where p.id = auth.uid())), '{}'::uuid[]) end
$$;

revoke all on function public.vejo_todos() from public, anon;
revoke all on function public.agentes_que_vejo() from public, anon;
grant execute on function public.vejo_todos() to authenticated;
grant execute on function public.agentes_que_vejo() to authenticated;

do $d$
declare r record; q text; c text; s text;
begin
  for r in select * from pg_policies where schemaname = 'public'
            and (qual ilike '%pode_ver_agente(%' or with_check ilike '%pode_ver_agente(%') loop
    q := regexp_replace(r.qual, 'pode_ver_agente\(([^()]*)\)', '((SELECT vejo_todos()) OR (\1 = ANY ((SELECT agentes_que_vejo())::uuid[])))', 'g');
    c := regexp_replace(r.with_check, 'pode_ver_agente\(([^()]*)\)', '((SELECT vejo_todos()) OR (\1 = ANY ((SELECT agentes_que_vejo())::uuid[])))', 'g');
    s := format('alter policy %I on public.%I', r.policyname, r.tablename);
    if q is not null then s := s || ' using (' || q || ')'; end if;
    if c is not null then s := s || ' with check (' || c || ')'; end if;
    execute s;
  end loop;
end $d$;

-- índices que faltavam nas tabelas grandes
create index if not exists chamadas_data_id on public.chamadas (data, id);
drop index if exists public.chamadas_data_idx;
create index if not exists chamadas_importacao on public.chamadas (importacao_id);
create index if not exists produtividade_dia_agente on public.produtividade_dia (agente_id);
