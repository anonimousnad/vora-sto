-- VORA STO · Ficha de Funcionários ligada à conta do sistema.
-- O suporte cadastra os dados reais (nome completo, CPF…) de quem já tem conta (STO, diretoria, financeiro,
-- suporte, heads). Sem ligação, a pessoa aparecia duas vezes no Inventário: pela conta e pela ficha, com o nome real.
-- Agora a ficha tem perfil_id (a conta): ligada sozinha quando o nome ou o avatar da ficha bate com o nome da conta,
-- ou escolhida à mão na ficha ("Conta no sistema"). Ligada, a ficha usa o código da conta e some das listas,
-- onde a pessoa aparece uma vez só, com o nome do sistema.
alter table public.funcionarios add column if not exists perfil_id uuid references public.perfis(id) on delete set null;
create unique index if not exists funcionarios_perfil on public.funcionarios (perfil_id) where perfil_id is not null;

create or replace function public.achar_conta_da_ficha(p_nome text, p_avatar text) returns uuid
language sql stable security definer set search_path = public as $$
  select min(p.id::text)::uuid from perfis p
   where p.ativo and public.sigla_perfil(p.perfil) is not null
     and public.nome_chave(p.nome) in (public.nome_chave(p_nome), public.nome_chave(coalesce(p_avatar, '')))
     and not exists (select 1 from funcionarios f where f.perfil_id = p.id)
  having count(*) = 1
$$;

create or replace function public.ligar_ficha_conta() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.perfil_id is null and new.agente_id is null then new.perfil_id := public.achar_conta_da_ficha(new.nome, new.avatar); end if;
  return new;
end $$;
drop trigger if exists ligar_conta on public.funcionarios;
create trigger ligar_conta before insert or update of nome, avatar, perfil_id on public.funcionarios for each row execute function public.ligar_ficha_conta();

-- código: agente ligado → código do agente; conta ligada → código da conta (se a conta não tiver, recebe o da ficha)
create or replace function public.codigo_funcionario() returns trigger language plpgsql security definer set search_path = public as $$
declare c text; p perfis; sig text := public.sigla_cargo(new.cargo); velho text := case when tg_op = 'UPDATE' then old.codigo end;
begin
  if new.agente_id is not null then
    select codigo into c from agentes where id = new.agente_id;
    if c is not null then new.codigo := c; end if;
  elsif new.perfil_id is not null then
    select * into p from perfis where id = new.perfil_id;
    if p.codigo is null and new.codigo is not null then
      update perfis set codigo = new.codigo where id = p.id; p.codigo := new.codigo;
    elsif p.codigo is null and public.codigo_auto() and public.sigla_perfil(p.perfil) is not null then
      p.codigo := public.novo_codigo_colaborador(public.sigla_perfil(p.perfil));
      update perfis set codigo = p.codigo where id = p.id;
    end if;
    if p.codigo is not null then new.codigo := p.codigo; end if;
  else
    if tg_op = 'UPDATE' and new.cargo is distinct from old.cargo and sig is not null and new.codigo is not null
       and split_part(new.codigo, '-', 1) <> sig and public.codigo_auto() then
      new.codigo := public.novo_codigo_colaborador(sig);
    end if;
    if public.codigo_auto() and new.codigo is null and new.status <> 'desligado'
       and (new.status = 'ativo' or nullif(trim(new.avatar), '') is not null) then
      new.codigo := public.novo_codigo_colaborador(coalesce(sig,
        case when nullif(trim(new.avatar), '') is not null and coalesce(public.sigla_setor(new.setor_id), 'HD') in ('HD', 'ADM') then 'AG'
             else public.sigla_setor(new.setor_id) end));
    end if;
  end if;
  -- os itens que estavam com o código antigo da ficha passam para o código novo
  if velho is not null and new.codigo is distinct from velho then
    update inv_itens set responsavel = new.codigo where responsavel = velho;
  end if;
  return new;
end $$;
drop trigger if exists zz_func_codigo on public.funcionarios;
create trigger zz_func_codigo before insert or update of agente_id, perfil_id, status, codigo, avatar, setor_id, cargo on public.funcionarios
  for each row execute function public.codigo_funcionario();

-- contas que a ficha pode ligar (para o suporte escolher na ficha)
create or replace function public.contas_para_ficha() returns table (id uuid, nome text, perfil text, funcao text, ligada_a uuid)
language sql stable security definer set search_path = public as $$
  select p.id, p.nome, p.perfil,
         case p.perfil when 'admin' then 'STO' when 'diretoria' then 'Diretoria' when 'financeiro' then 'Financeiro'
                       when 'suporte' then 'Suporte' when 'lider' then 'Head' when 'ti' then 'TI' end,
         (select f.id from funcionarios f where f.perfil_id = p.id)
    from perfis p
   where (public.gere_pessoas() or public.meu_perfil() in ('admin', 'diretoria')) and p.ativo and public.sigla_perfil(p.perfil) is not null
   order by p.nome
$$;
grant execute on function public.contas_para_ficha() to authenticated;

-- fichas já cadastradas: liga as que batem pelo nome ou avatar e unifica o código
update public.funcionarios f set perfil_id = public.achar_conta_da_ficha(f.nome, f.avatar)
 where f.perfil_id is null and f.agente_id is null and public.achar_conta_da_ficha(f.nome, f.avatar) is not null;

-- listas: ficha ligada a agente ou a conta não aparece de novo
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
     where f.status <> 'desligado' and f.codigo is not null and f.agente_id is null and f.perfil_id is null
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
     where f.status <> 'desligado' and f.agente_id is null and f.perfil_id is null
       and not exists (select 1 from perfis p where p.ativo and public.sigla_perfil(p.perfil) is not null and public.nome_chave(p.nome) = public.nome_chave(f.nome))
  ) x(origem, id, nome, funcao, equipe, codigo)
  where public.inv_ve()
  order by case x.funcao when 'Agente' then 0 when 'Closer' then 1 else 2 end, x.equipe, x.nome
$$;

-- definir código à mão numa conta: a ficha ligada acompanha
create or replace function public.definir_codigo(p_origem text, p_id uuid, p_codigo text) returns text
language plpgsql security definer set search_path = public as $$
declare novo text := nullif(upper(regexp_replace(coalesce(p_codigo, ''), '\s', '', 'g')), ''); velho text;
begin
  if not public.define_codigos() then raise exception 'Sem permissão para definir códigos.'; end if;
  if novo is not null and novo !~ '^[A-Z]{2,4}-\d{1,4}$' then raise exception 'Use o formato SIGLA-000 (ex.: AG-001, SUP-002, STO-020).'; end if;
  if p_origem = 'agente' then select codigo into velho from agentes where id = p_id;
  elsif p_origem = 'perfil' then select codigo into velho from perfis where id = p_id;
  elsif p_origem = 'funcionario' then select codigo into velho from funcionarios where id = p_id;
  else raise exception 'Origem inválida.'; end if;
  if novo is not null and (
       exists (select 1 from agentes where codigo = novo and not (p_origem = 'agente' and id = p_id))
    or exists (select 1 from perfis where codigo = novo and not (p_origem = 'perfil' and id = p_id))
    or exists (select 1 from funcionarios where codigo = novo and not (p_origem = 'funcionario' and id = p_id)
                 and not (p_origem = 'agente' and agente_id = p_id) and not (p_origem = 'perfil' and perfil_id = p_id))) then
    raise exception 'O código % já é de outra pessoa.', novo;
  end if;
  if p_origem = 'agente' then
    update agentes set codigo = novo where id = p_id;
    update funcionarios set codigo = novo where agente_id = p_id;
  elsif p_origem = 'perfil' then
    update perfis set codigo = novo where id = p_id;
    update funcionarios set codigo = novo where perfil_id = p_id;
  else update funcionarios set codigo = novo where id = p_id;
  end if;
  if velho is not null and velho is distinct from novo then
    update inv_itens set responsavel = novo where responsavel = velho;
  end if;
  return novo;
end $$;
