-- Chat (fase 3): ligações de voz e vídeo (por enquanto só entre STO e T.I.) e ajuste de quais conversas privadas ficam guardadas.

-- conversas privadas com diretoria ou head não ficam guardadas; as do STO passam a ficar
create or replace function public.chat_p1(p_perfil uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where id = p_perfil and perfil in ('lider', 'diretoria'))
$$;

-- quem pode usar as ligações (em teste)
create or replace function public.chat_lig_pode(p_perfil uuid default auth.uid()) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where id = p_perfil and ativo and perfil in ('admin', 'ti'))
$$;
grant execute on function public.chat_lig_pode(uuid) to authenticated;

create table if not exists public.chat_chamadas (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references public.chat_conversas(id) on delete cascade,
  de uuid not null references public.perfis(id) on delete cascade,
  video boolean not null default false,
  virou_video boolean not null default false,
  tela boolean not null default false,
  status text not null default 'tocando' check (status in ('tocando', 'ativa', 'encerrada')),
  criada_em timestamptz not null default now(),
  iniciada_em timestamptz,
  encerrada_em timestamptz
);
create table if not exists public.chat_chamada_part (
  chamada_id uuid not null references public.chat_chamadas(id) on delete cascade,
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  estado text not null check (estado in ('tocando', 'dentro', 'recusou', 'saiu')),
  em timestamptz not null default now(),
  primary key (chamada_id, perfil_id)
);
alter table public.chat_chamadas enable row level security;
alter table public.chat_chamada_part enable row level security;
revoke all on public.chat_chamadas, public.chat_chamada_part from anon, authenticated;
grant select on public.chat_chamadas, public.chat_chamada_part to authenticated;
drop policy if exists cc_ler on public.chat_chamadas;
create policy cc_ler on public.chat_chamadas for select to authenticated using (public.chat_participa(conversa_id));
drop policy if exists ccp_ler on public.chat_chamada_part;
create policy ccp_ler on public.chat_chamada_part for select to authenticated
  using (exists (select 1 from public.chat_chamadas c where c.id = chamada_id and public.chat_participa(c.conversa_id)));

-- está (ou está sendo chamado) nesta ligação
create or replace function public.chat_lig_na(p_topico text) returns boolean language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  begin v := split_part(p_topico, ':', 2)::uuid; exception when others then return false; end;
  return exists (select 1 from public.chat_chamada_part p join public.chat_chamadas c on c.id = p.chamada_id
                  where p.chamada_id = v and p.perfil_id = auth.uid() and p.estado in ('tocando', 'dentro') and c.status <> 'encerrada');
end $$;
grant execute on function public.chat_lig_na(text) to authenticated;

-- sinais da ligação (canal privado lig:<id>): só quem está nela
drop policy if exists chat_lig_ler on realtime.messages;
create policy chat_lig_ler on realtime.messages for select to authenticated
  using (realtime.topic() like 'lig:%' and public.chat_lig_na(realtime.topic()));
drop policy if exists chat_lig_enviar on realtime.messages;
create policy chat_lig_enviar on realtime.messages for insert to authenticated
  with check (realtime.topic() like 'lig:%' and public.chat_lig_na(realtime.topic()));

-- encerra a ligação e deixa o registro na conversa
create or replace function public._chat_lig_fechar(p_cham uuid) returns void language plpgsql security definer set search_path = public, extensions as $$
declare c public.chat_chamadas; n int; dur int; txt text;
begin
  select * into c from public.chat_chamadas where id = p_cham for update;
  if c.id is null or c.status = 'encerrada' then return; end if;
  update public.chat_chamadas set status = 'encerrada', encerrada_em = now() where id = p_cham;
  update public.chat_chamada_part set estado = 'saiu', em = now() where chamada_id = p_cham and estado in ('tocando', 'dentro');
  select count(*) into n from public.chat_part where conversa_id = c.conversa_id;
  dur := case when c.iniciada_em is null then 0 else extract(epoch from now() - c.iniciada_em)::int end;
  txt := case when c.virou_video then 'Ligação de voz que virou vídeo' when c.video then 'Chamada de vídeo' else 'Ligação de voz' end
      || case when n > 2 then ' em grupo' else '' end || case when c.tela then ' com apresentação de tela' else '' end
      || ' · ' || case when c.iniciada_em is null then 'não atendida' else (dur / 60) || ':' || lpad((dur % 60)::text, 2, '0') end;
  insert into public.chat_msgs (conversa_id, de, tipo, texto) values (c.conversa_id, c.de, 'cham', pgp_sym_encrypt(txt, public.chat_k()));
  update public.chat_conversas set ultima_em = now() where id = c.conversa_id;
end $$;
revoke all on function public._chat_lig_fechar(uuid) from public, anon, authenticated;

-- ligar: todos da conversa precisam poder usar as ligações
create or replace function public.chat_ligar(p_conv uuid, p_video boolean) returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; x record;
begin
  if not public.chat_lig_pode() then raise exception 'Ligações indisponíveis.'; end if;
  if not public.chat_participa(p_conv) then raise exception 'Você não participa desta conversa.'; end if;
  if exists (select 1 from public.chat_part where conversa_id = p_conv and not public.chat_lig_pode(perfil_id)) then raise exception 'Ligações indisponíveis nesta conversa.'; end if;
  -- fecha o que ficou pendurado
  for x in select c.id from public.chat_chamadas c join public.chat_chamada_part p on p.chamada_id = c.id
            where p.perfil_id = auth.uid() and c.status <> 'encerrada' loop perform public._chat_lig_fechar(x.id); end loop;
  insert into public.chat_chamadas (conversa_id, de, video) values (p_conv, auth.uid(), coalesce(p_video, false)) returning id into v;
  insert into public.chat_chamada_part (chamada_id, perfil_id, estado)
    select v, perfil_id, case when perfil_id = auth.uid() then 'dentro' else 'tocando' end from public.chat_part where conversa_id = p_conv;
  return v;
end $$;

-- atender (dentro), recusar ou sair
create or replace function public.chat_lig_estado(p_cham uuid, p_estado text) returns void language plpgsql security definer set search_path = public as $$
declare c public.chat_chamadas;
begin
  if p_estado not in ('dentro', 'recusou', 'saiu') then raise exception 'Estado inválido.'; end if;
  select * into c from public.chat_chamadas where id = p_cham;
  if c.id is null or not exists (select 1 from public.chat_chamada_part where chamada_id = p_cham and perfil_id = auth.uid()) then raise exception 'Ligação não encontrada.'; end if;
  if c.status = 'encerrada' then if p_estado = 'dentro' then raise exception 'A ligação já terminou.'; end if; return; end if;
  update public.chat_chamada_part set estado = p_estado, em = now() where chamada_id = p_cham and perfil_id = auth.uid();
  if p_estado = 'dentro' and c.status = 'tocando' then update public.chat_chamadas set status = 'ativa', iniciada_em = now() where id = p_cham; end if;
  -- termina quando sobra no máximo uma pessoa e ninguém mais está sendo chamado
  if p_estado <> 'dentro' and (select count(*) from public.chat_chamada_part where chamada_id = p_cham and estado = 'dentro') <= 1
     and (c.status = 'ativa' or not exists (select 1 from public.chat_chamada_part where chamada_id = p_cham and estado = 'tocando')) then
    perform public._chat_lig_fechar(p_cham);
  end if;
end $$;

-- marcações para o registro (virou vídeo, apresentou a tela)
create or replace function public.chat_lig_marca(p_cham uuid, p_marca text) returns void language sql security definer set search_path = public as $$
  update public.chat_chamadas set virou_video = virou_video or (p_marca = 'video' and not video), tela = tela or p_marca = 'tela'
   where id = p_cham and exists (select 1 from public.chat_chamada_part where chamada_id = p_cham and perfil_id = auth.uid() and estado = 'dentro')
$$;

revoke all on function public.chat_ligar(uuid, boolean), public.chat_lig_estado(uuid, text), public.chat_lig_marca(uuid, text) from public, anon;
grant execute on function public.chat_ligar(uuid, boolean), public.chat_lig_estado(uuid, text), public.chat_lig_marca(uuid, text) to authenticated;

-- ligação esquecida: tocando há mais de 1 minuto ou ativa há mais de 8 horas
create or replace function public.chat_limpeza() returns void language plpgsql security definer set search_path = public as $$
declare m public.chat_msgs; x record;
begin
  for m in select * from public.chat_msgs where expira_em is not null and expira_em <= now() loop
    perform public._chat_descartar(m, 'temporária'); delete from public.chat_msgs where id = m.id;
  end loop;
  delete from public.chat_guarda where guardada_em < now() - interval '3 months';
  for x in select id from public.chat_chamadas where (status = 'tocando' and criada_em < now() - interval '1 minute')
                                                  or (status = 'ativa' and iniciada_em < now() - interval '8 hours') loop
    perform public._chat_lig_fechar(x.id);
  end loop;
  delete from public.chat_chamadas where status = 'encerrada' and encerrada_em < now() - interval '7 days';
end $$;
revoke all on function public.chat_limpeza() from public, anon, authenticated;

alter publication supabase_realtime add table public.chat_chamadas, public.chat_chamada_part;
