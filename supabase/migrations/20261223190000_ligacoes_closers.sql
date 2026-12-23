-- Ligações: closers também recebem (STO, diretoria e heads enviam). Para o closer a ligação não some depois de 7 dias.
create or replace function public.recebe_ligacao(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = p and ativo and perfil in ('admin', 'lider', 'diretoria', 'closer'))
      or exists (select 1 from perfis pf join agentes a on a.id = pf.agente_id where pf.id = p and pf.ativo and pf.perfil = 'agente'
                 and (public.is_admin() or public.meu_perfil() = 'diretoria' or (public.meu_perfil() = 'lider' and a.equipe_id = public.minha_equipe())));
$$;

create or replace function public.destinatarios_ligacao() returns table (id uuid, nome text, perfil text, equipe text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(trim(p.avatar), ''), l.nome, p.nome), p.perfil, e.nome
    from perfis p left join liderancas l on l.id = p.lideranca_id left join equipes e on e.id = l.equipe_id
   where p.ativo and p.perfil in ('admin', 'lider', 'diretoria') and p.id <> auth.uid() and public.meu_perfil() in ('admin', 'lider', 'diretoria')
  union all
  select p.id, coalesce(a.nome, nullif(trim(p.avatar), ''), p.nome), 'closer', coalesce(e.nome, 'Geral')
    from perfis p left join agentes a on a.id = p.agente_id left join equipes e on e.id = a.escopo_equipe_id
   where p.ativo and p.perfil = 'closer' and p.id <> auth.uid() and public.meu_perfil() in ('admin', 'lider', 'diretoria')
  union all
  select p.id, a.nome, 'agente', e.nome
    from perfis p join agentes a on a.id = p.agente_id left join equipes e on e.id = a.equipe_id
   where p.ativo and p.perfil = 'agente' and a.ativo
     and (public.is_admin() or public.meu_perfil() = 'diretoria' or (public.meu_perfil() = 'lider' and a.equipe_id = public.minha_equipe()))
  order by 3, 2;
$$;
