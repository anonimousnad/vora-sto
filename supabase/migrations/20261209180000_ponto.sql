-- VORA STO · Registro de ponto.
-- Batem ponto: agentes, closers, suporte e TI (STO, financeiro, diretoria e heads não batem).
-- Expediente 10h–19h, almoço 13h–14h, pausa 17h–17h10, segunda a sábado: 6 batidas por dia.
-- Cada batida só uma vez, com a hora do servidor. Errou? A pessoa pede correção e o suporte decide
-- (a correção pedida por alguém do suporte quem decide é outra pessoa do suporte ou a diretoria).
-- Dia de expediente = dia em que alguém bateu ponto; quem não bateu nesse dia e não tem justificativa, faltou.
-- O cálculo (atrasos, faltas, banco de horas, espelho) é feito na tela a partir destas tabelas.

create or replace function public.bate_ponto() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('agente', 'closer', 'suporte', 'ti'), false) $$;
create or replace function public.gere_ponto() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() = 'suporte', false) $$;
create or replace function public.ve_ponto() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('suporte', 'diretoria'), false) $$;
grant execute on function public.bate_ponto() to authenticated;
grant execute on function public.gere_ponto() to authenticated;
grant execute on function public.ve_ponto() to authenticated;

insert into public.configuracoes (chave, valor) values ('ponto_horarios',
  '{"entrada":"10:00","almoco_saida":"13:00","almoco_volta":"14:00","pausa_saida":"17:00","pausa_volta":"17:10","saida":"19:00","almoco_min":60,"pausa_min":10,"jornada_min":480,"tolerancia_atrasos":2,"tolerancia_pausas":2}'::jsonb)
on conflict (chave) do nothing;

create table if not exists public.ponto_batidas (
  id bigserial primary key,
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  dia date not null,
  tipo text not null check (tipo in ('entrada', 'almoco_saida', 'almoco_volta', 'pausa_saida', 'pausa_volta', 'saida')),
  hora timestamptz not null default now(),
  origem text not null default 'batida' check (origem in ('batida', 'correcao', 'suporte')),
  hora_original timestamptz,
  obs text,
  criado_em timestamptz not null default now(),
  unique (perfil_id, dia, tipo)
);
create index if not exists ponto_batidas_dia on public.ponto_batidas (dia);

create table if not exists public.ponto_solicitacoes (
  id bigserial primary key,
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  dia date not null,
  tipo text not null check (tipo in ('entrada', 'almoco_saida', 'almoco_volta', 'pausa_saida', 'pausa_volta', 'saida')),
  hora time not null,
  motivo text not null check (length(trim(motivo)) > 0),
  status text not null default 'pendente' check (status in ('pendente', 'aprovada', 'recusada')),
  resposta text,
  decidido_por uuid,
  decidido_nome text,
  decidido_em timestamptz,
  criado_em timestamptz not null default now()
);
create index if not exists ponto_sol_perfil on public.ponto_solicitacoes (perfil_id, dia);

create table if not exists public.ponto_justificativas (
  id bigserial primary key,
  perfil_id uuid references public.perfis(id) on delete cascade,     -- vazio = vale para todos (feriado, folga geral)
  tipo text not null check (tipo in ('Atestado', 'Férias', 'Folga', 'Feriado', 'Afastamento', 'Falta justificada', 'Falta')),
  inicio date not null,
  fim date not null,
  obs text,
  por text,
  criado_em timestamptz not null default now(),
  check (fim >= inicio)
);
create index if not exists ponto_just_periodo on public.ponto_justificativas (inicio, fim);

create table if not exists public.ponto_medidas (
  id bigserial primary key,
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  mes date not null,
  motivo text not null check (motivo in ('Atrasos na entrada', 'Almoço ou pausa estourados', 'Faltas')),
  qtd int not null default 0,                -- quantas ocorrências havia quando a medida foi tomada
  medida text not null check (medida in ('Advertência', 'Multa', 'Sem medida')),
  valor numeric(12,2),
  obs text,
  por text,
  criado_em timestamptz not null default now()
);
create index if not exists ponto_medidas_perfil on public.ponto_medidas (perfil_id, mes);

-- ---------- bater ponto: hora do servidor, cada batida uma vez, sem voltar na ordem ----------
create or replace function public.bater_ponto(p_tipo text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  ordem constant text[] := array['entrada', 'almoco_saida', 'almoco_volta', 'pausa_saida', 'pausa_volta', 'saida'];
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  pos int := array_position(ordem, p_tipo);
  ult int; h timestamptz := now();
begin
  if not public.bate_ponto() then raise exception 'Seu perfil não registra ponto.'; end if;
  if pos is null then raise exception 'Batida inválida.'; end if;
  if extract(isodow from hoje) = 7 then raise exception 'Domingo não tem expediente.'; end if;
  if exists (select 1 from ponto_batidas where perfil_id = auth.uid() and dia = hoje and tipo = p_tipo) then
    raise exception 'Essa batida já foi registrada hoje. Se estiver errada, peça a correção.';
  end if;
  select max(array_position(ordem, tipo)) into ult from ponto_batidas where perfil_id = auth.uid() and dia = hoje;
  if ult is not null and pos < ult then
    raise exception 'Essa batida vem antes de uma que você já registrou hoje. Peça a correção.';
  end if;
  insert into ponto_batidas (perfil_id, dia, tipo, hora) values (auth.uid(), hoje, p_tipo, h);
  return h;
end $$;
grant execute on function public.bater_ponto(text) to authenticated;

-- hora do servidor (o relógio da tela acompanha esta, não a do aparelho)
create or replace function public.agora() returns timestamptz language sql stable as $$ select now() $$;
grant execute on function public.agora() to authenticated;

-- dias de expediente: dias em que alguém bateu ponto (ninguém bateu = não houve expediente)
create or replace function public.ponto_dias_expediente(p_ini date, p_fim date) returns setof date
language sql stable security definer set search_path = public as $$
  select distinct dia from ponto_batidas where dia between p_ini and p_fim and auth.uid() is not null order by 1
$$;
grant execute on function public.ponto_dias_expediente(date, date) to authenticated;

-- quem bate ponto (para o suporte e a diretoria)
create or replace function public.ponto_pessoas() returns table (id uuid, nome text, perfil text, equipe text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(a.nome, p.nome), p.perfil, coalesce(e.nome, ee.nome, case p.perfil when 'suporte' then 'Suporte' when 'ti' then 'TI' else 'Geral' end)
  from perfis p left join agentes a on a.id = p.agente_id
       left join equipes e on e.id = a.equipe_id left join equipes ee on ee.id = a.escopo_equipe_id
  where public.ve_ponto() and p.ativo and p.perfil in ('agente', 'closer', 'suporte', 'ti')
  order by case p.perfil when 'agente' then 0 when 'closer' then 1 else 2 end, coalesce(e.nome, ee.nome), coalesce(a.nome, p.nome)
$$;
grant execute on function public.ponto_pessoas() to authenticated;

-- decidir correção: aprovar grava a batida com a hora pedida (guarda a original)
create or replace function public.decidir_correcao(p_id bigint, p_aprovar boolean, p_resposta text default null) returns void
language plpgsql security definer set search_path = public as $$
declare s ponto_solicitacoes; quem text; h timestamptz;
begin
  select * into s from ponto_solicitacoes where id = p_id for update;
  if not found then raise exception 'Solicitação não encontrada.'; end if;
  if s.status <> 'pendente' then raise exception 'Essa solicitação já foi decidida.'; end if;
  if s.perfil_id = auth.uid() then raise exception 'Você não pode decidir a sua própria correção.'; end if;
  if not (public.gere_ponto() or public.meu_perfil() = 'diretoria') then raise exception 'Sem permissão.'; end if;
  select nome into quem from perfis where id = auth.uid();
  if p_aprovar then
    h := (s.dia + s.hora) at time zone 'America/Sao_Paulo';
    insert into ponto_batidas (perfil_id, dia, tipo, hora, origem, obs)
    values (s.perfil_id, s.dia, s.tipo, h, 'correcao', s.motivo)
    on conflict (perfil_id, dia, tipo) do update
      set hora_original = coalesce(ponto_batidas.hora_original, ponto_batidas.hora), hora = excluded.hora, origem = 'correcao', obs = excluded.obs;
  end if;
  update ponto_solicitacoes set status = case when p_aprovar then 'aprovada' else 'recusada' end,
         resposta = nullif(trim(coalesce(p_resposta, '')), ''), decidido_por = auth.uid(), decidido_nome = quem, decidido_em = now()
   where id = p_id;
end $$;
grant execute on function public.decidir_correcao(bigint, boolean, text) to authenticated;

-- ---------- RLS ----------
alter table public.ponto_batidas enable row level security;
alter table public.ponto_solicitacoes enable row level security;
alter table public.ponto_justificativas enable row level security;
alter table public.ponto_medidas enable row level security;

drop policy if exists pb_ver on public.ponto_batidas;
create policy pb_ver on public.ponto_batidas for select to authenticated using (perfil_id = auth.uid() or public.ve_ponto());
-- o suporte lança ou ajusta a batida de outra pessoa (nunca a própria); a pessoa só bate pela função bater_ponto
drop policy if exists pb_ger on public.ponto_batidas;
create policy pb_ger on public.ponto_batidas for all to authenticated
  using (public.gere_ponto() and perfil_id <> auth.uid()) with check (public.gere_ponto() and perfil_id <> auth.uid());

drop policy if exists ps_ver on public.ponto_solicitacoes;
create policy ps_ver on public.ponto_solicitacoes for select to authenticated using (perfil_id = auth.uid() or public.ve_ponto());
drop policy if exists ps_pedir on public.ponto_solicitacoes;
create policy ps_pedir on public.ponto_solicitacoes for insert to authenticated
  with check (perfil_id = auth.uid() and status = 'pendente' and public.bate_ponto() and decidido_por is null);

drop policy if exists pj_ver on public.ponto_justificativas;
create policy pj_ver on public.ponto_justificativas for select to authenticated using (perfil_id is null or perfil_id = auth.uid() or public.ve_ponto() or public.tem_acesso());
drop policy if exists pj_ger on public.ponto_justificativas;
create policy pj_ger on public.ponto_justificativas for all to authenticated using (public.gere_ponto()) with check (public.gere_ponto());

drop policy if exists pm_ver on public.ponto_medidas;
create policy pm_ver on public.ponto_medidas for select to authenticated using (perfil_id = auth.uid() or public.ve_ponto());
drop policy if exists pm_ger on public.ponto_medidas;
create policy pm_ger on public.ponto_medidas for all to authenticated using (public.gere_ponto() and perfil_id <> auth.uid()) with check (public.gere_ponto() and perfil_id <> auth.uid());

do $$
declare t text;
begin
  foreach t in array array['ponto_batidas', 'ponto_solicitacoes', 'ponto_justificativas', 'ponto_medidas'] loop
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant usage on sequence public.%I to authenticated', t || '_id_seq');
  end loop;
end $$;
