-- Anotações do closer sobre o desenvolvimento de cada agente (habilidades).
-- Quem vê: o closer (agentes do escopo dele) e o head da equipe do agente. Quem escreve: o closer.
create table if not exists public.habilidade_anotacoes (
  id uuid primary key default gen_random_uuid(),
  agente_id uuid not null references public.agentes(id) on delete cascade,
  autor_id uuid not null default auth.uid() references public.perfis(id),
  texto text not null check (length(trim(texto)) between 1 and 4000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz
);
create index if not exists hab_anot_agente on public.habilidade_anotacoes (agente_id, criado_em desc);
alter table public.habilidade_anotacoes enable row level security;

create policy hab_anot_ver on public.habilidade_anotacoes for select to authenticated
  using ((select public.meu_perfil()) in ('closer', 'lider')
         and ((select public.vejo_todos()) or agente_id = any ((select public.agentes_que_vejo())::uuid[])));
create policy hab_anot_closer_cria on public.habilidade_anotacoes for insert to authenticated
  with check ((select public.meu_perfil()) = 'closer' and autor_id = (select auth.uid())
              and ((select public.vejo_todos()) or agente_id = any ((select public.agentes_que_vejo())::uuid[])));
create policy hab_anot_autor_edita on public.habilidade_anotacoes for update to authenticated
  using (autor_id = (select auth.uid())) with check (autor_id = (select auth.uid()));
create policy hab_anot_autor_apaga on public.habilidade_anotacoes for delete to authenticated
  using (autor_id = (select auth.uid()));

-- avisa o head da equipe do agente quando chega uma anotação nova
create or replace function public.hab_anot_avisar() returns trigger
language plpgsql security definer set search_path = public as $$
declare ag record; autor text;
begin
  select a.nome, a.equipe_id into ag from agentes a where a.id = new.agente_id;
  select coalesce(nullif(trim(p.avatar), ''), a.nome, p.nome) into autor from perfis p left join agentes a on a.id = p.agente_id where p.id = new.autor_id;
  insert into notificacoes (perfil_id, titulo, texto, rota)
  select p.id, 'Anotação do closer sobre ' || ag.nome, coalesce(autor, 'Closer') || ': ' || left(new.texto, 140) || case when length(new.texto) > 140 then '…' else '' end, 'agente'
    from perfis p join liderancas l on l.id = p.lideranca_id
   where p.ativo and p.perfil = 'lider' and l.equipe_id = ag.equipe_id;
  return new;
end $$;
revoke all on function public.hab_anot_avisar() from public, anon, authenticated;
drop trigger if exists hab_anot_avisar on public.habilidade_anotacoes;
create trigger hab_anot_avisar after insert on public.habilidade_anotacoes for each row execute function public.hab_anot_avisar();

grant select, insert, update, delete on public.habilidade_anotacoes to authenticated;

-- nome de quem escreveu, gravado na hora (o head nem sempre pode ler o perfil do closer)
alter table public.habilidade_anotacoes add column if not exists autor_nome text;
create or replace function public.hab_anot_autor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.autor_id := auth.uid();
  select coalesce(nullif(trim(p.avatar), ''), a.nome, p.nome) into new.autor_nome from perfis p left join agentes a on a.id = p.agente_id where p.id = new.autor_id;
  return new;
end $$;
revoke all on function public.hab_anot_autor() from public, anon, authenticated;
drop trigger if exists hab_anot_autor on public.habilidade_anotacoes;
create trigger hab_anot_autor before insert on public.habilidade_anotacoes for each row execute function public.hab_anot_autor();
