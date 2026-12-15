-- VORA STO · Desligamento apaga as férias marcadas para depois da data do desligamento
-- (programadas ou confirmadas). As que começaram até o desligamento ficam no histórico.

create or replace function public.ferias_futuras_no_desligamento() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'desligado' and old.status is distinct from 'desligado' then
    delete from ferias where funcionario_id = new.id and tipo = 'gozo'
       and inicio > coalesce(new.desligamento, (now() at time zone 'America/Sao_Paulo')::date);
  end if;
  return new;
end $$;
drop trigger if exists ferias_no_desligamento on public.funcionarios;
create trigger ferias_no_desligamento after update of status on public.funcionarios
  for each row execute function public.ferias_futuras_no_desligamento();

-- quem já foi desligado e ficou com férias marcadas para depois
delete from public.ferias x using public.funcionarios f
 where f.id = x.funcionario_id and f.status = 'desligado' and x.tipo = 'gozo'
   and x.inicio > coalesce(f.desligamento, (now() at time zone 'America/Sao_Paulo')::date);
