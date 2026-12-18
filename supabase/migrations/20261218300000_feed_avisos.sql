-- Feed de avisos: todos os usuários leem; STO, suporte, heads e diretoria publicam.
-- Quem publicou edita e apaga o próprio aviso; STO, suporte e diretoria moderam todos.
-- Cada aviso novo vira notificação para todos (menos para quem publicou).

create table if not exists public.feed_avisos (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (length(trim(titulo)) between 1 and 120),
  texto text not null check (length(texto) <= 4000),
  importante boolean not null default false,
  fixado boolean not null default false,
  ate date,
  criado_por uuid not null default auth.uid() references public.perfis(id) on delete cascade,
  autor_nome text,
  autor_rotulo text,
  criado_em timestamptz not null default now(),
  editado_em timestamptz
);
create index if not exists feed_avisos_criado on public.feed_avisos (criado_em desc);

create or replace function public.feed_publica() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('admin', 'suporte', 'lider', 'diretoria'), false) $$;

alter table public.feed_avisos enable row level security;
revoke all on public.feed_avisos from anon;
grant select, insert, update, delete on public.feed_avisos to authenticated;
drop policy if exists fa_ver on public.feed_avisos;
create policy fa_ver on public.feed_avisos for select to authenticated
  using (coalesce(public.meu_perfil() <> 'candidato', false)
         and (ate is null or ate >= (now() at time zone 'America/Sao_Paulo')::date or public.feed_publica()));
drop policy if exists fa_criar on public.feed_avisos;
create policy fa_criar on public.feed_avisos for insert to authenticated
  with check (public.feed_publica() and criado_por = auth.uid());
drop policy if exists fa_editar on public.feed_avisos;
create policy fa_editar on public.feed_avisos for update to authenticated
  using (public.feed_publica() and (criado_por = auth.uid() or public.meu_perfil() in ('admin', 'suporte', 'diretoria')))
  with check (public.feed_publica());
drop policy if exists fa_apagar on public.feed_avisos;
create policy fa_apagar on public.feed_avisos for delete to authenticated
  using (public.feed_publica() and (criado_por = auth.uid() or public.meu_perfil() in ('admin', 'suporte', 'diretoria')));

-- autor gravado pelo servidor (agentes não leem os perfis dos outros); não muda na edição
create or replace function public.feed_autor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.criado_por := auth.uid();
    select coalesce(nullif(trim(avatar), ''), nome),
           case perfil when 'admin' then 'STO' when 'suporte' then 'Suporte' when 'lider' then 'Head' when 'diretoria' then 'Diretoria' else perfil end
      into new.autor_nome, new.autor_rotulo from perfis where id = auth.uid();
    new.criado_em := now(); new.editado_em := null;
  else
    new.criado_por := old.criado_por; new.autor_nome := old.autor_nome; new.autor_rotulo := old.autor_rotulo; new.criado_em := old.criado_em;
    if new.titulo is distinct from old.titulo or new.texto is distinct from old.texto then new.editado_em := now(); end if;
  end if;
  return new;
end $$;
drop trigger if exists feed_autor on public.feed_avisos;
create trigger feed_autor before insert or update on public.feed_avisos for each row execute function public.feed_autor();

create or replace function public.feed_notificar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notificacoes (perfil_id, titulo, texto, rota)
    select p.id, case when new.importante then 'Aviso importante: ' else 'Novo aviso: ' end || left(new.titulo, 80),
           coalesce(new.autor_nome, '') || ' publicou no feed de avisos.', 'feed'
      from perfis p where p.ativo and p.perfil <> 'candidato' and p.id <> new.criado_por;
  return null;
end $$;
drop trigger if exists feed_notificar on public.feed_avisos;
create trigger feed_notificar after insert on public.feed_avisos for each row execute function public.feed_notificar();

revoke all on function public.feed_publica() from public, anon;
grant execute on function public.feed_publica() to authenticated;
