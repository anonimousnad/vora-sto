-- 1) Head, STO e suporte corrigem a própria pausa de 10 min (sem pedir correção).
create or replace function public.corrigir_minha_pausa(p_dia date, p_saida time, p_volta time)
returns void language plpgsql security definer set search_path = public as $$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if coalesce(public.meu_perfil(), '') not in ('lider', 'admin', 'suporte') then raise exception 'Sem permissão.'; end if;
  if p_dia is null or p_dia > hoje or p_dia < date_trunc('month', hoje - 7)::date then raise exception 'Escolha um dia deste mês (ou dos últimos 7 dias).'; end if;
  if (p_saida is null) <> (p_volta is null) then raise exception 'Informe a saída e a volta da pausa, ou deixe as duas em branco.'; end if;
  if p_saida is not null and p_volta <= p_saida then raise exception 'A volta precisa ser depois da saída.'; end if;
  delete from ponto_batidas where perfil_id = auth.uid() and dia = p_dia and tipo in ('pausa_saida', 'pausa_volta');
  if p_saida is not null then
    insert into ponto_batidas (perfil_id, dia, tipo, hora, origem, obs) values
      (auth.uid(), p_dia, 'pausa_saida', (p_dia + p_saida) at time zone 'America/Sao_Paulo', 'correcao', 'pausa corrigida pela própria pessoa'),
      (auth.uid(), p_dia, 'pausa_volta', (p_dia + p_volta) at time zone 'America/Sao_Paulo', 'correcao', 'pausa corrigida pela própria pessoa');
    delete from ponto_pausa_pulada where perfil_id = auth.uid() and dia = p_dia;
  end if;
end $$;
revoke execute on function public.corrigir_minha_pausa(date, time, time) from public, anon;
grant execute on function public.corrigir_minha_pausa(date, time, time) to authenticated;

-- 2) SAC: o agente reporta o problema do cliente; o suporte confirma, responde, dá prazo e diz se resolveu.
create table if not exists public.sac (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null default auth.uid() references public.perfis(id) on delete cascade,
  cliente_email text not null check (length(cliente_email) between 3 and 200),
  data_ativacao date,
  motivo text not null check (length(motivo) between 3 and 4000),
  status text not null default 'enviado' check (status in ('enviado', 'recebido', 'andamento', 'resolvido', 'nao_resolvido', 'revisao')),
  prazo date,
  reenvios int not null default 0,
  criado_em timestamptz not null default now(),
  recebido_em timestamptz,
  respondido_em timestamptz,
  resolvido_em timestamptz,
  atualizado_em timestamptz not null default now()
);
create table if not exists public.sac_eventos (
  id bigserial primary key,
  sac_id uuid not null references public.sac(id) on delete cascade,
  autor uuid not null default auth.uid() references public.perfis(id) on delete cascade,
  tipo text not null check (tipo in ('resposta', 'atualizacao', 'reenvio')),
  texto text check (length(texto) <= 4000),
  status text,
  prazo date,
  em timestamptz not null default now()
);
create index if not exists sac_eventos_sac on public.sac_eventos (sac_id, em);

create or replace function public.sac_gere() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('suporte', 'admin'), false) $$;
create or replace function public.sac_ve_todos() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('suporte', 'admin', 'lider', 'diretoria'), false) $$;

alter table public.sac enable row level security;
alter table public.sac_eventos enable row level security;
drop policy if exists sac_ver on public.sac;
create policy sac_ver on public.sac for select to authenticated using (perfil_id = auth.uid() or public.sac_ve_todos());
drop policy if exists sac_abrir on public.sac;
create policy sac_abrir on public.sac for insert to authenticated
  with check (perfil_id = auth.uid() and public.meu_perfil() in ('agente', 'closer') and status = 'enviado');
drop policy if exists sac_mudar on public.sac;
create policy sac_mudar on public.sac for update to authenticated
  using (public.sac_gere() or perfil_id = auth.uid()) with check (public.sac_gere() or perfil_id = auth.uid());
drop policy if exists sace_ver on public.sac_eventos;
create policy sace_ver on public.sac_eventos for select to authenticated
  using (exists (select 1 from public.sac s where s.id = sac_id and (s.perfil_id = auth.uid() or public.sac_ve_todos())));
drop policy if exists sace_criar on public.sac_eventos;
create policy sace_criar on public.sac_eventos for insert to authenticated
  with check (autor = auth.uid() and exists (select 1 from public.sac s where s.id = sac_id and (
    (public.sac_gere() and tipo = 'resposta') or (s.perfil_id = auth.uid() and tipo in ('atualizacao', 'reenvio')))));
grant select, insert, update on public.sac to authenticated;
grant select, insert on public.sac_eventos to authenticated;
grant usage on sequence public.sac_eventos_id_seq to authenticated;

-- quem abriu só pode reenviar para revisão (o resto é do suporte); datas de resposta e resolução são do servidor
create or replace function public.sac_guarda() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.sac_gere() then
    if new.cliente_email is distinct from old.cliente_email or new.data_ativacao is distinct from old.data_ativacao
       or new.motivo is distinct from old.motivo or new.prazo is distinct from old.prazo or new.perfil_id is distinct from old.perfil_id then
      raise exception 'Só o suporte altera o SAC.'; end if;
    if new.status is distinct from old.status then
      if new.status <> 'revisao' or old.status in ('enviado', 'revisao') then raise exception 'Você só pode reenviar o SAC para revisão.'; end if;
      new.reenvios := old.reenvios + 1;
    end if;
  end if;
  if new.status is distinct from old.status then
    if new.status <> 'enviado' and old.status in ('enviado', 'revisao') and new.status <> 'revisao' then
      new.recebido_em := coalesce(old.recebido_em, now()); new.respondido_em := coalesce(old.respondido_em, now());
    end if;
    new.resolvido_em := case when new.status = 'resolvido' then now() else null end;
  end if;
  new.atualizado_em := now();
  return new;
end $$;
drop trigger if exists sac_guarda on public.sac;
create trigger sac_guarda before update on public.sac for each row execute function public.sac_guarda();
