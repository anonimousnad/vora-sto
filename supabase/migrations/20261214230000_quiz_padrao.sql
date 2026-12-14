-- Quiz da Vora Class, padrão para todos: 10 perguntas por tentativa, sorteadas de um banco de 20 a 30 por aula.
-- O quiz só libera para as pessoas quando a aula tem pelo menos 20 perguntas.
alter table public.treino_cursos alter column quiz_n set default 10;
update public.treino_cursos set quiz_n = 10 where not inicial;

create or replace function public.class_quiz_qtd() returns table (material_id uuid, qtd int)
language sql stable security definer set search_path = public as $$
  select p.material_id, count(*)::int from class_perguntas p
    join treino_materiais m on m.id = p.material_id join treino_cursos c on c.id = m.curso_id
   where not c.inicial and (c.publicado or public.class_cria()) group by p.material_id
  having count(*) >= 20 or public.class_cria() $$;
grant execute on function public.class_quiz_qtd() to authenticated;

create or replace function public.class_quiz_iniciar(p_material uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ids uuid[]; t uuid; tot int;
begin
  if public.meu_perfil() is null then raise exception 'Sem acesso.'; end if;
  if not exists (select 1 from treino_materiais m join treino_cursos c on c.id = m.curso_id
                  where m.id = p_material and not c.inicial and (c.publicado or public.class_cria())) then
    raise exception 'Aula não encontrada.'; end if;
  select count(*) into tot from class_perguntas where material_id = p_material;
  if tot < 20 and not public.class_cria() then raise exception 'O quiz desta aula ainda não foi liberado.'; end if;
  select array_agg(id) into ids from (
    select p.id from class_perguntas p
     where p.material_id = p_material
     order by (select count(*) from class_tentativas t where t.perfil_id = auth.uid() and t.material_id = p_material and p.id = any(t.perguntas)), random()
     limit 10) x;
  if ids is null then raise exception 'Esta aula ainda não tem perguntas.'; end if;
  insert into class_tentativas (perfil_id, material_id, perguntas, total) values (auth.uid(), p_material, ids, array_length(ids, 1)) returning id into t;
  return jsonb_build_object('tentativa', t, 'perguntas',
    (select jsonb_agg(jsonb_build_object('id', p.id, 'enunciado', p.enunciado, 'opcoes', p.opcoes) order by array_position(ids, p.id))
       from class_perguntas p where p.id = any(ids)));
end $$;
grant execute on function public.class_quiz_iniciar(uuid) to authenticated;

-- acompanhamento: só conta como quiz a aula com o quiz liberado (20 perguntas ou mais)
create or replace function public.class_acompanhamento(p_curso uuid) returns table (
  perfil_id uuid, nome text, perfil text, equipe text, obrigatorio boolean,
  aulas int, concluidas int, pct int, quizzes int, aprovados int, ultimo timestamptz, detalhe jsonb)
language sql stable security definer set search_path = public as $$
  with c as (select * from treino_cursos where id = p_curso and public.class_cria()),
  au as (select m.id from treino_materiais m join c on c.id = m.curso_id),
  qz as (select material_id id from class_perguntas where material_id in (select id from au) group by material_id having count(*) >= 20),
  gente as (
    select p.id from perfis p, c where p.ativo and p.perfil <> 'candidato' and public.class_obrigatorio(c, p.id)
    union select perfil_id from class_progresso where material_id in (select id from au)
    union select perfil_id from class_tentativas where material_id in (select id from au))
  select p.id, coalesce(nullif(trim(p.avatar), ''), a.nome, l.nome, p.nome), p.perfil, public.equipe_da_pessoa(p.id),
         (select public.class_obrigatorio(c, p.id) from c),
         (select count(*) from au)::int,
         (select count(*) from class_progresso g where g.perfil_id = p.id and g.material_id in (select id from au) and g.concluido_em is not null)::int,
         coalesce((select round(sum(g.pct)::numeric / nullif((select count(*) from au), 0)) from class_progresso g where g.perfil_id = p.id and g.material_id in (select id from au)), 0)::int,
         (select count(*) from qz)::int,
         (select count(*) from qz where exists (select 1 from class_tentativas t where t.perfil_id = p.id and t.material_id = qz.id and t.acertos * 100 >= t.total * 70))::int,
         greatest((select max(atualizado_em) from class_progresso g where g.perfil_id = p.id and g.material_id in (select id from au)),
                  (select max(criado_em) from class_tentativas t where t.perfil_id = p.id and t.material_id in (select id from au))),
         (select coalesce(jsonb_object_agg(au.id, jsonb_build_object(
             'pct', (select g.pct from class_progresso g where g.perfil_id = p.id and g.material_id = au.id),
             'quiz', (select max(t.acertos) from class_tentativas t where t.perfil_id = p.id and t.material_id = au.id),
             'total', (select max(t.total) from class_tentativas t where t.perfil_id = p.id and t.material_id = au.id),
             'tentativas', (select count(*) from class_tentativas t where t.perfil_id = p.id and t.material_id = au.id and t.acertos is not null))), '{}'::jsonb) from au)
    from gente join perfis p on p.id = gente.id left join agentes a on a.id = p.agente_id left join liderancas l on l.id = p.lideranca_id
   order by 2 $$;
grant execute on function public.class_acompanhamento(uuid) to authenticated;
