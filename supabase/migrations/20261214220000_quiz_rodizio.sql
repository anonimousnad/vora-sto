-- Quiz da Vora Class: rodízio das perguntas. Cada tentativa pega primeiro as perguntas que a pessoa menos viu
-- (ex.: 30 perguntas, 10 por quiz: 1ª tentativa 10, 2ª outras 10, 3ª as 10 que faltavam; depois recomeça).
create or replace function public.class_quiz_iniciar(p_material uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int; ids uuid[]; t uuid;
begin
  if public.meu_perfil() is null then raise exception 'Sem acesso.'; end if;
  select c.quiz_n into n from treino_materiais m join treino_cursos c on c.id = m.curso_id
   where m.id = p_material and not c.inicial and (c.publicado or public.class_cria());
  if n is null then raise exception 'Aula não encontrada.'; end if;
  select array_agg(id) into ids from (
    select p.id from class_perguntas p
     where p.material_id = p_material
     order by (select count(*) from class_tentativas t where t.perfil_id = auth.uid() and t.material_id = p_material and p.id = any(t.perguntas)), random()
     limit n) x;
  if ids is null then raise exception 'Esta aula ainda não tem perguntas.'; end if;
  insert into class_tentativas (perfil_id, material_id, perguntas, total) values (auth.uid(), p_material, ids, array_length(ids, 1)) returning id into t;
  return jsonb_build_object('tentativa', t, 'perguntas',
    (select jsonb_agg(jsonb_build_object('id', p.id, 'enunciado', p.enunciado, 'opcoes', p.opcoes) order by array_position(ids, p.id))
       from class_perguntas p where p.id = any(ids)));
end $$;
grant execute on function public.class_quiz_iniciar(uuid) to authenticated;
