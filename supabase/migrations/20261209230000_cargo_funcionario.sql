-- VORA STO · Cargo na ficha do funcionário.
-- Até aqui o código saía do setor e do avatar: uma head do Operacional (Titanium) com avatar virava "AG".
-- Agora a ficha tem o cargo (Agente, Closer, Head, Suporte, STO, TI, Diretoria, Financeiro, Outro) e a sigla
-- do código vem dele. Trocar o cargo de quem tem código com outra sigla gera um código novo da sigla certa,
-- e os itens do inventário com a pessoa acompanham.
alter table public.funcionarios add column if not exists cargo text;
alter table public.funcionarios drop constraint if exists funcionarios_cargo_check;
alter table public.funcionarios add constraint funcionarios_cargo_check
  check (cargo is null or cargo in ('Agente', 'Closer', 'Head', 'Suporte', 'STO', 'TI', 'Diretoria', 'Financeiro', 'Outro'));

create or replace function public.sigla_cargo(c text) returns text language sql immutable as $$
  select case c when 'Agente' then 'AG' when 'Closer' then 'CLO' when 'Head' then 'HD' when 'Suporte' then 'SUP'
                when 'STO' then 'STO' when 'TI' then 'TI' when 'Diretoria' then 'DIR' when 'Financeiro' then 'FIN' end
$$;

-- quem está ligado a um agente: cargo pelo papel do agente
update public.funcionarios f set cargo = case a.papel when 'closer' then 'Closer' else 'Agente' end
  from public.agentes a where f.agente_id = a.id and f.cargo is null;

create or replace function public.codigo_funcionario() returns trigger language plpgsql security definer set search_path = public as $$
declare c text; sig text := public.sigla_cargo(new.cargo); velho text := case when tg_op = 'UPDATE' then old.codigo end;
begin
  if new.agente_id is not null then
    select codigo into c from agentes where id = new.agente_id;
    if c is not null then new.codigo := c; end if;
    return new;
  end if;
  -- cargo trocado e o código é de outra sigla: código novo da sigla certa (só com a numeração automática ligada)
  if tg_op = 'UPDATE' and new.cargo is distinct from old.cargo and sig is not null and new.codigo is not null
     and split_part(new.codigo, '-', 1) <> sig and public.codigo_auto() then
    new.codigo := public.novo_codigo_colaborador(sig);
  end if;
  if public.codigo_auto() then
    if new.codigo is null then
      select min(p.codigo) into c from perfis p where p.codigo is not null and p.ativo
         and public.nome_chave(p.nome) = public.nome_chave(new.nome) having count(*) = 1;
      new.codigo := c;
    end if;
    if new.codigo is null and new.status <> 'desligado'
       and (new.status = 'ativo' or nullif(trim(new.avatar), '') is not null) then
      new.codigo := public.novo_codigo_colaborador(coalesce(sig,
        case when nullif(trim(new.avatar), '') is not null and coalesce(public.sigla_setor(new.setor_id), 'HD') in ('HD', 'ADM') then 'AG'
             else public.sigla_setor(new.setor_id) end));
    end if;
  end if;
  -- os itens com a pessoa acompanham o código novo
  if velho is not null and new.codigo is distinct from velho then
    update inv_itens set responsavel = new.codigo where responsavel = velho;
  end if;
  return new;
end $$;
drop trigger if exists zz_func_codigo on public.funcionarios;
create trigger zz_func_codigo before insert or update of agente_id, status, codigo, avatar, setor_id, cargo on public.funcionarios
  for each row execute function public.codigo_funcionario();

-- a função mostrada nas listas vem do cargo da ficha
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
    select f.codigo, coalesce(nullif(trim(f.avatar), ''), f.nome) as nome, coalesce(e.nome, s.nome, '—') as equipe,
           coalesce(f.cargo, case when f.codigo like 'AG-%' then 'Agente' when f.codigo like 'CLO-%' then 'Closer' else coalesce(s.nome, 'Equipe interna') end) as funcao
      from funcionarios f left join setores s on s.id = f.setor_id left join equipes e on e.id = f.equipe_id
     where f.status <> 'desligado' and f.codigo is not null and f.agente_id is null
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
    select 'funcionario', f.id, coalesce(nullif(trim(f.avatar), ''), f.nome), coalesce(f.cargo, s.nome, 'Equipe interna'), coalesce(e.nome, s.nome, '—'), f.codigo
      from funcionarios f left join setores s on s.id = f.setor_id left join equipes e on e.id = f.equipe_id
     where f.status <> 'desligado' and f.agente_id is null
       and not exists (select 1 from perfis p where p.ativo and public.sigla_perfil(p.perfil) is not null and public.nome_chave(p.nome) = public.nome_chave(f.nome))
  ) x(origem, id, nome, funcao, equipe, codigo)
  where public.inv_ve()
  order by case x.funcao when 'Agente' then 0 when 'Closer' then 1 else 2 end, x.equipe, x.nome
$$;
