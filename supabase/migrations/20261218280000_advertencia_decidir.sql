-- Advertência do 2º atraso: deixa de ser aplicada sozinha. Fica pendente para o suporte ou o head da equipe
-- decidir: aplicar (gera a ocorrência e avisa a pessoa) ou justificar (não aplica). Advertência já enviada
-- também pode ser justificada: a ocorrência é apagada e a pessoa é avisada.

create or replace function public.ponto_atraso_auto() returns trigger
language plpgsql security definer set search_path = public as $$
declare at jsonb; p perfis; mins int; n int; m_ini date; val numeric; hr text; eq text; quem text;
begin
  if new.tipo <> 'entrada' then return new; end if;
  select valor into at from configuracoes where chave = 'ponto_ativo';
  if not coalesce((at->>'ativo')::boolean, false) or new.dia < coalesce((at->>'desde')::date, new.dia) then return new; end if;
  select * into p from perfis where id = new.perfil_id;
  if p.perfil not in ('agente', 'closer', 'suporte', 'lider', 'admin') then return new; end if;
  mins := public.minutos_atraso(new.perfil_id, new.dia, new.hora);
  if mins <= 0 then
    delete from ponto_atrasos where perfil_id = new.perfil_id and dia = new.dia and status = 'pendente';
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
      select g.id, 'Advertência para decidir', format('%s: 2º atraso no mês (%s, entrada às %s, %s min). Aplique ou justifique no Ponto.', quem, to_char(new.dia, 'DD/MM/YY'), hr, mins), 'pontogestao'
        from perfis g left join liderancas l on l.id = g.lideranca_id
       where g.ativo and g.id <> new.perfil_id
         and (g.perfil = 'suporte' or (g.perfil = 'lider' and eq is not null and l.equipe_id = eq));
  elsif n >= 3 then
    select nullif(valor->>'multa_atraso', '')::numeric into val from configuracoes where chave = 'ponto_horarios';
    insert into ponto_atrasos (perfil_id, dia, minutos, ordem, tipo, status, valor) values (new.perfil_id, new.dia, mins, n, 'multa', 'pendente', val);
  end if;
  return new;
end $$;

-- suporte, STO ou head da equipe: aplicar ou justificar a advertência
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
    if p.agente_id is not null and p.perfil in ('agente', 'closer') then
      insert into ocorrencias (agente_id, data_auditoria, tipo, origem, motivo, providencia, descricao, aplicacao_responsavel, aplicada_em)
      values (p.agente_id, x.dia, 'administrativa', 'ponto', 'Atraso na entrada', 'Advertência escrita',
              format('2º atraso no mês: entrada às %s em %s (%s min de atraso). A partir do 3º atraso há multa.', coalesce(hr, '—'), to_char(x.dia, 'DD/MM/YY'), x.minutos),
              'sto', now()) returning id into oc;
    end if;
    update ponto_atrasos set status = 'enviada', ocorrencia_id = oc, motivo = nullif(trim(coalesce(p_motivo, '')), ''), decidido_por = auth.uid(), decidido_em = now() where id = p_id;
    insert into notificacoes (perfil_id, titulo, texto, rota) values (x.perfil_id, 'Advertência: 2º atraso no mês',
      format('Sua entrada em %s foi às %s (%s min de atraso). A partir do 3º atraso no mês há multa.', to_char(x.dia, 'DD/MM/YY'), coalesce(hr, '—'), x.minutos), 'ponto');
  else
    if x.status = 'enviada' then
      if x.ocorrencia_id is not null then delete from ocorrencias where id = x.ocorrencia_id; end if;
      insert into notificacoes (perfil_id, titulo, texto, rota) values (x.perfil_id, 'Advertência retirada',
        format('A advertência pelo atraso de %s foi justificada e retirada.', to_char(x.dia, 'DD/MM/YY')), 'ponto');
    end if;
    update ponto_atrasos set status = 'justificada', ocorrencia_id = null, motivo = trim(p_motivo), decidido_por = auth.uid(), decidido_em = now() where id = p_id;
  end if;
end $$;
revoke all on function public.decidir_advertencia_atraso(bigint, boolean, text) from public, anon;
grant execute on function public.decidir_advertencia_atraso(bigint, boolean, text) to authenticated;
