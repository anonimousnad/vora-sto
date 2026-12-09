-- VORA STO · Nome real só em Colaboradores (Funcionários).
-- As listas do Inventário (responsáveis e Códigos) mostravam o nome real de fichas sem conta nem avatar.
-- Agora mostram só o nome do sistema: agente, conta ou avatar. Ficha sem conta e sem avatar não aparece
-- nessas listas: ligue a ficha à conta (ou preencha o avatar) em Funcionários.
create or replace function public.inv_colaboradores() returns table (codigo text, nome text, equipe text, funcao text)
language sql stable security definer set search_path = public as $$
  with ag as (
    select a.codigo, a.nome, coalesce(e.nome, ee.nome, a.rotulo, 'Geral') as equipe,
           case a.papel when 'closer' then 'Closer' else 'Agente' end as funcao
      from agentes a left join equipes e on e.id = a.equipe_id left join equipes ee on ee.id = a.escopo_equipe_id
     where a.ativo and a.codigo is not null),
  pf as (
    select p.codigo, p.nome, coalesce(e.nome, '—') as equipe,
           case p.perfil when 'admin' then 'STO' when 'diretoria' then 'Diretoria' when 'financeiro' then 'Financeiro'
                         when 'suporte' then 'Suporte' when 'lider' then 'Head' when 'ti' then 'TI' end as funcao
      from perfis p left join liderancas l on l.id = p.lideranca_id left join equipes e on e.id = l.equipe_id
     where p.ativo and p.codigo is not null and p.codigo not in (select codigo from ag)),
  fu as (
    select f.codigo, trim(f.avatar) as nome, coalesce(e.nome, s.nome, '—') as equipe,
           coalesce(f.cargo, case when f.codigo like 'AG-%' then 'Agente' when f.codigo like 'CLO-%' then 'Closer' else coalesce(s.nome, 'Equipe interna') end) as funcao
      from funcionarios f left join setores s on s.id = f.setor_id left join equipes e on e.id = f.equipe_id
     where f.status <> 'desligado' and f.codigo is not null and f.agente_id is null and f.perfil_id is null
       and nullif(trim(f.avatar), '') is not null
       and f.codigo not in (select codigo from ag union select codigo from pf))
  select * from (select * from ag union all select * from pf union all select * from fu) x
   where public.inv_ve() order by split_part(x.codigo, '-', 1) <> 'AG', x.codigo
$$;

create or replace function public.colaboradores_codigos() returns table (origem text, id uuid, nome text, funcao text, equipe text, codigo text)
language sql stable security definer set search_path = public as $$
  select * from (
    select 'agente'::text, a.id, a.nome, case a.papel when 'closer' then 'Closer' else 'Agente' end, coalesce(e.nome, ee.nome, a.rotulo, 'Geral'), a.codigo
      from agentes a left join equipes e on e.id = a.equipe_id left join equipes ee on ee.id = a.escopo_equipe_id
     where a.ativo
    union all
    select 'perfil', p.id, p.nome, case p.perfil when 'admin' then 'STO' when 'diretoria' then 'Diretoria' when 'financeiro' then 'Financeiro'
                                     when 'suporte' then 'Suporte' when 'lider' then 'Head' when 'ti' then 'TI' end, coalesce(e.nome, '—'), p.codigo
      from perfis p left join liderancas l on l.id = p.lideranca_id left join equipes e on e.id = l.equipe_id
     where p.ativo and public.sigla_perfil(p.perfil) is not null
    union all
    select 'funcionario', f.id, trim(f.avatar), coalesce(f.cargo, s.nome, 'Equipe interna'), coalesce(e.nome, s.nome, '—'), f.codigo
      from funcionarios f left join setores s on s.id = f.setor_id left join equipes e on e.id = f.equipe_id
     where f.status <> 'desligado' and f.agente_id is null and f.perfil_id is null and nullif(trim(f.avatar), '') is not null
       and not exists (select 1 from perfis p where p.ativo and public.sigla_perfil(p.perfil) is not null and public.nome_chave(p.nome) = public.nome_chave(f.nome))
  ) x(origem, id, nome, funcao, equipe, codigo)
  where public.inv_ve()
  order by case x.funcao when 'Agente' then 0 when 'Closer' then 1 else 2 end, x.equipe, x.nome
$$;

