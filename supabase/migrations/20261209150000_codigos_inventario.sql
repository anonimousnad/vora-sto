-- VORA STO · Códigos de colaborador pela sigla do cargo (AG-001, SUP-001…) e inventário simples (perfil financeiro, que hoje cuida da TI).
--
-- Códigos: agentes (AG) e closers (CLO) ativos recebem um código único e permanente, por equipe e ordem.
-- Novos agentes recebem o próximo da sigla. A ficha em Funcionários usa o código do agente ligado a ela; quem não é
-- agente (suporte, diretoria…) recebe um código próprio quando a ficha fica ativa.
--
-- Inventário: código <PREFIXO>-<0000> por categoria, responsável (código do colaborador) ou local, situação e
-- observações. Toda mudança de responsável, local ou situação vira uma linha de histórico, sem trabalho extra.
-- O financeiro (e a TI, quando tiver perfil) cadastra e edita; suporte, diretoria e heads consultam.

-- ---------- códigos de colaborador ----------
-- sigla do cargo + número próprio de cada sigla: AG-001 (agente), CLO-001 (closer), SUP-001 (suporte), STO-001,
-- TI-001, DIR-001 (diretoria), FIN-001 (financeiro), HD-001 (head / operacional sem ser agente)
alter table public.agentes add column if not exists codigo text;
alter table public.funcionarios add column if not exists codigo text;
alter table public.perfis add column if not exists codigo text;
create unique index if not exists agentes_codigo on public.agentes (codigo) where codigo is not null;

create or replace function public.sigla_setor(p_setor uuid) returns text language sql stable security definer set search_path = public as $$
  select case public.nome_chave(coalesce(s.nome, ''))
           when 'SUPORTE' then 'SUP' when 'STO' then 'STO' when 'TI' then 'TI' when 'DIRETORIA' then 'DIR'
           when 'FINANCEIRO' then 'FIN' when 'OPERACIONAL' then 'HD' when '' then 'ADM'
           else left(regexp_replace(public.nome_chave(s.nome), '[^A-Z]', '', 'g'), 3) end
  from (select 1) x left join setores s on s.id = p_setor
$$;

create or replace function public.novo_codigo_colaborador(p_sigla text) returns text language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  perform pg_advisory_xact_lock(hashtext('codigo_colab_' || p_sigla));
  select coalesce(max(substring(c from '(\d+)$')::int), 0) + 1 into n
    from (select codigo c from agentes union all select codigo from funcionarios union all select codigo from perfis) x where c like p_sigla || '-%';
  return p_sigla || '-' || lpad(n::text, 3, '0');
end $$;

-- refaz quem recebeu o padrão antigo (COL-0000), se a versão anterior desta atualização já tiver rodado
drop trigger if exists func_codigo on public.funcionarios;
drop trigger if exists zz_func_codigo on public.funcionarios;
drop trigger if exists agente_codigo on public.agentes;
update public.funcionarios set codigo = null where codigo like 'COL-%';
update public.agentes set codigo = null where codigo like 'COL-%';
drop function if exists public.novo_codigo_colaborador();
drop sequence if exists public.seq_colaborador;

do $$
declare r record;
begin
  for r in select a.id, a.papel from public.agentes a left join public.equipes e on e.id = a.equipe_id
            where a.codigo is null and a.ativo
            order by (a.papel = 'closer'), e.ordem nulls last, a.ordem, a.nome loop
    update public.agentes set codigo = public.novo_codigo_colaborador(case when r.papel = 'closer' then 'CLO' else 'AG' end) where id = r.id;
  end loop;
end $$;

-- agente novo: se a ficha dele em Funcionários (pelo avatar ou nome) já ganhou código, usa o mesmo
create or replace function public.codigo_agente_novo() returns trigger language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if new.codigo is null and new.ativo then
    select min(f.codigo) into c from funcionarios f
     where f.agente_id is null and f.codigo is not null and f.status <> 'desligado'
       and public.nome_chave(new.nome) in (public.nome_chave(f.avatar), public.nome_chave(f.nome))
       and not exists (select 1 from agentes a where a.codigo = f.codigo)
    having count(*) = 1;
    new.codigo := coalesce(c, public.novo_codigo_colaborador(case when new.papel = 'closer' then 'CLO' else 'AG' end));
  end if;
  return new;
end $$;
drop trigger if exists agente_codigo on public.agentes;
create trigger agente_codigo before insert or update of ativo on public.agentes for each row execute function public.codigo_agente_novo();

create or replace function public.codigo_funcionario() returns trigger language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if new.agente_id is not null then
    select codigo into c from agentes where id = new.agente_id;
    if c is not null then new.codigo := c; end if;
  end if;
  -- quem tem conta no sistema (STO, diretoria, suporte…) com o mesmo nome usa o código da conta
  if new.codigo is null and new.agente_id is null then
    select min(p.codigo) into c from perfis p where p.codigo is not null and p.ativo
       and public.nome_chave(p.nome) = public.nome_chave(new.nome) having count(*) = 1;
    new.codigo := c;
  end if;
  -- cadastrado com avatar (agente) ou ativo: já ganha código e entra na lista do inventário
  if new.codigo is null and new.agente_id is null and new.status <> 'desligado'
     and (new.status = 'ativo' or nullif(trim(new.avatar), '') is not null) then
    new.codigo := public.novo_codigo_colaborador(
      case when nullif(trim(new.avatar), '') is not null and coalesce(public.sigla_setor(new.setor_id), 'HD') in ('HD', 'ADM') then 'AG'
           else public.sigla_setor(new.setor_id) end);
  end if;
  return new;
end $$;
-- "zz_" para rodar depois da ligação automática ficha ↔ agente (ligar_agente), que também é before
drop trigger if exists func_codigo on public.funcionarios;
drop trigger if exists zz_func_codigo on public.funcionarios;
create trigger zz_func_codigo before insert or update of agente_id, status, codigo, avatar, setor_id on public.funcionarios for each row execute function public.codigo_funcionario();
update public.funcionarios f set codigo = a.codigo from public.agentes a where f.agente_id = a.id and a.codigo is not null and f.codigo is distinct from a.codigo;
do $$
declare r record;
begin
  for r in select id from public.funcionarios where codigo is null and agente_id is null and status <> 'desligado'
            and (status = 'ativo' or nullif(trim(avatar), '') is not null) order by admissao nulls last, nome loop
    update public.funcionarios set codigo = null where id = r.id;   -- o gatilho atribui
  end loop;
end $$;

-- contas que não são agente (STO, diretoria, financeiro, suporte, heads, TI) também têm equipamentos
create or replace function public.sigla_perfil(p text) returns text language sql immutable as $$
  select case p when 'admin' then 'STO' when 'diretoria' then 'DIR' when 'financeiro' then 'FIN' when 'suporte' then 'SUP'
                when 'lider' then 'HD' when 'ti' then 'TI' end
$$;
create or replace function public.codigo_perfil() returns trigger language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if new.codigo is null and new.ativo and public.sigla_perfil(new.perfil) is not null then
    select min(f.codigo) into c from funcionarios f
     where f.agente_id is null and f.codigo is not null and f.status <> 'desligado'
       and public.nome_chave(f.nome) = public.nome_chave(new.nome)
       and not exists (select 1 from perfis x where x.codigo = f.codigo and x.id <> new.id)
    having count(*) = 1;
    new.codigo := coalesce(c, public.novo_codigo_colaborador(public.sigla_perfil(new.perfil)));
  end if;
  return new;
end $$;
drop trigger if exists perfil_codigo on public.perfis;
update public.perfis set codigo = null where codigo like 'COL-%';
do $$
declare r record;
begin
  for r in select id from public.perfis where codigo is null and ativo and public.sigla_perfil(perfil) is not null order by criado_em, nome loop
    update public.perfis set codigo = null where id = r.id;
  end loop;
end $$;
create trigger perfil_codigo before insert or update of perfil, ativo, codigo, nome on public.perfis for each row execute function public.codigo_perfil();
do $$
declare r record;
begin
  for r in select id from public.perfis where codigo is null and ativo and public.sigla_perfil(perfil) is not null order by criado_em, nome loop
    update public.perfis set codigo = null where id = r.id;
  end loop;
end $$;

-- ---------- inventário ----------
create or replace function public.inv_gere() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('financeiro', 'ti'), false) $$;
create or replace function public.inv_ve() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('financeiro', 'ti', 'diretoria', 'suporte', 'lider'), false) $$;
grant execute on function public.inv_gere() to authenticated;
grant execute on function public.inv_ve() to authenticated;

create table if not exists public.inv_categorias (
  prefixo text primary key check (prefixo ~ '^[A-Z]{2,3}$'),
  nome text not null unique,
  ordem int not null default 0
);
insert into public.inv_categorias (prefixo, nome, ordem) values
  ('CP', 'Computador (desktop)', 1), ('NB', 'Notebook', 2), ('MN', 'Monitor', 3), ('HS', 'Headset / fone', 4), ('MS', 'Mouse', 5),
  ('TC', 'Teclado', 6), ('WC', 'Webcam', 7), ('CR', 'Carregador / fonte', 8), ('AD', 'Adaptador / cabo', 9), ('CL', 'Celular corporativo', 10),
  ('LN', 'Chip / linha', 11), ('IM', 'Impressora', 12), ('TV', 'Televisor', 13), ('AC', 'Ar-condicionado', 14), ('BB', 'Bebedouro', 15),
  ('EN', 'Nobreak / estabilizador', 16), ('RD', 'Rede (roteador, switch)', 17), ('ME', 'Mesa', 18), ('CD', 'Cadeira', 19),
  ('AR', 'Armário / gaveteiro', 20), ('EL', 'Eletrodoméstico', 21), ('OU', 'Outros', 22)
on conflict (prefixo) do nothing;

create table if not exists public.inv_locais (
  nome text primary key,
  ordem int not null default 0
);
insert into public.inv_locais (nome, ordem) values
  ('Sala de operação', 1), ('Sala do suporte', 2), ('Sala do STO', 3), ('Diretoria', 4), ('Sala de reunião', 5),
  ('Recepção', 6), ('Copa', 7), ('Estoque de TI', 8)
on conflict (nome) do nothing;

create table if not exists public.inv_itens (
  id uuid primary key default gen_random_uuid(),
  codigo text unique,
  prefixo text not null references public.inv_categorias(prefixo),
  descricao text not null,
  marca_modelo text,
  serie text,
  situacao text not null default 'Em estoque' check (situacao in ('Em uso', 'Em estoque', 'Em manutenção', 'Baixado')),
  responsavel text,            -- código do colaborador (AG-001, SUP-001…)
  local text,
  obs text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists inv_itens_resp on public.inv_itens (responsavel);

create table if not exists public.inv_historico (
  id bigserial primary key,
  item_id uuid not null references public.inv_itens(id) on delete cascade,
  em timestamptz not null default now(),
  por text,
  o_que text not null
);
create index if not exists inv_hist_item on public.inv_historico (item_id, em desc);

-- código do item: <PREFIXO>-<próximo número da categoria>, nunca reaproveitado
create or replace function public.inv_codigo() returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  new.atualizado_em := now();
  if tg_op = 'INSERT' and (new.codigo is null or trim(new.codigo) = '') then
    perform pg_advisory_xact_lock(hashtext('inv_codigo_' || new.prefixo));
    select coalesce(max(substring(codigo from '(\d+)$')::int), 0) + 1 into n from inv_itens where codigo like new.prefixo || '-%';
    new.codigo := new.prefixo || '-' || lpad(n::text, 4, '0');
  else
    new.codigo := upper(trim(new.codigo));
  end if;
  return new;
end $$;
drop trigger if exists inv_item_codigo on public.inv_itens;
create trigger inv_item_codigo before insert or update on public.inv_itens for each row execute function public.inv_codigo();

create or replace function public.inv_registra() returns trigger language plpgsql security definer set search_path = public as $$
declare quem text; partes text[] := '{}';
begin
  select nome into quem from perfis where id = auth.uid();
  if tg_op = 'INSERT' then
    partes := array['Cadastrado · ' || new.situacao || coalesce(' · ' || new.responsavel, '') || coalesce(' · ' || new.local, '')];
  else
    if new.situacao is distinct from old.situacao then partes := partes || ('Situação: ' || coalesce(old.situacao, '—') || ' → ' || new.situacao); end if;
    if new.responsavel is distinct from old.responsavel then partes := partes || ('Responsável: ' || coalesce(old.responsavel, '—') || ' → ' || coalesce(new.responsavel, '—')); end if;
    if new.local is distinct from old.local then partes := partes || ('Local: ' || coalesce(old.local, '—') || ' → ' || coalesce(new.local, '—')); end if;
  end if;
  if array_length(partes, 1) > 0 then
    insert into inv_historico (item_id, por, o_que) values (new.id, quem, array_to_string(partes, ' · '));
  end if;
  return null;
end $$;
drop trigger if exists inv_item_hist on public.inv_itens;
create trigger inv_item_hist after insert or update on public.inv_itens for each row execute function public.inv_registra();

-- colaboradores para o inventário: só código, nome, equipe e função (sem dados pessoais)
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
           case when f.codigo like 'AG-%' then 'Agente' when f.codigo like 'CLO-%' then 'Closer' else coalesce(s.nome, 'Equipe interna') end as funcao
      from funcionarios f left join setores s on s.id = f.setor_id left join equipes e on e.id = f.equipe_id
     where f.status <> 'desligado' and f.codigo is not null and f.agente_id is null
       and f.codigo not in (select codigo from ag union select codigo from pf))
  select * from (select * from ag union all select * from pf union all select * from fu) x
   where public.inv_ve() order by split_part(x.codigo, '-', 1) <> 'AG', x.codigo
$$;
grant execute on function public.inv_colaboradores() to authenticated;

alter table public.inv_categorias enable row level security;
alter table public.inv_locais enable row level security;
alter table public.inv_itens enable row level security;
alter table public.inv_historico enable row level security;
do $$
declare t text;
begin
  foreach t in array array['inv_categorias', 'inv_locais', 'inv_itens', 'inv_historico'] loop
    execute format('drop policy if exists inv_ver on public.%I', t);
    execute format('create policy inv_ver on public.%I for select to authenticated using (public.inv_ve())', t);
    execute format('drop policy if exists inv_ger on public.%I', t);
    execute format('create policy inv_ger on public.%I for all to authenticated using (public.inv_gere()) with check (public.inv_gere())', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
grant usage on sequence public.inv_historico_id_seq to authenticated;
