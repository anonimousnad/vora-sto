-- Feed de avisos: curtir e confirmar leitura.
-- Quem publica pode pedir confirmação de leitura e vê quem confirmou, quem curtiu e quem falta (e pode lembrar quem falta).
alter table public.feed_avisos add column if not exists pede_confirmacao boolean not null default false;

create table if not exists public.feed_reacoes (
  aviso_id uuid not null references public.feed_avisos(id) on delete cascade,
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  confirmou_em timestamptz,
  curtiu boolean not null default false,
  primary key (aviso_id, perfil_id)
);
alter table public.feed_reacoes enable row level security;
revoke all on public.feed_reacoes from anon, authenticated;
grant select on public.feed_reacoes to authenticated;
drop policy if exists fr_ver on public.feed_reacoes;
create policy fr_ver on public.feed_reacoes for select to authenticated using (perfil_id = auth.uid());

-- quem deve ver um aviso: todos os ativos (menos candidatos e quem publicou)
create or replace function public.feed_publico(p_aviso uuid) returns table (perfil_id uuid)
language sql stable security definer set search_path = public as $$
  select p.id from perfis p join feed_avisos a on a.id = p_aviso
   where p.ativo and p.perfil <> 'candidato' and p.id <> a.criado_por $$;

create or replace function public.feed_reagir(p_aviso uuid, p_confirmar boolean default null, p_curtir boolean default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.meu_perfil(), 'candidato') = 'candidato' then raise exception 'Sem permissão.'; end if;
  if not exists (select 1 from feed_avisos where id = p_aviso) then raise exception 'Aviso não encontrado.'; end if;
  insert into feed_reacoes (aviso_id, perfil_id) values (p_aviso, auth.uid()) on conflict do nothing;
  update feed_reacoes set
    confirmou_em = case when p_confirmar then coalesce(confirmou_em, now()) when p_confirmar = false then confirmou_em else confirmou_em end,
    curtiu = coalesce(p_curtir, curtiu)
   where aviso_id = p_aviso and perfil_id = auth.uid();
end $$;

-- números de cada aviso (curtidas para todos; confirmações só para quem publica)
create or replace function public.feed_numeros() returns table (aviso_id uuid, curtidas int, confirmados int, publico int)
language sql stable security definer set search_path = public as $$
  select a.id,
         (select count(*) from feed_reacoes r where r.aviso_id = a.id and r.curtiu)::int,
         case when public.feed_publica() then (select count(*) from feed_reacoes r join perfis p on p.id = r.perfil_id where r.aviso_id = a.id and r.confirmou_em is not null and p.ativo and p.id <> a.criado_por)::int end,
         case when public.feed_publica() then (select count(*) from feed_publico(a.id))::int end
    from feed_avisos a
   where coalesce(public.meu_perfil(), 'candidato') <> 'candidato' $$;

-- quem publica: lista de todos com a situação de cada um
create or replace function public.feed_quem(p_aviso uuid) returns table (nome text, funcao text, confirmou_em timestamptz, curtiu boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.feed_publica() then raise exception 'Sem permissão.'; end if;
  return query
    select coalesce(nullif(trim(p.avatar), ''), p.nome)::text,
           (case p.perfil when 'admin' then 'STO' when 'suporte' then 'Suporte' when 'lider' then 'Head' when 'diretoria' then 'Diretoria'
             when 'agente' then 'Agente' when 'closer' then 'Closer' when 'ti' then 'T.I.' when 'financeiro' then 'Financeiro' else p.perfil end)::text,
           r.confirmou_em, coalesce(r.curtiu, false)
      from feed_publico(p_aviso) x join perfis p on p.id = x.perfil_id
      left join feed_reacoes r on r.aviso_id = p_aviso and r.perfil_id = p.id
     order by r.confirmou_em is null desc, 1;
end $$;

-- quem publica: lembra quem ainda não confirmou
create or replace function public.feed_lembrar(p_aviso uuid) returns int
language plpgsql security definer set search_path = public as $$
declare a feed_avisos; n int;
begin
  if not public.feed_publica() then raise exception 'Sem permissão.'; end if;
  select * into a from feed_avisos where id = p_aviso;
  if not found then raise exception 'Aviso não encontrado.'; end if;
  insert into notificacoes (perfil_id, titulo, texto, rota)
    select x.perfil_id, 'Confirme a leitura: ' || left(a.titulo, 80), 'Abra o feed de avisos e confirme que leu.', 'feed'
      from feed_publico(p_aviso) x
     where not exists (select 1 from feed_reacoes r where r.aviso_id = p_aviso and r.perfil_id = x.perfil_id and r.confirmou_em is not null);
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.feed_publico(uuid), public.feed_reagir(uuid, boolean, boolean), public.feed_numeros(), public.feed_quem(uuid), public.feed_lembrar(uuid) from public, anon;
grant execute on function public.feed_reagir(uuid, boolean, boolean), public.feed_numeros(), public.feed_quem(uuid), public.feed_lembrar(uuid) to authenticated;

-- aviso que pede confirmação: a notificação já diz isso
create or replace function public.feed_notificar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notificacoes (perfil_id, titulo, texto, rota)
    select p.id, case when new.importante then 'Aviso importante: ' else 'Novo aviso: ' end || left(new.titulo, 80),
           coalesce(new.autor_nome, '') || ' publicou no feed de avisos.' || case when new.pede_confirmacao then ' Confirme a leitura.' else '' end, 'feed'
      from perfis p where p.ativo and p.perfil <> 'candidato' and p.id <> new.criado_por;
  return null;
end $$;
