-- Advertências e multas de atraso aparecem em Qualidade e auditorias → Ocorrências desde que nascem (pendentes).
-- Agente e closer só veem quando alguém aplica. Aplicar ou excluir pela ocorrência vale o mesmo que decidir no Ponto:
--   advertência: head da equipe ou suporte; multa: só o suporte (o valor da multa entra na folha pelo ponto, não pela ocorrência).

-- quem aplica: advertência → head da equipe (ou suporte, se a equipe não tiver head); multa → suporte
create or replace function public.ponto_oc_criar(p_atraso bigint) returns uuid
language plpgsql security definer set search_path = public as $$
declare x ponto_atrasos; p perfis; hr text; oc uuid; resp text;
begin
  select * into x from ponto_atrasos where id = p_atraso;
  select * into p from perfis where id = x.perfil_id;
  if x.id is null or p.agente_id is null or p.perfil not in ('agente', 'closer') or x.ocorrencia_id is not null then return x.ocorrencia_id; end if;
  select to_char(b.hora at time zone 'America/Sao_Paulo', 'HH24:MI') into hr from ponto_batidas b where b.perfil_id = x.perfil_id and b.dia = x.dia and b.tipo = 'entrada';
  resp := case when x.tipo = 'multa' then 'suporte'
               else coalesce((select l.id::text from liderancas l where l.ativo and l.equipe_id = public.ponto_equipe_de(x.perfil_id) limit 1), 'suporte') end;
  insert into ocorrencias (agente_id, data_auditoria, tipo, origem, motivo, providencia, descricao, aplicacao_responsavel, desconto)
  values (p.agente_id, x.dia, 'administrativa', 'ponto', 'Atraso na entrada',
          case when x.tipo = 'multa' then 'Multa' else 'Advertência escrita' end,
          format('%sº atraso no mês: entrada às %s em %s (%s min de atraso).', x.ordem, coalesce(hr, '—'), to_char(x.dia, 'DD/MM/YY'), x.minutos)
            || case when x.tipo = 'multa' then format(' Multa de R$ %s, descontada na folha quando aplicada.', replace(to_char(coalesce(x.valor, 0), 'FM999G990D00'), '.', ','))
                    else ' A partir do 3º atraso há multa.' end,
          resp, 0)
  returning id into oc;
  update ponto_atrasos set ocorrencia_id = oc where id = x.id;
  return oc;
end $$;
revoke all on function public.ponto_oc_criar(bigint) from public, anon, authenticated;

-- todo atraso com advertência ou multa pendente já nasce como ocorrência
create or replace function public.ponto_atraso_oc() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'pendente' and new.ocorrencia_id is null then perform public.ponto_oc_criar(new.id); end if;
  return null;
end $$;
drop trigger if exists ponto_atraso_oc on public.ponto_atrasos;
create trigger ponto_atraso_oc after insert on public.ponto_atrasos for each row execute function public.ponto_atraso_oc();

-- batida corrigida para o horário: some o atraso pendente e a ocorrência dele
create or replace function public.ponto_atraso_auto() returns trigger
language plpgsql security definer set search_path = public as $$
declare at jsonb; p perfis; mins int; n int; m_ini date; val numeric; hr text; eq text; quem text; ocs uuid[];
begin
  if new.tipo <> 'entrada' then return new; end if;
  select valor into at from configuracoes where chave = 'ponto_ativo';
  if not coalesce((at->>'ativo')::boolean, false) or new.dia < coalesce((at->>'desde')::date, new.dia) then return new; end if;
  select * into p from perfis where id = new.perfil_id;
  if p.perfil not in ('agente', 'closer', 'suporte', 'lider', 'admin') then return new; end if;
  mins := public.minutos_atraso(new.perfil_id, new.dia, new.hora);
  if mins <= 0 then
    with d as (delete from ponto_atrasos where perfil_id = new.perfil_id and dia = new.dia and status = 'pendente' returning ocorrencia_id)
    select array_agg(ocorrencia_id) into ocs from d where ocorrencia_id is not null;
    if ocs is not null then delete from ocorrencias where id = any(ocs); end if;
    return new;
  end if;
  if exists (select 1 from ponto_atrasos where perfil_id = new.perfil_id and dia = new.dia) then return new; end if;
  m_ini := date_trunc('month', new.dia)::date;
  select count(*) into n from ponto_batidas b
   where b.perfil_id = new.perfil_id and b.tipo = 'entrada' and b.dia between m_ini and new.dia
     and public.minutos_atraso(b.perfil_id, b.dia, b.hora) > 0;
  hr := to_char(new.hora at time zone 'America/Sao_Paulo', 'HH24:MI');
  if n = 2 then
    insert into ponto_atrasos (perfil_id, dia, minutos, ordem, tipo, status) values (new.perfil_id, new.dia, mins, n, 'advertencia', 'pendente');
    select coalesce(nullif(trim(a.nome), ''), p.nome) into quem from agentes a where a.id = p.agente_id;
    quem := coalesce(quem, p.nome); eq := public.ponto_equipe_de(new.perfil_id);
    insert into notificacoes (perfil_id, titulo, texto, rota)
      select g.id, 'Advertência para decidir', format('%s: 2º atraso no mês (%s, entrada às %s, %s min). Aplique ou justifique no Ponto ou em Ocorrências.', quem, to_char(new.dia, 'DD/MM/YY'), hr, mins), 'pontogestao'
        from perfis g left join liderancas l on l.id = g.lideranca_id
       where g.ativo and g.id <> new.perfil_id
         and (g.perfil = 'suporte' or (g.perfil = 'lider' and eq is not null and l.equipe_id = eq));
  elsif n >= 3 then
    select nullif(valor->>'multa_atraso', '')::numeric into val from configuracoes where chave = 'ponto_horarios';
    insert into ponto_atrasos (perfil_id, dia, minutos, ordem, tipo, status, valor) values (new.perfil_id, new.dia, mins, n, 'multa', 'pendente', val);
  end if;
  return new;
end $$;

-- aplicar ou excluir pela ocorrência = decidir no ponto
create or replace function public.ponto_oc_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare x ponto_atrasos;
begin
  if tg_op = 'UPDATE' then
    if old.aplicada_em is null and new.aplicada_em is not null then
      select * into x from ponto_atrasos where ocorrencia_id = new.id and status = 'pendente' for update;
      if found then
        if x.tipo = 'multa' and not public.gere_ponto() then raise exception 'Só o suporte aplica a multa de atraso.'; end if;
        update ponto_atrasos set status = case when x.tipo = 'multa' then 'aprovada' else 'enviada' end, decidido_por = auth.uid(), decidido_em = now() where id = x.id;
        insert into notificacoes (perfil_id, titulo, texto, rota) values (x.perfil_id,
          case when x.tipo = 'multa' then 'Multa por atraso' else 'Advertência: 2º atraso no mês' end,
          case when x.tipo = 'multa' then format('%sº atraso no mês (%s, %s min). Multa de R$ %s descontada no salário do mês.', x.ordem, to_char(x.dia, 'DD/MM/YY'), x.minutos, replace(to_char(coalesce(x.valor, 0), 'FM999G990D00'), '.', ','))
               else format('Sua entrada em %s teve %s min de atraso. A partir do 3º atraso no mês há multa.', to_char(x.dia, 'DD/MM/YY'), x.minutos) end, 'ponto');
      end if;
    end if;
    return new;
  end if;
  -- exclusão: o atraso fica justificado (e, se já tinha sido aplicado, a pessoa é avisada)
  select * into x from ponto_atrasos where ocorrencia_id = old.id and status in ('pendente', 'enviada', 'aprovada') for update;
  if found then
    update ponto_atrasos set status = 'justificada', ocorrencia_id = null, motivo = coalesce(motivo, 'Ocorrência excluída'), decidido_por = auth.uid(), decidido_em = now() where id = x.id;
    if x.status <> 'pendente' then
      insert into notificacoes (perfil_id, titulo, texto, rota) values (x.perfil_id,
        case when x.tipo = 'multa' then 'Multa retirada' else 'Advertência retirada' end,
        format('A %s pelo atraso de %s foi retirada.', case when x.tipo = 'multa' then 'multa' else 'advertência' end, to_char(x.dia, 'DD/MM/YY')), 'ponto');
    end if;
  end if;
  return old;
end $$;
drop trigger if exists ponto_oc_sync on public.ocorrencias;
create trigger ponto_oc_sync before update of aplicada_em or delete on public.ocorrencias
  for each row when (old.origem = 'ponto') execute function public.ponto_oc_sync();

-- decidir no Ponto também mexe na ocorrência (a ponto_atrasos muda primeiro, então o gatilho acima não repete nada)
create or replace function public.decidir_advertencia_atraso(p_id bigint, p_aplicar boolean, p_motivo text default null) returns void
language plpgsql security definer set search_path = public as $$
declare x ponto_atrasos; p perfis; oc uuid; hr text;
begin
  select * into x from ponto_atrasos where id = p_id and tipo = 'advertencia' for update;
  if not found then raise exception 'Advertência não encontrada.'; end if;
  if not (public.gere_ponto() or public.head_da_pessoa(x.perfil_id, null)) then raise exception 'Só o suporte ou o head da equipe decide a advertência.'; end if;
  if x.perfil_id = auth.uid() and public.meu_perfil() <> 'admin' then raise exception 'Você não decide a própria advertência.'; end if;
  if x.status = 'justificada' then raise exception 'Esta advertência já foi justificada.'; end if;
  if p_aplicar and x.status <> 'pendente' then raise exception 'Esta advertência já foi aplicada.'; end if;
  if not p_aplicar and length(trim(coalesce(p_motivo, ''))) = 0 then raise exception 'Diga o motivo da justificativa.'; end if;
  select * into p from perfis where id = x.perfil_id;
  if p_aplicar then
    select to_char(b.hora at time zone 'America/Sao_Paulo', 'HH24:MI') into hr from ponto_batidas b where b.perfil_id = x.perfil_id and b.dia = x.dia and b.tipo = 'entrada';
    update ponto_atrasos set status = 'enviada', motivo = nullif(trim(coalesce(p_motivo, '')), ''), decidido_por = auth.uid(), decidido_em = now() where id = p_id;
    oc := coalesce(x.ocorrencia_id, public.ponto_oc_criar(p_id));
    if oc is not null then update ocorrencias set aplicada_em = now(), aplicada_por = auth.uid() where id = oc; end if;
    insert into notificacoes (perfil_id, titulo, texto, rota) values (x.perfil_id, 'Advertência: 2º atraso no mês',
      format('Sua entrada em %s foi às %s (%s min de atraso). A partir do 3º atraso no mês há multa.', to_char(x.dia, 'DD/MM/YY'), coalesce(hr, '—'), x.minutos), 'ponto');
  else
    update ponto_atrasos set status = 'justificada', ocorrencia_id = null, motivo = trim(p_motivo), decidido_por = auth.uid(), decidido_em = now() where id = p_id;
    if x.ocorrencia_id is not null then delete from ocorrencias where id = x.ocorrencia_id; end if;
    if x.status = 'enviada' then
      insert into notificacoes (perfil_id, titulo, texto, rota) values (x.perfil_id, 'Advertência retirada',
        format('A advertência pelo atraso de %s foi justificada e retirada.', to_char(x.dia, 'DD/MM/YY')), 'ponto');
    end if;
  end if;
end $$;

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
    ocorrencia_id = case when p_aprovar then ocorrencia_id end,
    motivo = nullif(trim(coalesce(p_motivo, '')), ''), decidido_por = auth.uid(), decidido_em = now()
   where id = p_id;
  if x.ocorrencia_id is not null then
    if p_aprovar then update ocorrencias set aplicada_em = now(), aplicada_por = auth.uid(),
        descricao = regexp_replace(descricao, 'Multa de R\$ [0-9.,]+', 'Multa de R$ ' || replace(to_char(round(coalesce(p_valor, x.valor), 2), 'FM999G990D00'), '.', ','))
       where id = x.ocorrencia_id;
    else delete from ocorrencias where id = x.ocorrencia_id; end if;
  end if;
  if p_aprovar then
    insert into notificacoes (perfil_id, titulo, texto, rota) values (x.perfil_id, 'Multa por atraso',
      format('%sº atraso no mês (%s, %s min). Multa de R$ %s descontada no salário do mês.', x.ordem, to_char(x.dia, 'DD/MM/YY'), x.minutos,
             replace(to_char(round(coalesce(p_valor, x.valor), 2), 'FM999G990D00'), '.', ',')), 'ponto');
  end if;
end $$;

-- agente e closer não veem a ocorrência de ponto enquanto ela está pendente
drop policy if exists oc_agente on public.ocorrencias;
create policy oc_agente on public.ocorrencias for select to authenticated
  using (sou_agente() and agente_id = meu_agente() and ((desconto > 0) or (providencia is not null and providencia <> 'Sem providência'))
         and (origem is distinct from 'ponto' or aplicada_em is not null));
drop policy if exists oc_closer on public.ocorrencias;
create policy oc_closer on public.ocorrencias for select to authenticated
  using (meu_perfil() = 'closer' and agente_id = meu_agente() and ((desconto > 0) or (providencia is not null and providencia <> 'Sem providência'))
         and (origem is distinct from 'ponto' or aplicada_em is not null));
-- suporte aplica as ocorrências de ponto; head aplica e exclui as de ponto que são dele (advertência da equipe)
drop policy if exists oc_ponto_sup on public.ocorrencias;
create policy oc_ponto_sup on public.ocorrencias for update to authenticated
  using (origem = 'ponto' and meu_perfil() = 'suporte') with check (origem = 'ponto');
drop policy if exists oc_ponto_head_apagar on public.ocorrencias;
create policy oc_ponto_head_apagar on public.ocorrencias for delete to authenticated
  using (origem = 'ponto' and meu_perfil() = 'lider' and aplicacao_responsavel = (select lideranca_id::text from perfis where id = auth.uid()));

-- as advertências e multas pendentes de hoje já entram em Ocorrências
select public.ponto_oc_criar(id) from ponto_atrasos where status = 'pendente' and ocorrencia_id is null;
