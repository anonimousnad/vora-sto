-- VORA STO · Mudança de setor não é desligamento.
-- Quando um agente muda de setor, o cadastro de agente fica inativo (sai da produtividade e do ranking),
-- mas a ficha em Funcionários continua ativa. Antes, a sincronização de desligamento marcava a ficha como desligada.

create or replace function public.sync_agente_para_ficha() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() > 1 or coalesce(current_setting('sto.mudanca_setor', true), '') = '1' then return new; end if;
  if old.ativo and not new.ativo then
    update funcionarios set status = 'desligado',
      desligamento = coalesce((select max(m.data) from marcacoes_dia m where m.agente_id = new.id and m.status = 'Desligamento'), (now() at time zone 'America/Sao_Paulo')::date)
    where agente_id = new.id and status = 'ativo';
  elsif not old.ativo and new.ativo then
    update funcionarios set status = 'ativo', desligamento = null where agente_id = new.id and status = 'desligado';
  end if;
  return new;
end $$;

create or replace function public.sync_ficha_para_agente() returns trigger
language plpgsql security definer set search_path = public as $$
declare d date;
begin
  if pg_trigger_depth() > 1 or new.agente_id is null or coalesce(current_setting('sto.mudanca_setor', true), '') = '1' then return new; end if;
  if new.status = 'desligado' and old.status is distinct from 'desligado' then
    d := coalesce(new.desligamento, (now() at time zone 'America/Sao_Paulo')::date);
    update agentes set ativo = false where id = new.agente_id and ativo;
    update agente_ramais set ate = d where agente_id = new.agente_id and ate is null;
    insert into marcacoes_dia (data, agente_id, status) values (d, new.agente_id, 'Desligamento')
    on conflict (data, agente_id) do update set status = 'Desligamento';
  elsif new.status = 'ativo' and old.status = 'desligado' then
    update agentes set ativo = true where id = new.agente_id and not ativo;
  end if;
  return new;
end $$;

create or replace function public.aplicar_movimentos() returns int
language plpgsql security definer set search_path = public as $$
declare m record; f record; n int := 0; hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  perform set_config('sto.mudanca_setor', '1', true);
  for m in select * from funcionario_movimentos where status = 'agendada' and data <= hoje order by data, id for update skip locked loop
    select * into f from funcionarios where id = m.funcionario_id;
    update funcionarios set setor_id = m.setor_para, equipe_id = m.equipe_para, cargo = coalesce(m.cargo_para, cargo), atualizado_em = now()
     where id = m.funcionario_id;
    -- era agente ou closer e saiu da operação: fecha os ramais na véspera e tira da produtividade e do ranking
    if f.agente_id is not null and (m.perfil_para is null or m.perfil_para not in ('agente', 'closer')) then
      update agente_ramais set ate = m.data - 1 where agente_id = f.agente_id and (ate is null or ate >= m.data);
      update agentes set ativo = false where id = f.agente_id;
    elsif f.agente_id is not null and m.equipe_para is not null then
      update agentes set equipe_id = m.equipe_para where id = f.agente_id and papel = 'agente';
    end if;
    -- acesso: troca o perfil da conta ligada à ficha
    if m.perfil_para is not null and f.perfil_id is not null then
      update perfis set perfil = m.perfil_para,
             agente_id = case when m.perfil_para in ('agente', 'closer') then agente_id end,
             lideranca_id = case when m.perfil_para = 'lider' then lideranca_id end
       where id = f.perfil_id;
    end if;
    update funcionario_movimentos set status = 'aplicada', aplicado_em = now() where id = m.id;
    n := n + 1;
  end loop;
  perform set_config('sto.mudanca_setor', '', true);
  return n;
end $$;
grant execute on function public.aplicar_movimentos() to authenticated;

-- corrige quem já mudou de setor e ficou como desligado(a)
do $$
begin
  perform set_config('sto.mudanca_setor', '1', true);
  update funcionarios f set status = 'ativo', desligamento = null, atualizado_em = now()
   where f.status = 'desligado'
     and exists (select 1 from funcionario_movimentos m where m.funcionario_id = f.id and m.status = 'aplicada'
                   and f.desligamento >= (m.aplicado_em at time zone 'America/Sao_Paulo')::date - 1)
     and not exists (select 1 from marcacoes_dia d where d.agente_id = f.agente_id and d.status = 'Desligamento');
  perform set_config('sto.mudanca_setor', '', true);
end $$;
