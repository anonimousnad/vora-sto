/* Conta de agente e quadro de tarefas.
   - O agente entra só no que é dele: perfil (resultado e salário), feedbacks já aplicados, ligações recebidas e tarefas.
     Para isso o perfil 'agente' fica de fora de tem_acesso() (que libera a leitura geral) e ganha políticas próprias.
   - Ligações para agente: o STO para qualquer agente; o head só para os agentes da própria equipe.
   - Tarefas: o head (ou o STO) cria para o agente, com prazo e checklist; o agente move e marca o checklist. */

-- 1) perfil 'agente'
alter table public.perfis drop constraint if exists perfis_perfil_check;
alter table public.perfis add constraint perfis_perfil_check check (perfil in ('admin','lider','diretoria','closer','agente'));
alter table public.convites drop constraint if exists convites_perfil_check;
alter table public.convites add constraint convites_perfil_check check (perfil in ('admin','lider','diretoria','closer','agente'));

create or replace function public.tem_acesso() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('admin','lider','diretoria','closer'), false)
$$;

create or replace function public.meu_agente() returns uuid
language sql stable security definer set search_path = public as $$
  select agente_id from perfis where id = auth.uid() and ativo;
$$;
create or replace function public.sou_agente() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() = 'agente', false)
$$;
revoke all on function public.sou_agente() from public, anon;
grant execute on function public.sou_agente() to authenticated;

create or replace function public.criar_convite(
  p_perfil text, p_lideranca uuid default null, p_agente uuid default null,
  p_reserva boolean default false, p_rotulo text default null)
returns text
language plpgsql security definer set search_path = public, extensions as $$
declare tk text;
begin
  if not public.is_admin() and not (auth.uid() is null and session_user in ('postgres','supabase_admin')) then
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

create or replace function public.ver_convite(p_token text)
returns table (valido boolean, tipo text, perfil text, equipe text, reserva boolean, rotulo text)
language sql stable security definer set search_path = public, extensions as $$
  select (c.usado_em is null and c.expira_em > now()), c.tipo, c.perfil,
         coalesce((select e.nome from public.liderancas l join public.equipes e on e.id = l.equipe_id where l.id = c.lideranca_id),
                  (select coalesce(a.rotulo, e2.nome) from public.agentes a left join public.equipes e2 on e2.id = coalesce(a.equipe_id, a.escopo_equipe_id) where a.id = c.agente_id)),
         c.reserva, c.rotulo
  from public.convites c
  where c.token_hash = encode(digest(p_token, 'sha256'), 'hex')
$$;

-- 2) o que o agente lê
drop policy if exists agente_proprio on public.agentes;
create policy agente_proprio on public.agentes for select to authenticated using (public.sou_agente() and id = public.meu_agente());
drop policy if exists agente_equipes on public.equipes;
create policy agente_equipes on public.equipes for select to authenticated using (public.sou_agente());
drop policy if exists agente_lideranca on public.liderancas;
create policy agente_lideranca on public.liderancas for select to authenticated
  using (public.sou_agente() and equipe_id = (select a.equipe_id from public.agentes a where a.id = public.meu_agente()));
drop policy if exists agente_resultados on public.resultados_contas;
create policy agente_resultados on public.resultados_contas for select to authenticated using (public.sou_agente() and agente_id = public.meu_agente());
drop policy if exists agente_produtividade on public.produtividade_dia;
create policy agente_produtividade on public.produtividade_dia for select to authenticated using (public.sou_agente() and agente_id = public.meu_agente());
drop policy if exists agente_feedbacks on public.feedbacks;
create policy agente_feedbacks on public.feedbacks for select to authenticated
  using (public.sou_agente() and agente_id = public.meu_agente() and status = 'aplicado');
drop policy if exists agente_config on public.configuracoes;
create policy agente_config on public.configuracoes for select to authenticated
  using (public.sou_agente() and chave in ('head_desconto_liquido_pct','meta_individual'));

-- 3) remuneração do agente: uma regra para todos (a definir pela administração)
create table if not exists public.remuneracao_agente_regra (
  id int primary key default 1 check (id = 1),
  salario numeric(12,2),
  comissao_pct numeric(6,3),
  atualizado_em timestamptz not null default now()
);
alter table public.remuneracao_agente_regra enable row level security;
drop policy if exists rar_admin on public.remuneracao_agente_regra;
create policy rar_admin on public.remuneracao_agente_regra for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists rar_agente on public.remuneracao_agente_regra;
create policy rar_agente on public.remuneracao_agente_regra for select to authenticated using (public.sou_agente());
grant select, insert, update, delete on public.remuneracao_agente_regra to authenticated;
insert into public.remuneracao_agente_regra (id) values (1) on conflict do nothing;

-- 4) ligações para agentes
create or replace function public.recebe_ligacao(p uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = p and ativo and perfil in ('admin','lider'))
      or exists (select 1 from perfis pf join agentes a on a.id = pf.agente_id
                  where pf.id = p and pf.ativo and pf.perfil = 'agente'
                    and (public.is_admin() or (public.meu_perfil() = 'lider' and a.equipe_id = public.minha_equipe())));
$$;

drop function if exists public.destinatarios_ligacao();
create function public.destinatarios_ligacao()
returns table (id uuid, nome text, perfil text, equipe text)
language sql stable security definer set search_path = public as $$
  select p.id, p.nome, p.perfil, e.nome
    from perfis p left join liderancas l on l.id = p.lideranca_id left join equipes e on e.id = l.equipe_id
   where p.ativo and p.perfil in ('admin','lider') and p.id <> auth.uid() and public.meu_perfil() in ('admin','lider')
  union all
  select p.id, a.nome, 'agente', e.nome
    from perfis p join agentes a on a.id = p.agente_id left join equipes e on e.id = a.equipe_id
   where p.ativo and p.perfil = 'agente' and a.ativo
     and (public.is_admin() or (public.meu_perfil() = 'lider' and a.equipe_id = public.minha_equipe()))
  order by 3, 2;
$$;
revoke all on function public.destinatarios_ligacao() from public, anon;
grant execute on function public.destinatarios_ligacao() to authenticated;

-- 5) tarefas
create table if not exists public.tarefas (
  id uuid primary key default gen_random_uuid(),
  agente_id uuid not null references public.agentes(id) on delete cascade,
  titulo text not null check (length(trim(titulo)) between 1 and 140),
  descricao text,
  prazo date,
  status text not null default 'afazer' check (status in ('afazer','fazendo','feito')),
  checklist jsonb not null default '[]'::jsonb,           -- [{ "t": "texto", "ok": false }]
  criado_por uuid default auth.uid() references public.perfis(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  concluida_em timestamptz
);
create index if not exists tarefas_agente on public.tarefas (agente_id, status);
alter table public.tarefas enable row level security;
drop policy if exists tarefas_admin on public.tarefas;
create policy tarefas_admin on public.tarefas for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists tarefas_lider on public.tarefas;
create policy tarefas_lider on public.tarefas for all to authenticated
  using (public.meu_perfil() = 'lider' and exists (select 1 from agentes a where a.id = agente_id and a.equipe_id = public.minha_equipe()))
  with check (public.meu_perfil() = 'lider' and exists (select 1 from agentes a where a.id = agente_id and a.equipe_id = public.minha_equipe()));
drop policy if exists tarefas_leitura on public.tarefas;
create policy tarefas_leitura on public.tarefas for select to authenticated using (public.meu_perfil() = 'diretoria');
drop policy if exists tarefas_agente on public.tarefas;
create policy tarefas_agente on public.tarefas for select to authenticated using (public.sou_agente() and agente_id = public.meu_agente());
grant select, insert, update, delete on public.tarefas to authenticated;

/* o agente só move a tarefa e marca os itens do checklist (não muda título, prazo nem itens) */
create or replace function public.agente_atualiza_tarefa(p_id uuid, p_status text default null, p_item int default null, p_ok boolean default null)
returns void language plpgsql security definer set search_path = public as $$
declare t tarefas;
begin
  select * into t from tarefas where id = p_id;
  if not found or not (public.sou_agente() and t.agente_id = public.meu_agente()) then raise exception 'Sem acesso a esta tarefa.'; end if;
  if p_status is not null then
    if p_status not in ('afazer','fazendo','feito') then raise exception 'Status inválido.'; end if;
    update tarefas set status = p_status, atualizado_em = now(), concluida_em = case when p_status = 'feito' then now() else null end where id = p_id;
  end if;
  if p_item is not null then
    if p_item < 0 or p_item >= jsonb_array_length(t.checklist) then raise exception 'Item inválido.'; end if;
    update tarefas set checklist = jsonb_set(checklist, array[p_item::text, 'ok'], to_jsonb(coalesce(p_ok, false))), atualizado_em = now() where id = p_id;
  end if;
end $$;
revoke all on function public.agente_atualiza_tarefa(uuid, text, int, boolean) from public, anon;
grant execute on function public.agente_atualiza_tarefa(uuid, text, int, boolean) to authenticated;
