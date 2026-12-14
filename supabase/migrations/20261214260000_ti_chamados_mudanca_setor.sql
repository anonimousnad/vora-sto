-- 1) Perfil T.I. (chamados, inventário, acessos e contas, ponto, tarefas, documentos)
-- 2) Chamados de suporte técnico: qualquer pessoa abre; T.I. e STO atendem
-- 3) Mudança de setor com data: até a véspera tudo segue como estava; no dia, a pessoa sai da produtividade
--    e do ranking (se era agente), a ficha muda de setor e o acesso passa para o perfil novo. A meta da equipe não muda
--    e as contas já fechadas continuam na equipe.

alter table public.perfis drop constraint if exists perfis_perfil_check;
alter table public.perfis add constraint perfis_perfil_check check (perfil in ('admin','lider','diretoria','closer','agente','financeiro','suporte','candidato','ti'));
alter table public.convites drop constraint if exists convites_perfil_check;
alter table public.convites add constraint convites_perfil_check check (perfil in ('admin','lider','diretoria','closer','agente','financeiro','suporte','candidato','ti'));

create or replace function public.e_ti() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() = 'ti', false) $$;
grant execute on function public.e_ti() to authenticated;

-- ---------- acessos e contas pelo T.I. (não mexe em contas do STO e da diretoria) ----------
create or replace function public.criar_convite(
  p_perfil text, p_lideranca uuid default null, p_agente uuid default null,
  p_reserva boolean default false, p_rotulo text default null)
returns text
language plpgsql security definer set search_path = public, extensions as $$
declare tk text;
begin
  if not public.is_admin() and not (auth.uid() is null and session_user in ('postgres','supabase_admin'))
     and not (public.e_ti() and p_perfil in ('agente','closer','lider','suporte','financeiro','ti') and not coalesce(p_reserva, false)) then
    raise exception 'Sem permissão para criar links de acesso.';
  end if;
  if p_perfil = 'lider' and p_lideranca is null then raise exception 'Informe a liderança.'; end if;
  if p_perfil = 'closer' and p_agente is null then raise exception 'Informe o closer.'; end if;
  if p_perfil = 'agente' and (p_agente is null or not exists (select 1 from agentes where id = p_agente and papel = 'agente' and ativo)) then raise exception 'Informe o agente.'; end if;
  tk := encode(gen_random_bytes(24), 'hex');
  insert into public.convites (token_hash, perfil, lideranca_id, agente_id, reserva, rotulo, criado_por)
  values (encode(digest(tk, 'sha256'), 'hex'), p_perfil, p_lideranca, p_agente, coalesce(p_reserva,false), p_rotulo, auth.uid());
  return tk;
end $$;
revoke all on function public.criar_convite(text, uuid, uuid, boolean, text) from public, anon;
grant execute on function public.criar_convite(text, uuid, uuid, boolean, text) to authenticated;

create or replace function public.criar_redefinicao(p_usuario uuid)
returns text
language plpgsql security definer set search_path = public, extensions as $$
declare tk text; pf record;
begin
  select * into pf from public.perfis where id = p_usuario;
  if not found then raise exception 'Conta não encontrada.'; end if;
  if not public.is_admin() and not (auth.uid() is null and session_user in ('postgres','supabase_admin'))
     and not (public.e_ti() and pf.perfil not in ('admin','diretoria')) then
    raise exception 'Sem permissão.';
  end if;
  tk := encode(gen_random_bytes(24), 'hex');
  insert into public.convites (token_hash, tipo, perfil, usuario_id, criado_por)
  values (encode(digest(tk, 'sha256'), 'hex'), 'redefinicao', pf.perfil, p_usuario, auth.uid());
  return tk;
end $$;
revoke all on function public.criar_redefinicao(uuid) from public, anon;
grant execute on function public.criar_redefinicao(uuid) to authenticated;

-- contas para a tela do T.I. (nome no sistema)
create or replace function public.ti_contas() returns table (id uuid, nome text, login text, perfil text, ativo boolean, equipe text, protegida boolean)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(trim(p.avatar), ''), a.nome, l.nome, p.nome), p.login, p.perfil, p.ativo,
         (select e.nome from equipes e where e.id = coalesce(a.equipe_id, l.equipe_id, a.escopo_equipe_id)),
         p.perfil in ('admin', 'diretoria')
    from perfis p left join agentes a on a.id = p.agente_id left join liderancas l on l.id = p.lideranca_id
   where (public.e_ti() or public.is_admin()) and p.perfil <> 'candidato'
   order by p.ativo desc, 2 $$;
grant execute on function public.ti_contas() to authenticated;

create or replace function public.ti_conta_ativa(p_id uuid, p_ativo boolean) returns void
language plpgsql security definer set search_path = public as $$
declare pf text;
begin
  select perfil into pf from perfis where id = p_id;
  if pf is null then raise exception 'Conta não encontrada.'; end if;
  if not public.is_admin() and not (public.e_ti() and pf not in ('admin', 'diretoria')) then raise exception 'Sem permissão.'; end if;
  if p_id = auth.uid() and not p_ativo then raise exception 'Você não pode desativar a própria conta.'; end if;
  update perfis set ativo = p_ativo where id = p_id;
end $$;
grant execute on function public.ti_conta_ativa(uuid, boolean) to authenticated;

-- ---------- chamados ----------
create table if not exists public.chamados (
  id bigserial primary key,
  aberto_por uuid not null default auth.uid() references public.perfis(id) on delete cascade,
  aberto_nome text,
  categoria text not null check (categoria in ('Computador', 'Headset e áudio', 'Internet e rede', 'Telefonia e discador', 'Sistema VORA STO', 'Acesso e senha', 'Outro')),
  prioridade text not null default 'Normal' check (prioridade in ('Baixa', 'Normal', 'Urgente')),
  titulo text not null check (length(trim(titulo)) between 3 and 120),
  descricao text,
  status text not null default 'aberto' check (status in ('aberto', 'andamento', 'resolvido', 'cancelado')),
  atendente uuid references public.perfis(id) on delete set null,
  atendente_nome text,
  resposta text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  resolvido_em timestamptz
);
create index if not exists chamados_status on public.chamados (status, criado_em desc);

create or replace function public.chamado_antes() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.aberto_por := auth.uid(); new.status := 'aberto'; new.atendente := null; new.resposta := null; new.resolvido_em := null;
    select coalesce(nullif(trim(p.avatar), ''), a.nome, l.nome, p.nome) into new.aberto_nome
      from perfis p left join agentes a on a.id = p.agente_id left join liderancas l on l.id = p.lideranca_id where p.id = auth.uid();
  else
    new.aberto_por := old.aberto_por; new.aberto_nome := old.aberto_nome; new.criado_em := old.criado_em;
    -- quem abriu só pode cancelar o próprio chamado em aberto
    if not (public.e_ti() or public.is_admin()) then
      if old.aberto_por <> auth.uid() or old.status <> 'aberto' or new.status <> 'cancelado' then raise exception 'Só o T.I. atualiza chamados.'; end if;
      new.titulo := old.titulo; new.descricao := old.descricao; new.categoria := old.categoria; new.prioridade := old.prioridade;
    end if;
    if new.status in ('andamento', 'resolvido') and (old.atendente is null or new.status <> old.status) then
      new.atendente := auth.uid();
      select coalesce(nullif(trim(avatar), ''), nome) into new.atendente_nome from perfis where id = auth.uid();
    end if;
    new.resolvido_em := case when new.status = 'resolvido' then coalesce(old.resolvido_em, now()) end;
  end if;
  new.atualizado_em := now();
  return new;
end $$;
drop trigger if exists chamado_antes on public.chamados;
create trigger chamado_antes before insert or update on public.chamados for each row execute function public.chamado_antes();

alter table public.chamados enable row level security;
drop policy if exists ch_ver on public.chamados;
create policy ch_ver on public.chamados for select to authenticated using (aberto_por = auth.uid() or public.e_ti() or public.is_admin());
drop policy if exists ch_abrir on public.chamados;
create policy ch_abrir on public.chamados for insert to authenticated with check (coalesce(public.meu_perfil() <> 'candidato', false));
drop policy if exists ch_atualizar on public.chamados;
create policy ch_atualizar on public.chamados for update to authenticated using (aberto_por = auth.uid() or public.e_ti() or public.is_admin()) with check (true);
grant select, insert, update on public.chamados to authenticated;
grant usage, select on sequence public.chamados_id_seq to authenticated;

-- ---------- mudança de setor ----------
create table if not exists public.funcionario_movimentos (
  id bigserial primary key,
  funcionario_id uuid not null references public.funcionarios(id) on delete cascade,
  data date not null,
  setor_de uuid references public.setores(id), equipe_de text,
  setor_para uuid not null references public.setores(id), equipe_para text references public.equipes(id),
  cargo_para text,
  perfil_para text check (perfil_para is null or perfil_para in ('lider','closer','agente','financeiro','suporte','ti','diretoria','admin')),
  obs text,
  status text not null default 'agendada' check (status in ('agendada', 'aplicada', 'cancelada')),
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  aplicado_em timestamptz
);
alter table public.funcionario_movimentos enable row level security;
drop policy if exists fm_ger on public.funcionario_movimentos;
create policy fm_ger on public.funcionario_movimentos for all to authenticated using (public.gere_pessoas()) with check (public.gere_pessoas());
drop policy if exists fm_ver on public.funcionario_movimentos;
create policy fm_ver on public.funcionario_movimentos for select to authenticated using (public.meu_perfil() in ('admin', 'diretoria', 'suporte'));
grant select, insert, update on public.funcionario_movimentos to authenticated;
grant usage, select on sequence public.funcionario_movimentos_id_seq to authenticated;

-- aplica as mudanças com data de hoje ou anteriores (o sistema chama ao abrir; pode rodar quantas vezes quiser)
create or replace function public.aplicar_movimentos() returns int
language plpgsql security definer set search_path = public as $$
declare m record; f record; n int := 0; hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  for m in select * from funcionario_movimentos where status = 'agendada' and data <= hoje order by data, id for update skip locked loop
    select * into f from funcionarios where id = m.funcionario_id;
    update funcionarios set setor_id = m.setor_para, equipe_id = m.equipe_para, cargo = coalesce(m.cargo_para, cargo), atualizado_em = now()
     where id = m.funcionario_id;
    -- era agente ou closer e saiu da operação: fecha os ramais na véspera e tira da produtividade e do ranking
    if f.agente_id is not null and (m.perfil_para is null or m.perfil_para not in ('agente', 'closer')) then
      update agente_ramais set ate = m.data - 1 where agente_id = f.agente_id and (ate is null or ate >= m.data);
      update agentes set ativo = false where id = f.agente_id;
    elsif f.agente_id is not null and m.equipe_para is not null then
      update agentes set equipe_id = m.equipe_para where id = f.agente_id and papel = 'agente';
    end if;
    -- acesso: troca o perfil da conta ligada à ficha
    if m.perfil_para is not null and f.perfil_id is not null then
      update perfis set perfil = m.perfil_para,
             agente_id = case when m.perfil_para in ('agente', 'closer') then agente_id end,
             lideranca_id = case when m.perfil_para = 'lider' then lideranca_id end
       where id = f.perfil_id;
    end if;
    update funcionario_movimentos set status = 'aplicada', aplicado_em = now() where id = m.id;
    n := n + 1;
  end loop;
  return n;
end $$;
grant execute on function public.aplicar_movimentos() to authenticated;
