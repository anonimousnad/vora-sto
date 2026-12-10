-- VORA STO · Financeiro define o salário de cada pessoa direto no Financeiro:
--   agente com salário próprio (sem salário próprio, vale o salário padrão da regra dos agentes),
--   e o salário da ficha da equipe interna (definir_salario passa a aceitar o financeiro).
create table if not exists public.remuneracao_agente (
  agente_id uuid primary key references public.agentes(id) on delete cascade,
  salario numeric(12,2) check (salario is null or salario >= 0),
  atualizado_em timestamptz not null default now()
);
alter table public.remuneracao_agente enable row level security;
drop policy if exists ra_ger on public.remuneracao_agente;
create policy ra_ger on public.remuneracao_agente for all to authenticated using (public.edita_remuneracao()) with check (public.edita_remuneracao());
drop policy if exists ra_proprio on public.remuneracao_agente;
create policy ra_proprio on public.remuneracao_agente for select to authenticated using (public.sou_agente() and agente_id = public.meu_agente());
grant select, insert, update, delete on public.remuneracao_agente to authenticated;
drop trigger if exists log_rem on public.remuneracao_agente;
create trigger log_rem after insert or update or delete on public.remuneracao_agente for each row execute function public.registra_remuneracao();

create or replace function public.definir_salario(p_id uuid, p_valor numeric) returns void
language plpgsql security definer set search_path = public as $$
declare eq text;
begin
  select equipe_id into eq from funcionarios where id = p_id;
  if not found then raise exception 'Funcionário não encontrado.'; end if;
  if not (public.meu_perfil() in ('suporte', 'diretoria', 'financeiro') or (public.meu_perfil() = 'lider' and eq is not null and eq = public.minha_equipe())) then
    raise exception 'Sem permissão para editar o salário deste funcionário.';
  end if;
  if p_valor is not null and p_valor < 0 then raise exception 'Valor inválido.'; end if;
  update funcionarios set salario = p_valor where id = p_id;
end $$;
revoke all on function public.definir_salario(uuid, numeric) from public, anon;
grant execute on function public.definir_salario(uuid, numeric) to authenticated;

-- financeiro também cadastra e edita as fichas de Funcionários (dados, salário, férias, setores, links de admissão)
create or replace function public.gere_pessoas() returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(public.meu_perfil() in ('suporte', 'admin', 'financeiro'), false) $$;
