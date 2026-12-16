-- VORA STO · Atrasos na entrada com medida automática (quem bate ponto: agentes, closers, suporte, heads e STO).
--   2º atraso do mês: advertência automática (vira ocorrência administrativa para agentes e closers) e notificação para a pessoa.
--   3º atraso em diante: multa gerada para o suporte aprovar (vai para a folha) ou justificar (exceção à regra).
--   Dia abonado por justificativa (atestado, folga…) não conta. Corrigir a entrada para o horário certo tira a multa pendente.

-- notificações para uma pessoa (o sistema mostra no próximo acesso)
create table if not exists public.notificacoes (
  id bigserial primary key,
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  titulo text not null, texto text, rota text,
  criado_em timestamptz not null default now(), lida_em timestamptz
);
create index if not exists notificacoes_perfil on public.notificacoes (perfil_id, lida_em);
alter table public.notificacoes enable row level security;
drop policy if exists notif_minhas on public.notificacoes;
create policy notif_minhas on public.notificacoes for select to authenticated using (perfil_id = auth.uid());
revoke all on public.notificacoes from anon;

create or replace function public.notificacoes_lidas(p_ids bigint[]) returns void
language sql security definer set search_path = public as $$
  update notificacoes set lida_em = now() where perfil_id = auth.uid() and id = any(p_ids) and lida_em is null $$;

-- medidas automáticas de atraso
create table if not exists public.ponto_atrasos (
  id bigserial primary key,
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  dia date not null,
  minutos int not null,
  ordem int not null,                               -- qual atraso do mês (2º, 3º…)
  tipo text not null check (tipo in ('advertencia', 'multa')),
  status text not null check (status in ('enviada', 'pendente', 'aprovada', 'justificada')),
  valor numeric(10,2),
  motivo text,
  ocorrencia_id uuid references public.ocorrencias(id) on delete set null,
  decidido_por uuid, decidido_em timestamptz,
  criado_em timestamptz not null default now(),
  unique (perfil_id, dia)
);
alter table public.ponto_atrasos enable row level security;
drop policy if exists pa_ver on public.ponto_atrasos;
create policy pa_ver on public.ponto_atrasos for select to authenticated
  using (perfil_id = auth.uid() or public.ve_ponto() or public.meu_perfil() in ('financeiro', 'diretoria')
         or (public.meu_perfil() = 'lider' and public.head_da_pessoa(perfil_id, null)));
revoke all on public.ponto_atrasos from anon;

alter table public.ocorrencias drop constraint if exists ocorrencias_origem_check;
alter table public.ocorrencias add constraint ocorrencias_origem_check check (origem in ('operacao', 'ti', 'ponto'));

-- minutos de atraso de uma entrada (0 se no horário ou se o dia está abonado)
create or replace function public.minutos_atraso(p_perfil uuid, p_dia date, p_hora timestamptz) returns int
language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from ponto_justificativas j
                            where (j.perfil_id = p_perfil or (j.perfil_id is null and j.agente_id is null)
                                   or (j.agente_id is not null and j.agente_id = (select agente_id from perfis where id = p_perfil)))
                              and p_dia between j.inicio and j.fim and j.tipo <> 'Falta') then 0
              else greatest(0, floor(extract(epoch from ((p_hora at time zone 'America/Sao_Paulo')::time - public.entrada_do_dia(p_dia))) / 60)::int) end $$;

create or replace function public.ponto_atraso_auto() returns trigger
language plpgsql security definer set search_path = public as $$
declare at jsonb; p perfis; mins int; n int; m_ini date; oc uuid; val numeric; hr text;
begin
  if new.tipo <> 'entrada' then return new; end if;
  select valor into at from configuracoes where chave = 'ponto_ativo';
  if not coalesce((at->>'ativo')::boolean, false) or new.dia < coalesce((at->>'desde')::date, new.dia) then return new; end if;
  select * into p from perfis where id = new.perfil_id;
  if p.perfil not in ('agente', 'closer', 'suporte', 'lider', 'admin') then return new; end if;
  mins := public.minutos_atraso(new.perfil_id, new.dia, new.hora);
  if mins <= 0 then
    delete from ponto_atrasos where perfil_id = new.perfil_id and dia = new.dia and tipo = 'multa' and status = 'pendente';
    return new;
  end if;
  if exists (select 1 from ponto_atrasos where perfil_id = new.perfil_id and dia = new.dia) then return new; end if;
  m_ini := date_trunc('month', new.dia)::date;
  select count(*) into n from ponto_batidas b
   where b.perfil_id = new.perfil_id and b.tipo = 'entrada' and b.dia between m_ini and new.dia
     and public.minutos_atraso(b.perfil_id, b.dia, b.hora) > 0;
  hr := to_char(new.hora at time zone 'America/Sao_Paulo', 'HH24:MI');
  if n = 2 then
    if p.agente_id is not null and p.perfil in ('agente', 'closer') then
      insert into ocorrencias (agente_id, data_auditoria, tipo, origem, motivo, providencia, descricao, aplicacao_responsavel, aplicada_em)
      values (p.agente_id, new.dia, 'administrativa', 'ponto', 'Atraso na entrada', 'Advertência escrita',
              format('2º atraso no mês: entrada às %s em %s (%s min de atraso). Advertência automática; a partir do 3º atraso há multa.', hr, to_char(new.dia, 'DD/MM/YY'), mins),
              'sto', now()) returning id into oc;
    end if;
    insert into ponto_atrasos (perfil_id, dia, minutos, ordem, tipo, status, ocorrencia_id) values (new.perfil_id, new.dia, mins, n, 'advertencia', 'enviada', oc);
    insert into notificacoes (perfil_id, titulo, texto, rota) values (new.perfil_id, 'Advertência: 2º atraso no mês',
      format('Sua entrada em %s foi às %s (%s min de atraso). A partir do 3º atraso no mês há multa.', to_char(new.dia, 'DD/MM/YY'), hr, mins), 'ponto');
  elsif n >= 3 then
    select nullif(valor->>'multa_atraso', '')::numeric into val from configuracoes where chave = 'ponto_horarios';
    insert into ponto_atrasos (perfil_id, dia, minutos, ordem, tipo, status, valor) values (new.perfil_id, new.dia, mins, n, 'multa', 'pendente', val);
  end if;
  return new;
end $$;
drop trigger if exists ponto_atraso_auto on public.ponto_batidas;
create trigger ponto_atraso_auto after insert or update of hora on public.ponto_batidas for each row execute function public.ponto_atraso_auto();

-- suporte (e STO): aprova a multa (vai para a folha) ou justifica (exceção)
create or replace function public.decidir_multa_atraso(p_id bigint, p_aprovar boolean, p_valor numeric default null, p_motivo text default null) returns void
language plpgsql security definer set search_path = public as $$
declare x ponto_atrasos;
begin
  if not public.gere_ponto() then raise exception 'Só o suporte decide as multas de atraso.'; end if;
  select * into x from ponto_atrasos where id = p_id and tipo = 'multa' for update;
  if not found then raise exception 'Multa não encontrada.'; end if;
  if x.status <> 'pendente' then raise exception 'Esta multa já foi decidida.'; end if;
  if p_aprovar and coalesce(p_valor, x.valor, 0) <= 0 then raise exception 'Informe o valor da multa.'; end if;
  if not p_aprovar and length(trim(coalesce(p_motivo, ''))) = 0 then raise exception 'Diga o motivo da justificativa.'; end if;
  update ponto_atrasos set status = case when p_aprovar then 'aprovada' else 'justificada' end,
    valor = case when p_aprovar then round(coalesce(p_valor, x.valor), 2) else x.valor end,
    motivo = nullif(trim(coalesce(p_motivo, '')), ''), decidido_por = auth.uid(), decidido_em = now()
   where id = p_id;
  if p_aprovar then
    insert into notificacoes (perfil_id, titulo, texto, rota) values (x.perfil_id, 'Multa por atraso',
      format('%sº atraso no mês (%s, %s min). Multa de R$ %s descontada no salário do mês.', x.ordem, to_char(x.dia, 'DD/MM/YY'), x.minutos,
             replace(to_char(round(coalesce(p_valor, x.valor), 2), 'FM999G990D00'), '.', ',')), 'ponto');
  end if;
end $$;

-- valor padrão da multa por atraso (o suporte define)
create or replace function public.definir_multa_atraso(p_valor numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.gere_ponto() then raise exception 'Sem permissão.'; end if;
  if p_valor is not null and p_valor < 0 then raise exception 'Valor inválido.'; end if;
  update configuracoes set valor = coalesce(valor, '{}'::jsonb) || jsonb_build_object('multa_atraso', p_valor) where chave = 'ponto_horarios';
  update ponto_atrasos set valor = p_valor where tipo = 'multa' and status = 'pendente' and valor is null;
end $$;

revoke all on function public.notificacoes_lidas(bigint[]), public.minutos_atraso(uuid, date, timestamptz), public.decidir_multa_atraso(bigint, boolean, numeric, text), public.definir_multa_atraso(numeric) from public, anon;
grant execute on function public.notificacoes_lidas(bigint[]), public.minutos_atraso(uuid, date, timestamptz), public.decidir_multa_atraso(bigint, boolean, numeric, text), public.definir_multa_atraso(numeric) to authenticated;
