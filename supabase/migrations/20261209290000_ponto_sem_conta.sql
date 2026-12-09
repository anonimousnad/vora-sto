-- VORA STO · Ponto: atestados e faltas também para quem ainda não bate ponto no sistema.
-- O suporte registra atestado, falta, férias etc. para qualquer agente ou closer ativo, mesmo sem conta de acesso
-- e sem nenhuma batida no mês. Para quem não tem conta, a falta só existe quando é lançada à mão.
alter table public.ponto_justificativas add column if not exists agente_id uuid references public.agentes(id) on delete cascade;
alter table public.ponto_justificativas drop constraint if exists ponto_just_um_dono;
alter table public.ponto_justificativas add constraint ponto_just_um_dono check (perfil_id is null or agente_id is null);

-- pessoas do ponto: quem bate (contas) e agentes/closers ativos sem conta
drop function if exists public.ponto_pessoas();
create or replace function public.ponto_pessoas() returns table (id uuid, nome text, perfil text, equipe text, agente_id uuid, conta boolean)
language sql stable security definer set search_path = public as $$
  select * from (
    select p.id, coalesce(a.nome, nullif(trim(p.avatar), ''), p.nome) as nome, p.perfil,
           coalesce(e.nome, ee.nome, case p.perfil when 'suporte' then 'Suporte' when 'ti' then 'TI' else 'Geral' end) as equipe, p.agente_id, true as conta
      from perfis p left join agentes a on a.id = p.agente_id
           left join equipes e on e.id = a.equipe_id left join equipes ee on ee.id = a.escopo_equipe_id
     where p.ativo and p.perfil in ('agente', 'closer', 'suporte', 'ti')
    union all
    select a.id, a.nome, a.papel, coalesce(e.nome, ee.nome, a.rotulo, 'Geral'), a.id, false
      from agentes a left join equipes e on e.id = a.equipe_id left join equipes ee on ee.id = a.escopo_equipe_id
     where a.ativo and not exists (select 1 from perfis p where p.agente_id = a.id and p.ativo)
  ) x
  where public.ve_ponto()
  order by case x.perfil when 'agente' then 0 when 'closer' then 1 else 2 end, x.equipe, x.nome
$$;
grant execute on function public.ponto_pessoas() to authenticated;

drop policy if exists pj_ver on public.ponto_justificativas;
create policy pj_ver on public.ponto_justificativas for select to authenticated
  using ((perfil_id is null and agente_id is null) or perfil_id = auth.uid() or agente_id = public.meu_agente() or public.ve_ponto() or public.tem_acesso());

-- o STO também acompanha e gerencia o ponto (sem bater ponto)
create or replace function public.gere_ponto() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('suporte', 'admin'), false) $$;
create or replace function public.ve_ponto() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('suporte', 'diretoria', 'admin'), false) $$;
