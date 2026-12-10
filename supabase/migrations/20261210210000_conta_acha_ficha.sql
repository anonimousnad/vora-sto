-- VORA STO · Conta nova encontra a ficha que já existe: "joão victor" = "João Victor" (sem diferença de maiúsculas e acentos),
--   pelo nome real ou pelo nome no sistema (avatar) da ficha. A conta herda o código da ficha (a etiqueta do inventário não muda)
--   e a ficha passa a ficar ligada à conta, sem criar outra pessoa no inventário.

-- código da conta nova: se houver uma ficha com o mesmo nome (real ou avatar), usa o código dela
create or replace function public.codigo_perfil() returns trigger language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if new.codigo is null and new.ativo and public.sigla_perfil(new.perfil) is not null and public.codigo_auto() then
    select min(f.codigo) into c from funcionarios f
     where f.agente_id is null and f.codigo is not null and f.status <> 'desligado' and (f.perfil_id is null or f.perfil_id = new.id)
       and (public.nome_chave(new.nome) in (public.nome_chave(f.nome), public.nome_chave(f.avatar))
            or (nullif(trim(new.avatar), '') is not null and public.nome_chave(new.avatar) in (public.nome_chave(f.nome), public.nome_chave(f.avatar))))
       and not exists (select 1 from perfis x where x.codigo = f.codigo and x.id <> new.id)
    having count(*) = 1;
    new.codigo := coalesce(c, public.novo_codigo_colaborador(public.sigla_perfil(new.perfil)));
  end if;
  return new;
end $$;

-- depois de criar (ou renomear) a conta: liga a ficha de mesmo nome que ainda não tem conta
create or replace function public.ligar_conta_na_ficha() returns trigger language plpgsql security definer set search_path = public as $$
declare fid uuid; av text;
begin
  if not new.ativo or new.agente_id is not null or public.sigla_perfil(new.perfil) is null then return new; end if;
  if exists (select 1 from funcionarios where perfil_id = new.id) then return new; end if;
  select min(f.id::text)::uuid, min(f.avatar) into fid, av from funcionarios f
   where f.status <> 'desligado' and f.perfil_id is null and f.agente_id is null
     and (public.nome_chave(new.nome) in (public.nome_chave(f.nome), public.nome_chave(f.avatar))
          or (nullif(trim(new.avatar), '') is not null and public.nome_chave(new.avatar) in (public.nome_chave(f.nome), public.nome_chave(f.avatar))))
  having count(*) = 1;
  if fid is null then return new; end if;
  update funcionarios set perfil_id = new.id where id = fid;
  -- a conta passa a mostrar o nome no sistema da ficha (ex.: "João Victor" no lugar de "joão victor")
  if nullif(trim(new.avatar), '') is null and nullif(trim(av), '') is not null then update perfis set avatar = trim(av) where id = new.id; end if;
  return new;
end $$;
drop trigger if exists ligar_conta_na_ficha on public.perfis;
create trigger ligar_conta_na_ficha after insert or update of nome, avatar, ativo on public.perfis
  for each row execute function public.ligar_conta_na_ficha();

-- a ficha sem conta some da lista de códigos quando já existe uma conta com o mesmo nome (real ou no sistema)
create or replace function public.colaboradores_codigos() returns table (origem text, id uuid, nome text, funcao text, equipe text, codigo text)
language sql stable security definer set search_path = public as $$
  select * from (
    select 'agente'::text, a.id, a.nome, case a.papel when 'closer' then 'Closer' else 'Agente' end, coalesce(e.nome, ee.nome, a.rotulo, 'Geral'), a.codigo
      from agentes a left join equipes e on e.id = a.equipe_id left join equipes ee on ee.id = a.escopo_equipe_id
     where a.ativo
    union all
    select 'perfil', p.id, coalesce(nullif(trim(p.avatar), ''), p.nome), case p.perfil when 'admin' then 'STO' when 'diretoria' then 'Diretoria' when 'financeiro' then 'Financeiro'
                                     when 'suporte' then 'Suporte' when 'lider' then 'Head' when 'ti' then 'TI' end, coalesce(e.nome, '—'), p.codigo
      from perfis p left join liderancas l on l.id = p.lideranca_id left join equipes e on e.id = l.equipe_id
     where p.ativo and public.sigla_perfil(p.perfil) is not null
    union all
    select 'funcionario', f.id, trim(f.avatar), coalesce(f.cargo, s.nome, 'Equipe interna'), coalesce(e.nome, s.nome, '—'), f.codigo
      from funcionarios f left join setores s on s.id = f.setor_id left join equipes e on e.id = f.equipe_id
     where f.status <> 'desligado' and f.agente_id is null and f.perfil_id is null and nullif(trim(f.avatar), '') is not null
       and not exists (select 1 from perfis p where p.ativo and public.sigla_perfil(p.perfil) is not null
                         and public.nome_chave(coalesce(nullif(trim(p.avatar), ''), p.nome)) in (public.nome_chave(f.nome), public.nome_chave(f.avatar))
                          or public.nome_chave(p.nome) in (public.nome_chave(f.nome), public.nome_chave(f.avatar)))
  ) x(origem, id, nome, funcao, equipe, codigo)
  where public.inv_ve()
  order by case x.funcao when 'Agente' then 0 when 'Closer' then 1 else 2 end, x.equipe, x.nome
$$;

-- contas que já existem: liga agora às fichas de mesmo nome
update public.perfis p set nome = nome
 where p.ativo and p.agente_id is null and public.sigla_perfil(p.perfil) is not null
   and not exists (select 1 from public.funcionarios f where f.perfil_id = p.id);
