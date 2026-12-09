-- VORA STO · Códigos de colaborador definidos à mão (por enquanto) e inventário visível para o STO.
-- · A numeração automática fica desligada (configuração codigo_automatico = false). Ligar depois:
--     update configuracoes set valor = 'true' where chave = 'codigo_automatico';
-- · Quem define os códigos: STO, financeiro (e TI, quando tiver perfil), em Inventário → Códigos.
-- · Ficha de Funcionários ligada a um agente continua usando o código do agente.
-- · Trocar o código de alguém troca também o responsável e o código dos itens que estão com essa pessoa.

insert into public.configuracoes (chave, valor) values ('codigo_automatico', 'false'::jsonb) on conflict (chave) do nothing;
create or replace function public.codigo_auto() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select valor = 'true'::jsonb from configuracoes where chave = 'codigo_automatico'), false) $$;

create or replace function public.codigo_agente_novo() returns trigger language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if new.codigo is null and new.ativo and public.codigo_auto() then
    select min(f.codigo) into c from funcionarios f
     where f.agente_id is null and f.codigo is not null and f.status <> 'desligado'
       and public.nome_chave(new.nome) in (public.nome_chave(f.avatar), public.nome_chave(f.nome))
       and not exists (select 1 from agentes a where a.codigo = f.codigo)
    having count(*) = 1;
    new.codigo := coalesce(c, public.novo_codigo_colaborador(case when new.papel = 'closer' then 'CLO' else 'AG' end));
  end if;
  return new;
end $$;

create or replace function public.codigo_funcionario() returns trigger language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if new.agente_id is not null then
    select codigo into c from agentes where id = new.agente_id;
    if c is not null then new.codigo := c; end if;
  end if;
  if not public.codigo_auto() then return new; end if;
  if new.codigo is null and new.agente_id is null then
    select min(p.codigo) into c from perfis p where p.codigo is not null and p.ativo
       and public.nome_chave(p.nome) = public.nome_chave(new.nome) having count(*) = 1;
    new.codigo := c;
  end if;
  if new.codigo is null and new.agente_id is null and new.status <> 'desligado'
     and (new.status = 'ativo' or nullif(trim(new.avatar), '') is not null) then
    new.codigo := public.novo_codigo_colaborador(
      case when nullif(trim(new.avatar), '') is not null and coalesce(public.sigla_setor(new.setor_id), 'HD') in ('HD', 'ADM') then 'AG'
           else public.sigla_setor(new.setor_id) end);
  end if;
  return new;
end $$;

create or replace function public.codigo_perfil() returns trigger language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if new.codigo is null and new.ativo and public.sigla_perfil(new.perfil) is not null and public.codigo_auto() then
    select min(f.codigo) into c from funcionarios f
     where f.agente_id is null and f.codigo is not null and f.status <> 'desligado'
       and public.nome_chave(f.nome) = public.nome_chave(new.nome)
       and not exists (select 1 from perfis x where x.codigo = f.codigo and x.id <> new.id)
    having count(*) = 1;
    new.codigo := coalesce(c, public.novo_codigo_colaborador(public.sigla_perfil(new.perfil)));
  end if;
  return new;
end $$;

create or replace function public.define_codigos() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('admin', 'financeiro', 'ti'), false) $$;
grant execute on function public.define_codigos() to authenticated;

-- inventário: o STO também consulta
create or replace function public.inv_ve() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('financeiro', 'ti', 'diretoria', 'suporte', 'lider', 'admin'), false) $$;

-- todos que podem ter código (com ou sem), para definir à mão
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
    select 'funcionario', f.id, coalesce(nullif(trim(f.avatar), ''), f.nome), coalesce(s.nome, 'Equipe interna'), coalesce(e.nome, s.nome, '—'), f.codigo
      from funcionarios f left join setores s on s.id = f.setor_id left join equipes e on e.id = f.equipe_id
     where f.status <> 'desligado' and f.agente_id is null
       and not exists (select 1 from perfis p where p.ativo and public.sigla_perfil(p.perfil) is not null and public.nome_chave(p.nome) = public.nome_chave(f.nome))
  ) x(origem, id, nome, funcao, equipe, codigo)
  where public.inv_ve()
  order by case x.funcao when 'Agente' then 0 when 'Closer' then 1 else 2 end, x.equipe, x.nome
$$;
grant execute on function public.colaboradores_codigos() to authenticated;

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
                 and not (p_origem = 'agente' and agente_id = p_id))) then
    raise exception 'O código % já é de outra pessoa.', novo;
  end if;
  if p_origem = 'agente' then
    update agentes set codigo = novo where id = p_id;
    update funcionarios set codigo = novo where agente_id = p_id;
  elsif p_origem = 'perfil' then update perfis set codigo = novo where id = p_id;
  else update funcionarios set codigo = novo where id = p_id;
  end if;
  -- os itens que estão com a pessoa acompanham o novo código
  if velho is not null and velho is distinct from novo then
    update inv_itens set responsavel = novo where responsavel = velho;
  end if;
  return novo;
end $$;
grant execute on function public.definir_codigo(text, uuid, text) to authenticated;
