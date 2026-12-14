-- Treinamento: pastas por treinamento (o inicial, com Dia 1 e Dia 2, e outros), cada uma com suas seções.
-- O candidato vê só o Treinamento inicial. Ata e materiais: suporte, heads, STO e diretoria (e o financeiro na ata, para pagar).
create table if not exists public.treino_cursos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  secoes jsonb not null default '["Dia 1", "Dia 2"]'::jsonb,
  inicial boolean not null default false,
  ordem int not null default 0,
  criado_em timestamptz not null default now()
);
create unique index if not exists treino_cursos_um_inicial on public.treino_cursos (inicial) where inicial;
insert into public.treino_cursos (nome, secoes, inicial, ordem)
select 'Treinamento inicial', '["Dia 1", "Dia 2"]'::jsonb, true, 0
 where not exists (select 1 from public.treino_cursos where inicial);

alter table public.treino_materiais add column if not exists curso_id uuid references public.treino_cursos(id) on delete cascade;
alter table public.treino_materiais add column if not exists secao int not null default 0;
alter table public.treino_materiais alter column dia drop not null;
alter table public.treino_materiais drop constraint if exists treino_materiais_dia_check;
update public.treino_materiais set curso_id = (select id from public.treino_cursos where inicial), secao = greatest(coalesce(dia, 1) - 1, 0) where curso_id is null;

create or replace function public.ve_treino() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('admin', 'suporte', 'lider', 'diretoria'), false) $$;
grant execute on function public.ve_treino() to authenticated;

alter table public.treino_cursos enable row level security;
drop policy if exists tc_ver on public.treino_cursos;
create policy tc_ver on public.treino_cursos for select to authenticated using (public.ve_treino() or (inicial and public.meu_candidato() is not null));
drop policy if exists tc_ger on public.treino_cursos;
create policy tc_ger on public.treino_cursos for all to authenticated using (public.rs_gerencia()) with check (public.rs_gerencia());
grant select, insert, update, delete on public.treino_cursos to authenticated;

drop policy if exists tm_ver on public.treino_materiais;
create policy tm_ver on public.treino_materiais for select to authenticated
  using (public.ve_treino() or (public.meu_candidato() is not null and curso_id = (select id from public.treino_cursos where inicial)));

-- ata: suporte, STO, diretoria, todos os heads e o financeiro (para pagar)
create or replace function public.ve_ata(p_turma uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.ve_treino() or coalesce(public.meu_perfil() = 'financeiro', false) $$;
grant execute on function public.ve_ata(uuid) to authenticated;

-- nome da turma na ata, para quem vê a ata (heads veem turmas de que não são responsáveis)
create or replace function public.turmas_da_ata() returns table (id uuid, nome text, ajuda_dia numeric)
language sql stable security definer set search_path = public as $$
  select t.id, t.nome, t.ajuda_dia from turmas t where public.ve_treino() or public.meu_perfil() = 'financeiro' order by t.criado_em desc $$;
grant execute on function public.turmas_da_ata() to authenticated;
