-- Vora Class para os agentes: o curso publicado só aparece para o agente quando o head da equipe libera
-- (o STO e a diretoria também podem liberar para qualquer equipe). Os outros perfis seguem vendo os cursos publicados.
create table if not exists public.class_liberacoes (
  curso_id uuid not null references public.treino_cursos(id) on delete cascade,
  equipe_id text not null references public.equipes(id) on delete cascade,
  liberado_por uuid default auth.uid() references public.perfis(id) on delete set null,
  liberado_em timestamptz not null default now(),
  primary key (curso_id, equipe_id)
);
alter table public.class_liberacoes enable row level security;
drop policy if exists cl_ver on public.class_liberacoes;
create policy cl_ver on public.class_liberacoes for select to authenticated using (public.meu_perfil() is not null);
drop policy if exists cl_ger on public.class_liberacoes;
create policy cl_ger on public.class_liberacoes for all to authenticated
  using (public.meu_perfil() in ('admin', 'diretoria') or (public.meu_perfil() = 'lider' and equipe_id = public.minha_equipe()))
  with check (public.meu_perfil() in ('admin', 'diretoria') or (public.meu_perfil() = 'lider' and equipe_id = public.minha_equipe()));
grant select, insert, delete on public.class_liberacoes to authenticated;

-- quem vê um curso da Vora Class
create or replace function public.class_ve(p_curso uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select
      not c.inicial and (
        public.class_cria()
        or (c.publicado and public.meu_perfil() not in ('candidato', 'agente'))
        or (c.publicado and public.meu_perfil() = 'agente'
            and exists (select 1 from class_liberacoes l where l.curso_id = c.id and l.equipe_id = public.equipe_da_pessoa(auth.uid()))))
    from treino_cursos c where c.id = p_curso), false) $$;
grant execute on function public.class_ve(uuid) to authenticated;

drop policy if exists tc_ver on public.treino_cursos;
create policy tc_ver on public.treino_cursos for select to authenticated using (
  public.ve_treino() or (inicial and public.meu_candidato() is not null) or (not inicial and public.class_ve(id)));
drop policy if exists tm_ver on public.treino_materiais;
create policy tm_ver on public.treino_materiais for select to authenticated using (
  public.ve_treino()
  or exists (select 1 from treino_cursos c where c.id = curso_id and c.inicial and public.meu_candidato() is not null)
  or public.class_ve(curso_id));

-- progresso e quiz só em curso que a pessoa vê
create or replace function public.class_marcar(p_material uuid, p_pct int) returns int
language plpgsql security definer set search_path = public as $$
declare v int := greatest(0, least(100, coalesce(p_pct, 0)));
begin
  if auth.uid() is null or public.meu_perfil() is null then raise exception 'Sem acesso.'; end if;
  if not exists (select 1 from treino_materiais m where m.id = p_material and public.class_ve(m.curso_id)) then raise exception 'Aula não encontrada.'; end if;
  insert into class_progresso (perfil_id, material_id, pct, concluido_em)
  values (auth.uid(), p_material, v, case when v >= 100 then now() end)
  on conflict (perfil_id, material_id) do update
    set pct = greatest(class_progresso.pct, excluded.pct),
        concluido_em = coalesce(class_progresso.concluido_em, excluded.concluido_em),
        atualizado_em = now()
  returning pct into v;
  return v;
end $$;

create or replace function public.class_quiz_iniciar(p_material uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ids uuid[]; t uuid; tot int;
begin
  if public.meu_perfil() is null then raise exception 'Sem acesso.'; end if;
  if not exists (select 1 from treino_materiais m where m.id = p_material and public.class_ve(m.curso_id)) then raise exception 'Aula não encontrada.'; end if;
  select count(*) into tot from class_perguntas where material_id = p_material;
  if tot < 20 and not public.class_cria() then raise exception 'O quiz desta aula ainda não foi liberado.'; end if;
  select array_agg(id) into ids from (
    select p.id from class_perguntas p where p.material_id = p_material
     order by (select count(*) from class_tentativas t where t.perfil_id = auth.uid() and t.material_id = p_material and p.id = any(t.perguntas)), random()
     limit 10) x;
  if ids is null then raise exception 'Esta aula ainda não tem perguntas.'; end if;
  insert into class_tentativas (perfil_id, material_id, perguntas, total) values (auth.uid(), p_material, ids, array_length(ids, 1)) returning id into t;
  return jsonb_build_object('tentativa', t, 'perguntas',
    (select jsonb_agg(jsonb_build_object('id', p.id, 'enunciado', p.enunciado, 'opcoes', p.opcoes) order by array_position(ids, p.id))
       from class_perguntas p where p.id = any(ids)));
end $$;

create or replace function public.class_quiz_qtd() returns table (material_id uuid, qtd int)
language sql stable security definer set search_path = public as $$
  select p.material_id, count(*)::int from class_perguntas p join treino_materiais m on m.id = p.material_id
   where public.class_ve(m.curso_id) group by p.material_id
  having count(*) >= 20 or public.class_cria() $$;

-- obrigatórios: para o agente, só os que o head já liberou
create or replace function public.class_meus() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'pontos', public.class_pontos(auth.uid()),
    'obrigatorios', coalesce((select jsonb_agg(jsonb_build_object('curso_id', c.id, 'prazo', c.prazo)) from treino_cursos c
                               where public.class_obrigatorio(c, auth.uid()) and public.class_ve(c.id)), '[]'::jsonb)) $$;
