-- VORA STO · Desligamento sincronizado entre o cadastro do agente (Configurações) e a ficha em Funcionários.
--   Inativar o agente  → a ficha ligada vira "desligado" (data da marcação de desligamento, ou hoje).
--   Desligar a ficha   → o agente ligado é inativado, os ramais encerram na data e o dia ganha a marcação "Desligamento".
--   Reativar de um lado reativa o outro. Só vale para a ficha ligada ao agente (campo "Agente no sistema").

create or replace function public.sync_agente_para_ficha() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() > 1 then return new; end if;
  if old.ativo and not new.ativo then
    update funcionarios set status = 'desligado',
      desligamento = coalesce((select max(m.data) from marcacoes_dia m where m.agente_id = new.id and m.status = 'Desligamento'), (now() at time zone 'America/Sao_Paulo')::date)
    where agente_id = new.id and status = 'ativo';
  elsif not old.ativo and new.ativo then
    update funcionarios set status = 'ativo', desligamento = null where agente_id = new.id and status = 'desligado';
  end if;
  return new;
end $$;
drop trigger if exists sync_agente_ficha on public.agentes;
create trigger sync_agente_ficha after update of ativo on public.agentes for each row execute function public.sync_agente_para_ficha();

-- a marcação de desligamento costuma ser gravada logo depois de inativar: acerta a data na ficha
create or replace function public.sync_marcacao_desligamento() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() > 1 or new.status is distinct from 'Desligamento' then return new; end if;
  update funcionarios set desligamento = new.data where agente_id = new.agente_id and status = 'desligado' and desligamento is distinct from new.data;
  return new;
end $$;
drop trigger if exists sync_marcacao_ficha on public.marcacoes_dia;
create trigger sync_marcacao_ficha after insert or update of status, data on public.marcacoes_dia for each row execute function public.sync_marcacao_desligamento();

create or replace function public.sync_ficha_para_agente() returns trigger
language plpgsql security definer set search_path = public as $$
declare d date;
begin
  if pg_trigger_depth() > 1 or new.agente_id is null then return new; end if;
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
drop trigger if exists sync_ficha_agente on public.funcionarios;
create trigger sync_ficha_agente after update of status on public.funcionarios for each row execute function public.sync_ficha_para_agente();
