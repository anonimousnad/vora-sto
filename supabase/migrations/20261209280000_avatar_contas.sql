-- VORA STO · Avatar para as contas dos outros setores (STO, diretoria, financeiro, suporte, heads, TI).
-- · Definido em Configurações → Avatares dos outros setores (só o STO). A pessoa é identificada pela conta.
-- · O avatar é o nome que aparece no sistema (Inventário, ponto, listas) no lugar do nome da conta.
-- · "Nomes no CSV" guarda os usuários da telefonia dessa pessoa (como os nomes alternativos dos agentes).
alter table public.perfis add column if not exists avatar text;

create table if not exists public.perfil_nomes (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  nome text not null check (length(trim(nome)) > 1),
  criado_em timestamptz not null default now()
);
create unique index if not exists perfil_nomes_nome on public.perfil_nomes (public.nome_chave(nome));
alter table public.perfil_nomes enable row level security;
drop policy if exists pn_ver on public.perfil_nomes;
create policy pn_ver on public.perfil_nomes for select to authenticated using (public.tem_acesso() or public.ve_ponto());
drop policy if exists pn_ger on public.perfil_nomes;
create policy pn_ger on public.perfil_nomes for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.perfil_nomes from anon;
grant select, insert, update, delete on public.perfil_nomes to authenticated;

-- um nome (avatar ou nome do CSV) não pode ser de duas pessoas
create or replace function public.nome_em_uso(p_nome text, p_perfil uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from agentes where public.nome_chave(nome) = public.nome_chave(p_nome))
      or exists (select 1 from agente_nomes where public.nome_chave(nome) = public.nome_chave(p_nome))
      or exists (select 1 from perfis where id <> p_perfil and public.nome_chave(coalesce(avatar, '')) = public.nome_chave(p_nome))
      or exists (select 1 from perfil_nomes where perfil_id <> p_perfil and public.nome_chave(nome) = public.nome_chave(p_nome))
$$;

create or replace function public.avatares_contas() returns table (id uuid, conta text, funcao text, codigo text, avatar text, nomes jsonb)
language sql stable security definer set search_path = public as $$
  select p.id, p.nome,
         case p.perfil when 'admin' then 'STO' when 'diretoria' then 'Diretoria' when 'financeiro' then 'Financeiro'
                       when 'suporte' then 'Suporte' when 'lider' then 'Head' when 'ti' then 'TI' end,
         p.codigo, p.avatar,
         coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'nome', n.nome) order by n.nome) from perfil_nomes n where n.perfil_id = p.id), '[]'::jsonb)
    from perfis p
   where public.is_admin() and p.ativo and public.sigla_perfil(p.perfil) is not null
   order by case p.perfil when 'lider' then 0 when 'suporte' then 1 when 'admin' then 2 when 'ti' then 3 when 'financeiro' then 4 else 5 end, p.nome
$$;
grant execute on function public.avatares_contas() to authenticated;

create or replace function public.definir_avatar_conta(p_id uuid, p_avatar text) returns text
language plpgsql security definer set search_path = public as $$
declare v text := nullif(regexp_replace(trim(coalesce(p_avatar, '')), '\s+', ' ', 'g'), '');
begin
  if not public.is_admin() then raise exception 'Só o STO define avatares.'; end if;
  if v is not null and public.nome_em_uso(v, p_id) then raise exception 'O avatar % já é de outra pessoa.', v; end if;
  update perfis set avatar = v where id = p_id and public.sigla_perfil(perfil) is not null;
  -- liga a ficha de Colaboradores cujo avatar seja esse nome, se ainda não estiver ligada
  if v is not null then
    update funcionarios f set perfil_id = p_id
     where f.perfil_id is null and f.agente_id is null and public.nome_chave(f.avatar) = public.nome_chave(v)
       and not exists (select 1 from funcionarios x where x.perfil_id = p_id);
  end if;
  return v;
end $$;
grant execute on function public.definir_avatar_conta(uuid, text) to authenticated;

-- o nome mostrado passa a ser o avatar da conta, quando houver
create or replace function public.achar_conta_da_ficha(p_nome text, p_avatar text) returns uuid
language sql stable security definer set search_path = public as $$
  select min(p.id::text)::uuid from perfis p
   where p.ativo and public.sigla_perfil(p.perfil) is not null
     and (public.nome_chave(p.nome) in (public.nome_chave(p_nome), public.nome_chave(coalesce(p_avatar, '')))
          or (nullif(trim(p.avatar), '') is not null and public.nome_chave(p.avatar) in (public.nome_chave(p_nome), public.nome_chave(coalesce(p_avatar, '')))))
     and not exists (select 1 from funcionarios f where f.perfil_id = p.id)
  having count(*) = 1
$$;

create or replace function public.contas_para_ficha() returns table (id uuid, nome text, perfil text, funcao text, ligada_a uuid)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(trim(p.avatar), ''), p.nome), p.perfil,
         case p.perfil when 'admin' then 'STO' when 'diretoria' then 'Diretoria' when 'financeiro' then 'Financeiro'
                       when 'suporte' then 'Suporte' when 'lider' then 'Head' when 'ti' then 'TI' end,
         (select f.id from funcionarios f where f.perfil_id = p.id)
    from perfis p
   where (public.gere_pessoas() or public.meu_perfil() in ('admin', 'diretoria')) and p.ativo and public.sigla_perfil(p.perfil) is not null
   order by 2
$$;

create or replace function public.ponto_pessoas() returns table (id uuid, nome text, perfil text, equipe text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(a.nome, nullif(trim(p.avatar), ''), p.nome), p.perfil, coalesce(e.nome, ee.nome, case p.perfil when 'suporte' then 'Suporte' when 'ti' then 'TI' else 'Geral' end)
  from perfis p left join agentes a on a.id = p.agente_id
       left join equipes e on e.id = a.equipe_id left join equipes ee on ee.id = a.escopo_equipe_id
  where public.ve_ponto() and p.ativo and p.perfil in ('agente', 'closer', 'suporte', 'ti')
  order by case p.perfil when 'agente' then 0 when 'closer' then 1 else 2 end, coalesce(e.nome, ee.nome), coalesce(a.nome, p.avatar, p.nome)
$$;

create or replace function public.inv_colaboradores() returns table (codigo text, nome text, equipe text, funcao text)
language sql stable security definer set search_path = public as $$
  with ag as (
    select a.codigo, a.nome, coalesce(e.nome, ee.nome, a.rotulo, 'Geral') as equipe,
           case a.papel when 'closer' then 'Closer' else 'Agente' end as funcao
      from agentes a left join equipes e on e.id = a.equipe_id left join equipes ee on ee.id = a.escopo_equipe_id
     where a.ativo and a.codigo is not null),
  pf as (
    select p.codigo, coalesce(nullif(trim(p.avatar), ''), p.nome), coalesce(e.nome, '—') as equipe,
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
    select 'perfil', p.id, coalesce(nullif(trim(p.avatar), ''), p.nome), case p.perfil when 'admin' then 'STO' when 'diretoria' then 'Diretoria' when 'financeiro' then 'Financeiro'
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

