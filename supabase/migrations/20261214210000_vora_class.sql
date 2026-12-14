-- Vora Class: cursos com módulos e aulas (vídeo, PDF, apresentação, texto), progresso por pessoa,
-- quiz com perguntas sorteadas a cada tentativa, cursos obrigatórios com prazo e acompanhamento.
-- Quem cria: STO (admin), suporte, heads e diretoria. Quem faz: todos os perfis, menos candidato.

create or replace function public.class_cria() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('admin', 'suporte', 'lider', 'diretoria'), false) $$;
grant execute on function public.class_cria() to authenticated;

alter table public.treino_cursos add column if not exists descricao text;
alter table public.treino_cursos add column if not exists cor text;
alter table public.treino_cursos add column if not exists publicado boolean not null default false;
alter table public.treino_cursos add column if not exists obrig_perfis text[] not null default '{}';
alter table public.treino_cursos add column if not exists obrig_equipes text[] not null default '{}';
alter table public.treino_cursos add column if not exists obrig_pessoas uuid[] not null default '{}';
alter table public.treino_cursos add column if not exists prazo date;
alter table public.treino_cursos add column if not exists quiz_n int not null default 5 check (quiz_n between 1 and 30);
alter table public.treino_cursos add column if not exists criado_por uuid default auth.uid();

-- equipe da pessoa (agente, head ou closer), para os cursos obrigatórios por equipe
create or replace function public.equipe_da_pessoa(p_id uuid) returns text language sql stable security definer set search_path = public as $$
  select coalesce(a.equipe_id, l.equipe_id, a.escopo_equipe_id)
    from perfis p left join agentes a on a.id = p.agente_id left join liderancas l on l.id = p.lideranca_id where p.id = p_id $$;
grant execute on function public.equipe_da_pessoa(uuid) to authenticated;

create or replace function public.class_obrigatorio(c public.treino_cursos, p_id uuid) returns boolean language sql stable security definer set search_path = public as $$
  select not c.inicial and c.publicado and (
    p_id = any(c.obrig_pessoas)
    or (select perfil from perfis where id = p_id) = any(c.obrig_perfis)
    or public.equipe_da_pessoa(p_id) = any(c.obrig_equipes)) $$;
grant execute on function public.class_obrigatorio(public.treino_cursos, uuid) to authenticated;

-- quem vê o quê
drop policy if exists tc_ver on public.treino_cursos;
create policy tc_ver on public.treino_cursos for select to authenticated using (
  public.ve_treino()
  or (inicial and public.meu_candidato() is not null)
  or (not inicial and publicado and coalesce(public.meu_perfil() <> 'candidato', false)));
drop policy if exists tc_ger on public.treino_cursos;
create policy tc_ger on public.treino_cursos for all to authenticated
  using (case when inicial then public.rs_gerencia() else public.class_cria() end)
  with check (case when inicial then public.rs_gerencia() else public.class_cria() end);

drop policy if exists tm_ver on public.treino_materiais;
create policy tm_ver on public.treino_materiais for select to authenticated using (
  public.ve_treino()
  or exists (select 1 from treino_cursos c where c.id = curso_id and (
       (c.inicial and public.meu_candidato() is not null)
    or (not c.inicial and c.publicado and coalesce(public.meu_perfil() <> 'candidato', false)))));
drop policy if exists tm_ger on public.treino_materiais;
create policy tm_ger on public.treino_materiais for all to authenticated
  using (exists (select 1 from treino_cursos c where c.id = curso_id and case when c.inicial then public.rs_gerencia() else public.class_cria() end))
  with check (exists (select 1 from treino_cursos c where c.id = curso_id and case when c.inicial then public.rs_gerencia() else public.class_cria() end));

update storage.buckets set file_size_limit = 52428800 where id = 'treinamento';
drop policy if exists treino_arq_ver on storage.objects;
create policy treino_arq_ver on storage.objects for select to authenticated
  using (bucket_id = 'treinamento' and public.meu_perfil() is not null);
drop policy if exists treino_arq_ger on storage.objects;
create policy treino_arq_ger on storage.objects for all to authenticated
  using (bucket_id = 'treinamento' and (public.rs_gerencia() or public.class_cria()))
  with check (bucket_id = 'treinamento' and (public.rs_gerencia() or public.class_cria()));

-- perguntas do quiz (banco por aula; só quem cria vê as respostas certas)
create table if not exists public.class_perguntas (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.treino_materiais(id) on delete cascade,
  enunciado text not null check (length(trim(enunciado)) between 3 and 500),
  opcoes jsonb not null,
  correta int not null,
  criado_em timestamptz not null default now()
);
alter table public.class_perguntas enable row level security;
drop policy if exists cp_ger on public.class_perguntas;
create policy cp_ger on public.class_perguntas for all to authenticated using (public.class_cria()) with check (public.class_cria());
grant select, insert, update, delete on public.class_perguntas to authenticated;

-- progresso por aula (0 a 100); conta como concluída ao chegar em 100
create table if not exists public.class_progresso (
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  material_id uuid not null references public.treino_materiais(id) on delete cascade,
  pct int not null default 0 check (pct between 0 and 100),
  concluido_em timestamptz,
  atualizado_em timestamptz not null default now(),
  primary key (perfil_id, material_id)
);
alter table public.class_progresso enable row level security;
drop policy if exists cpr_ver on public.class_progresso;
create policy cpr_ver on public.class_progresso for select to authenticated using (perfil_id = auth.uid() or public.class_cria());
grant select on public.class_progresso to authenticated;

create or replace function public.class_marcar(p_material uuid, p_pct int) returns int
language plpgsql security definer set search_path = public as $$
declare v int := greatest(0, least(100, coalesce(p_pct, 0)));
begin
  if auth.uid() is null or public.meu_perfil() is null then raise exception 'Sem acesso.'; end if;
  if not exists (select 1 from treino_materiais m join treino_cursos c on c.id = m.curso_id
                  where m.id = p_material and not c.inicial and (c.publicado or public.class_cria())) then
    raise exception 'Aula não encontrada.'; end if;
  insert into class_progresso (perfil_id, material_id, pct, concluido_em)
  values (auth.uid(), p_material, v, case when v >= 100 then now() end)
  on conflict (perfil_id, material_id) do update
    set pct = greatest(class_progresso.pct, excluded.pct),
        concluido_em = coalesce(class_progresso.concluido_em, excluded.concluido_em),
        atualizado_em = now()
  returning pct into v;
  return v;
end $$;
grant execute on function public.class_marcar(uuid, int) to authenticated;

-- tentativas do quiz: o sistema sorteia as perguntas e corrige no servidor
create table if not exists public.class_tentativas (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  material_id uuid not null references public.treino_materiais(id) on delete cascade,
  perguntas uuid[] not null,
  acertos int,
  total int not null,
  criado_em timestamptz not null default now(),
  respondido_em timestamptz
);
alter table public.class_tentativas enable row level security;
drop policy if exists ct_ver on public.class_tentativas;
create policy ct_ver on public.class_tentativas for select to authenticated using (perfil_id = auth.uid() or public.class_cria());
grant select on public.class_tentativas to authenticated;

create or replace function public.class_quiz_qtd() returns table (material_id uuid, qtd int)
language sql stable security definer set search_path = public as $$
  select p.material_id, count(*)::int from class_perguntas p
    join treino_materiais m on m.id = p.material_id join treino_cursos c on c.id = m.curso_id
   where not c.inicial and (c.publicado or public.class_cria()) group by p.material_id $$;
grant execute on function public.class_quiz_qtd() to authenticated;

create or replace function public.class_quiz_iniciar(p_material uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int; ids uuid[]; t uuid; anteriores uuid[];
begin
  if public.meu_perfil() is null then raise exception 'Sem acesso.'; end if;
  select c.quiz_n into n from treino_materiais m join treino_cursos c on c.id = m.curso_id
   where m.id = p_material and not c.inicial and (c.publicado or public.class_cria());
  if n is null then raise exception 'Aula não encontrada.'; end if;
  -- prefere perguntas que a pessoa ainda não viu na última tentativa
  select perguntas into anteriores from class_tentativas where perfil_id = auth.uid() and material_id = p_material order by criado_em desc limit 1;
  select array_agg(id) into ids from (
    select id from class_perguntas where material_id = p_material
     order by (id = any(coalesce(anteriores, '{}'))), random() limit n) x;
  if ids is null then raise exception 'Esta aula ainda não tem perguntas.'; end if;
  insert into class_tentativas (perfil_id, material_id, perguntas, total) values (auth.uid(), p_material, ids, array_length(ids, 1)) returning id into t;
  return jsonb_build_object('tentativa', t, 'perguntas',
    (select jsonb_agg(jsonb_build_object('id', p.id, 'enunciado', p.enunciado, 'opcoes', p.opcoes) order by array_position(ids, p.id))
       from class_perguntas p where p.id = any(ids)));
end $$;
grant execute on function public.class_quiz_iniciar(uuid) to authenticated;

create or replace function public.class_quiz_responder(p_tentativa uuid, p_respostas jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tt class_tentativas; ac int := 0; corr jsonb := '[]'::jsonb; p record; r int;
begin
  select * into tt from class_tentativas where id = p_tentativa and perfil_id = auth.uid();
  if tt.id is null then raise exception 'Tentativa não encontrada.'; end if;
  if tt.respondido_em is not null then raise exception 'Esta tentativa já foi respondida. Comece outra.'; end if;
  for p in select * from class_perguntas where id = any(tt.perguntas) order by array_position(tt.perguntas, id) loop
    r := nullif(p_respostas ->> p.id::text, '')::int;
    if r = p.correta then ac := ac + 1; end if;
    corr := corr || jsonb_build_object('id', p.id, 'resposta', r, 'correta', p.correta);
  end loop;
  update class_tentativas set acertos = ac, respondido_em = now() where id = tt.id;
  return jsonb_build_object('acertos', ac, 'total', tt.total, 'aprovado', ac * 100 >= tt.total * 70, 'correcao', corr);
end $$;
grant execute on function public.class_quiz_responder(uuid, jsonb) to authenticated;

-- pontos: +10 por aula concluída, +5 por acerto (melhor tentativa de cada quiz)
create or replace function public.class_pontos(p_id uuid) returns int language sql stable security definer set search_path = public as $$
  select (select count(*) * 10 from class_progresso where perfil_id = p_id and concluido_em is not null)::int
       + coalesce((select sum(m) * 5 from (select max(acertos) m from class_tentativas where perfil_id = p_id and acertos is not null group by material_id) x), 0)::int $$;
grant execute on function public.class_pontos(uuid) to authenticated;

create or replace function public.class_meus() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'pontos', public.class_pontos(auth.uid()),
    'obrigatorios', coalesce((select jsonb_agg(jsonb_build_object('curso_id', c.id, 'prazo', c.prazo)) from treino_cursos c where public.class_obrigatorio(c, auth.uid())), '[]'::jsonb)) $$;
grant execute on function public.class_meus() to authenticated;

-- pessoas para atribuir curso (nome do sistema)
create or replace function public.class_pessoas() returns table (id uuid, nome text, perfil text, equipe text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(trim(p.avatar), ''), a.nome, l.nome, p.nome), p.perfil, public.equipe_da_pessoa(p.id)
    from perfis p left join agentes a on a.id = p.agente_id left join liderancas l on l.id = p.lideranca_id
   where p.ativo and p.perfil <> 'candidato' and public.class_cria() order by 2 $$;
grant execute on function public.class_pessoas() to authenticated;

-- acompanhamento de um curso: quem tem obrigação ou já começou
create or replace function public.class_acompanhamento(p_curso uuid) returns table (
  perfil_id uuid, nome text, perfil text, equipe text, obrigatorio boolean,
  aulas int, concluidas int, pct int, quizzes int, aprovados int, ultimo timestamptz, detalhe jsonb)
language sql stable security definer set search_path = public as $$
  with c as (select * from treino_cursos where id = p_curso and public.class_cria()),
  au as (select m.id from treino_materiais m join c on c.id = m.curso_id),
  qz as (select distinct material_id id from class_perguntas where material_id in (select id from au)),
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
