-- VORA STO · "Meu ponto" também para os heads e para o STO: batem ponto e aparecem na gestão do ponto.
create or replace function public.bate_ponto() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('agente', 'closer', 'suporte', 'ti', 'lider', 'admin'), false) $$;

create or replace function public.ponto_pessoas() returns table(id uuid, nome text, perfil text, equipe text, agente_id uuid, conta boolean)
language sql stable security definer set search_path = public as $$
  select x.id, x.nome, x.perfil, x.equipe, x.agente_id, x.conta from (
    select p.id, coalesce(a.nome, l.nome, nullif(trim(p.avatar), ''), p.nome) as nome, p.perfil,
           coalesce(e.nome, ee.nome, el.nome, case p.perfil when 'suporte' then 'Suporte' when 'ti' then 'TI' when 'admin' then 'STO' else 'Geral' end) as equipe, p.agente_id, true as conta,
           coalesce(a.equipe_id, a.escopo_equipe_id, l.equipe_id) as eq
      from perfis p left join agentes a on a.id = p.agente_id left join liderancas l on l.id = p.lideranca_id
           left join equipes e on e.id = a.equipe_id left join equipes ee on ee.id = a.escopo_equipe_id left join equipes el on el.id = l.equipe_id
     where p.ativo and p.perfil in ('agente', 'closer', 'suporte', 'ti', 'lider', 'admin')
    union all
    select a.id, a.nome, a.papel, coalesce(e.nome, ee.nome, a.rotulo, 'Geral'), a.id, false, coalesce(a.equipe_id, a.escopo_equipe_id)
      from agentes a left join equipes e on e.id = a.equipe_id left join equipes ee on ee.id = a.escopo_equipe_id
     where a.ativo and not exists (select 1 from perfis p where p.agente_id = a.id and p.ativo)
  ) x
  where public.ve_ponto() or (public.meu_perfil() = 'lider' and public.minha_equipe() is not null and x.eq = public.minha_equipe())
  order by case x.perfil when 'agente' then 0 when 'closer' then 1 when 'lider' then 2 else 3 end, x.equipe, x.nome $$;
