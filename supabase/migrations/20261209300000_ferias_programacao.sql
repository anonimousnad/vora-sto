-- VORA STO · Programação de férias (Funcionários → Férias).
-- · Cada período de férias é "programada" (ainda pode mudar) ou "confirmada". Os lançamentos antigos são confirmados.
-- · Férias confirmadas entram sozinhas no ponto como justificativa "Férias" (não conta falta) e tiram o agente
--   do ritmo e dos alertas de resultado. Remarcar ou excluir atualiza o ponto junto.
alter table public.ferias add column if not exists status text not null default 'confirmada';
alter table public.ferias drop constraint if exists ferias_status_check;
alter table public.ferias add constraint ferias_status_check check (status in ('programada', 'confirmada'));

alter table public.ponto_justificativas add column if not exists ferias_id uuid references public.ferias(id) on delete cascade;
create unique index if not exists ponto_just_ferias on public.ponto_justificativas (ferias_id) where ferias_id is not null;

create or replace function public.ferias_no_ponto() returns trigger language plpgsql security definer set search_path = public as $$
declare f funcionarios;
begin
  if tg_op = 'DELETE' then return old; end if;   -- a justificativa sai junto (on delete cascade)
  delete from ponto_justificativas where ferias_id = new.id;
  if new.tipo <> 'gozo' or new.status <> 'confirmada' or new.inicio is null or new.fim is null then return new; end if;
  select * into f from funcionarios where id = new.funcionario_id;
  if f.perfil_id is null and f.agente_id is null then return new; end if;   -- sem conta nem agente: o ponto não acompanha essa pessoa
  insert into ponto_justificativas (perfil_id, agente_id, tipo, inicio, fim, obs, por, ferias_id)
  values (coalesce(f.perfil_id, (select p.id from perfis p where p.agente_id = f.agente_id and p.ativo limit 1)),
          case when f.perfil_id is null and not exists (select 1 from perfis p where p.agente_id = f.agente_id and p.ativo) then f.agente_id end,
          'Férias', new.inicio, new.fim, 'Programação de férias', 'Funcionários', new.id);
  return new;
end $$;
drop trigger if exists ferias_no_ponto on public.ferias;
create trigger ferias_no_ponto after insert or update on public.ferias for each row execute function public.ferias_no_ponto();

-- férias já lançadas entram no ponto
update public.ferias set status = status where tipo = 'gozo' and status = 'confirmada';
