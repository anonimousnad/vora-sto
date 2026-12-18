-- Controle de acessos pela diretoria.
-- Áreas sensíveis: a diretoria libera ou tira, com prazo opcional, para STO (admin), suporte e heads.
-- O STO deixa de ter, por padrão, as áreas que não estão no perfil dele (Funcionários, Financeiro/folha,
-- Chamados, Inventário…). Quem não tem a área pede acesso; a diretoria recebe a notificação e decide.
-- O bloqueio é no servidor: as funções de permissão de cada área consultam area_ok().

create table if not exists public.acessos_area (
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  area text not null check (area in ('funcionarios', 'financeiro', 'caixa', 'chamados', 'seguranca', 'tiacessos', 'inventario', 'pontogestao', 'recrutamento', 'promocoes')),
  modo text not null check (modo in ('libera', 'tira')),
  ate timestamptz,
  por uuid references public.perfis(id) on delete set null,
  em timestamptz not null default now(),
  primary key (perfil_id, area)
);
alter table public.acessos_area enable row level security;
revoke all on public.acessos_area from anon, authenticated;
grant select on public.acessos_area to authenticated;
drop policy if exists aa_ver on public.acessos_area;
create policy aa_ver on public.acessos_area for select to authenticated
  using (perfil_id = auth.uid() or public.meu_perfil() = 'diretoria');

create table if not exists public.acessos_pedidos (
  id bigserial primary key,
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  area text not null,
  motivo text not null,
  status text not null default 'pendente' check (status in ('pendente', 'liberado', 'recusado')),
  resposta text,
  criado_em timestamptz not null default now(),
  decidido_por uuid references public.perfis(id) on delete set null,
  decidido_em timestamptz
);
alter table public.acessos_pedidos enable row level security;
revoke all on public.acessos_pedidos from anon, authenticated;
grant select on public.acessos_pedidos to authenticated;
drop policy if exists ap_ver on public.acessos_pedidos;
create policy ap_ver on public.acessos_pedidos for select to authenticated
  using (perfil_id = auth.uid() or public.meu_perfil() = 'diretoria');

-- histórico (só a diretoria vê)
create table if not exists public.acessos_log (
  id bigserial primary key,
  perfil_id uuid, area text, acao text, ate timestamptz, por uuid, em timestamptz not null default now()
);
alter table public.acessos_log enable row level security;
revoke all on public.acessos_log from anon, authenticated;
grant select on public.acessos_log to authenticated;
drop policy if exists al_ver on public.acessos_log;
create policy al_ver on public.acessos_log for select to authenticated using (public.meu_perfil() = 'diretoria');

create or replace function public.area_nome(p text) returns text language sql immutable as $$
  select case p when 'funcionarios' then 'Funcionários' when 'financeiro' then 'Financeiro e folha' when 'caixa' then 'Caixa'
    when 'chamados' then 'Chamados (atender)' when 'seguranca' then 'Recuperação de conversas' when 'tiacessos' then 'Acessos e contas'
    when 'inventario' then 'Inventário' when 'pontogestao' then 'Gestão do ponto' when 'recrutamento' then 'Recrutamento'
    when 'promocoes' then 'Promoções' else p end $$;

-- ajuste ativo da área para quem está logado (libera / tira / null)
create or replace function public.area_ajuste(p_area text) returns text
language sql stable security definer set search_path = public as $$
  select modo from acessos_area where perfil_id = auth.uid() and area = p_area and (ate is null or ate > now()) $$;

-- regra de cada área: o ajuste da diretoria vale sobre o padrão do perfil
create or replace function public.area_ok(p_area text, p_base boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select case public.area_ajuste(p_area) when 'libera' then true when 'tira' then false else coalesce(p_base, false) end $$;

-- ===== permissões das áreas =====
create or replace function public.gere_pessoas() returns boolean language sql stable security definer set search_path = public as $$
  select public.area_ok('funcionarios', public.meu_perfil() in ('suporte', 'financeiro')) $$;
create or replace function public.ve_funcionario(p_equipe text) returns boolean language sql stable security definer set search_path = public as $$
  select public.area_ok('funcionarios', public.meu_perfil() in ('suporte', 'diretoria', 'financeiro')
         or (public.meu_perfil() = 'lider' and p_equipe is not null and p_equipe = public.minha_equipe())) $$;
drop policy if exists fm_ver on public.funcionario_movimentos;
create policy fm_ver on public.funcionario_movimentos for select to authenticated
  using (public.area_ok('funcionarios', public.meu_perfil() in ('diretoria', 'suporte')));

create or replace function public.definir_salario(p_id uuid, p_valor numeric) returns void
language plpgsql security definer set search_path = public as $$
declare eq text; pid uuid;
begin
  select equipe_id, perfil_id into eq, pid from funcionarios where id = p_id;
  if not found then raise exception 'Funcionário não encontrado.'; end if;
  if pid = auth.uid() and public.meu_perfil() <> 'diretoria' then raise exception 'Você não altera o próprio salário.'; end if;
  if not public.ve_funcionario(eq) then raise exception 'Sem permissão para editar o salário deste funcionário.'; end if;
  if p_valor is not null and p_valor < 0 then raise exception 'Valor inválido.'; end if;
  update funcionarios set salario = p_valor where id = p_id;
end $$;

-- contas para ligar à ficha: só quem gere Funcionários (e a diretoria)
do $d$ begin
  execute replace(pg_get_functiondef('public.contas_para_ficha()'::regprocedure), $q$public.meu_perfil() in ('admin', 'diretoria')$q$, $q$public.meu_perfil() = 'diretoria'$q$);
end $d$;

create or replace function public.atende_chamados() returns boolean language sql stable security definer set search_path = public as $$
  select public.area_ok('chamados', public.meu_perfil() in ('ti', 'financeiro')) $$;
create or replace function public.chat_aud_pode() returns boolean language sql stable security definer set search_path = public as $$
  select public.area_ok('seguranca', public.meu_perfil() = 'diretoria') $$;
create or replace function public.edita_financas() returns boolean language sql stable security definer set search_path = public as $$
  select public.area_ok('financeiro', public.meu_perfil() = 'financeiro') $$;
create or replace function public.ve_financas() returns boolean language sql stable security definer set search_path = public as $$
  select public.area_ok('financeiro', public.meu_perfil() in ('diretoria', 'financeiro')) $$;
create or replace function public.ve_caixa() returns boolean language sql stable security definer set search_path = public as $$
  select public.area_ok('caixa', public.meu_perfil() in ('financeiro', 'diretoria')) $$;
create or replace function public.inv_gere() returns boolean language sql stable security definer set search_path = public as $$
  select public.area_ok('inventario', public.meu_perfil() in ('financeiro', 'ti')) $$;
create or replace function public.inv_ve() returns boolean language sql stable security definer set search_path = public as $$
  select public.area_ok('inventario', public.meu_perfil() in ('financeiro', 'ti', 'diretoria', 'suporte', 'lider')) $$;
create or replace function public.e_ti() returns boolean language sql stable security definer set search_path = public as $$
  select public.area_ok('tiacessos', public.meu_perfil() in ('ti', 'financeiro')) $$;
create or replace function public.gere_ponto() returns boolean language sql stable security definer set search_path = public as $$
  select public.area_ok('pontogestao', public.meu_perfil() in ('suporte', 'admin')) $$;
create or replace function public.ve_ponto() returns boolean language sql stable security definer set search_path = public as $$
  select public.area_ok('pontogestao', public.meu_perfil() in ('suporte', 'diretoria', 'admin')) $$;
create or replace function public.rs_gerencia() returns boolean language sql stable security definer set search_path = public as $$
  select public.area_ok('recrutamento', public.meu_perfil() in ('admin', 'suporte')) $$;
create or replace function public.rs_ve(p_turma uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.area_ok('recrutamento', public.meu_perfil() in ('admin', 'suporte', 'diretoria')
      or (public.meu_perfil() in ('lider', 'closer') and exists (select 1 from turmas t where t.id = p_turma and auth.uid() = any(t.responsaveis)))
      or (public.meu_perfil() = 'lider' and exists (select 1 from turmas t join perfis p on p.id = auth.uid() where t.id = p_turma and p.lideranca_id = any(t.heads)))) $$;
create or replace function public.cria_promo() returns boolean language sql stable security definer set search_path = public as $$
  select public.area_ok('promocoes', public.meu_perfil() in ('admin', 'financeiro', 'diretoria', 'suporte')) $$;
create or replace function public.ve_promos() returns boolean language sql stable security definer set search_path = public as $$
  select public.area_ok('promocoes', public.meu_perfil() in ('admin', 'financeiro', 'diretoria', 'suporte')) $$;
create or replace function public.valida_promo() returns boolean language sql stable security definer set search_path = public as $$
  select public.area_ok('promocoes', public.meu_perfil() in ('admin', 'financeiro', 'suporte')) $$;

-- ===== pedidos e decisões =====
create or replace function public.minhas_areas() returns table (area text, modo text, ate timestamptz)
language sql stable security definer set search_path = public as $$
  select area, modo, ate from acessos_area where perfil_id = auth.uid() and (ate is null or ate > now()) $$;

create or replace function public.pedir_acesso(p_area text, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare quem text;
begin
  if coalesce(public.meu_perfil(), '') not in ('admin', 'suporte', 'lider') then raise exception 'Sem permissão.'; end if;
  if public.area_nome(p_area) = p_area then raise exception 'Área inválida.'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escreva o motivo do pedido.'; end if;
  if exists (select 1 from acessos_pedidos where perfil_id = auth.uid() and area = p_area and status = 'pendente') then raise exception 'Você já tem um pedido aguardando a diretoria para esta área.'; end if;
  insert into acessos_pedidos (perfil_id, area, motivo) values (auth.uid(), p_area, left(trim(p_motivo), 300));
  select coalesce(nullif(trim(avatar), ''), nome) into quem from perfis where id = auth.uid();
  insert into notificacoes (perfil_id, titulo, texto, rota)
    select id, 'Pedido de acesso', format('%s (%s) pediu acesso a %s: %s', quem,
      case (select perfil from perfis where id = auth.uid()) when 'admin' then 'STO' when 'suporte' then 'Suporte' else 'Head' end,
      public.area_nome(p_area), left(trim(p_motivo), 200)), 'acessosdir'
      from perfis where perfil = 'diretoria' and ativo;
end $$;

-- diretoria: libera, tira ou volta ao padrão (p_modo null). p_ate null = sem prazo
create or replace function public.acesso_definir(p_perfil uuid, p_area text, p_modo text, p_ate timestamptz default null, p_pedido bigint default null) returns void
language plpgsql security definer set search_path = public as $$
declare alvo text;
begin
  if coalesce(public.meu_perfil(), '') <> 'diretoria' then raise exception 'Só a diretoria controla os acessos.'; end if;
  select perfil into alvo from perfis where id = p_perfil and ativo;
  if alvo is null or alvo not in ('admin', 'suporte', 'lider') then raise exception 'A diretoria controla os acessos do STO, do suporte e dos heads.'; end if;
  if public.area_nome(p_area) = p_area then raise exception 'Área inválida.'; end if;
  if p_modo is not null and p_modo not in ('libera', 'tira') then raise exception 'Opção inválida.'; end if;
  if p_ate is not null and p_ate <= now() then raise exception 'O prazo precisa ser no futuro.'; end if;
  if p_modo is null then
    delete from acessos_area where perfil_id = p_perfil and area = p_area;
  else
    insert into acessos_area (perfil_id, area, modo, ate, por) values (p_perfil, p_area, p_modo, p_ate, auth.uid())
    on conflict (perfil_id, area) do update set modo = excluded.modo, ate = excluded.ate, por = excluded.por, em = now();
  end if;
  insert into acessos_log (perfil_id, area, acao, ate, por) values (p_perfil, p_area, coalesce(p_modo, 'padrao'), p_ate, auth.uid());
  if p_pedido is not null then
    update acessos_pedidos set status = 'liberado', decidido_por = auth.uid(), decidido_em = now()
     where id = p_pedido and perfil_id = p_perfil and status = 'pendente';
  end if;
  insert into notificacoes (perfil_id, titulo, texto, rota) values (p_perfil,
    case p_modo when 'libera' then 'Acesso liberado' when 'tira' then 'Acesso retirado' else 'Acesso ajustado' end,
    format('%s: %s%s. Atualize a página para ver no menu.', public.area_nome(p_area),
      case p_modo when 'libera' then 'liberado pela diretoria' when 'tira' then 'retirado pela diretoria' else 'voltou ao padrão do seu perfil' end,
      case when p_ate is not null then ' até ' || to_char(p_ate at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') else '' end), 'pediracesso');
end $$;

create or replace function public.acesso_recusar(p_pedido bigint, p_resposta text default null) returns void
language plpgsql security definer set search_path = public as $$
declare x acessos_pedidos;
begin
  if coalesce(public.meu_perfil(), '') <> 'diretoria' then raise exception 'Só a diretoria decide os pedidos.'; end if;
  update acessos_pedidos set status = 'recusado', resposta = nullif(trim(coalesce(p_resposta, '')), ''), decidido_por = auth.uid(), decidido_em = now()
   where id = p_pedido and status = 'pendente' returning * into x;
  if x.id is null then raise exception 'Pedido não encontrado ou já decidido.'; end if;
  insert into acessos_log (perfil_id, area, acao, por) values (x.perfil_id, x.area, 'recusado', auth.uid());
  insert into notificacoes (perfil_id, titulo, texto, rota) values (x.perfil_id, 'Pedido de acesso recusado',
    format('%s: a diretoria recusou o pedido%s', public.area_nome(x.area), coalesce('. ' || x.resposta, '.')), 'pediracesso');
end $$;

-- prazos vencidos: apaga o ajuste e avisa a pessoa
create or replace function public.acessos_expirar() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in delete from acessos_area where ate is not null and ate <= now() returning * loop
    insert into acessos_log (perfil_id, area, acao) values (r.perfil_id, r.area, 'expirou');
    insert into notificacoes (perfil_id, titulo, texto, rota) values (r.perfil_id, 'Prazo de acesso encerrado',
      format('%s: o prazo definido pela diretoria terminou e voltou ao padrão do seu perfil.', public.area_nome(r.area)), 'pediracesso');
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function public.area_ajuste(text), public.area_ok(text, boolean), public.minhas_areas(), public.pedir_acesso(text, text),
  public.acesso_definir(uuid, text, text, timestamptz, bigint), public.acesso_recusar(bigint, text), public.acessos_expirar() from public, anon;
grant execute on function public.area_ajuste(text), public.area_ok(text, boolean), public.minhas_areas(), public.pedir_acesso(text, text),
  public.acesso_definir(uuid, text, text, timestamptz, bigint), public.acesso_recusar(bigint, text) to authenticated;

select cron.unschedule('acessos_expirar') where exists (select 1 from cron.job where jobname = 'acessos_expirar');
select cron.schedule('acessos_expirar', '*/5 * * * *', $c$ select public.acessos_expirar() $c$);
