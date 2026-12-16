-- VORA STO · Solicitação de caixa: o financeiro pede dinheiro à diretoria (valor, motivo, data em que precisa);
--   a diretoria aprova (podendo ajustar o valor) ou recusa; o financeiro confirma o recebimento e vira entrada no caixa
--   (categoria "Aporte da diretoria", origem "aporte").

insert into public.fin_categorias (nome, tipo, sistema, ordem) values ('Aporte da diretoria', 'entrada', 'aporte', 3)
on conflict (nome) do update set sistema = 'aporte', tipo = 'entrada';

alter table public.fin_lancamentos drop constraint if exists fin_lancamentos_origem_check;
alter table public.fin_lancamentos add constraint fin_lancamentos_origem_check
  check (origem in ('manual', 'fixo', 'salario', 'semanal', 'faturamento', 'aporte'));

create table if not exists public.fin_solicitacoes (
  id uuid primary key default gen_random_uuid(),
  valor numeric(12,2) not null check (valor > 0),
  motivo text not null check (length(trim(motivo)) between 3 and 600),
  precisa_em date not null,
  status text not null default 'pendente' check (status in ('pendente', 'aprovada', 'recusada', 'recebida', 'cancelada')),
  valor_aprovado numeric(12,2) check (valor_aprovado is null or valor_aprovado > 0),
  resposta text,
  solicitado_por uuid not null default auth.uid() references public.perfis(id),
  solicitado_em timestamptz not null default now(),
  decidido_por uuid references public.perfis(id),
  decidido_em timestamptz,
  recebido_em date,
  lancamento_id uuid references public.fin_lancamentos(id) on delete set null
);
create index if not exists fin_sol_status on public.fin_solicitacoes (status, solicitado_em desc);
alter table public.fin_solicitacoes enable row level security;
drop policy if exists sol_ver on public.fin_solicitacoes;
create policy sol_ver on public.fin_solicitacoes for select to authenticated using (public.ve_caixa());
revoke all on public.fin_solicitacoes from anon;

create or replace function public.solicitar_caixa(p_valor numeric, p_motivo text, p_precisa date) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if coalesce(public.meu_perfil(), '') <> 'financeiro' then raise exception 'Só o financeiro solicita caixa.'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'Informe o valor.'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo.'; end if;
  if p_precisa is null then raise exception 'Informe a data em que precisa.'; end if;
  insert into fin_solicitacoes (valor, motivo, precisa_em) values (round(p_valor, 2), trim(p_motivo), p_precisa) returning id into v;
  return v;
end $$;

create or replace function public.responder_solicitacao(p_id uuid, p_aprovar boolean, p_valor numeric default null, p_resposta text default null) returns void
language plpgsql security definer set search_path = public as $$
declare s fin_solicitacoes;
begin
  if coalesce(public.meu_perfil(), '') <> 'diretoria' then raise exception 'Só a diretoria responde a solicitação.'; end if;
  select * into s from fin_solicitacoes where id = p_id for update;
  if not found then raise exception 'Solicitação não encontrada.'; end if;
  if s.status <> 'pendente' then raise exception 'Esta solicitação já foi respondida.'; end if;
  if p_aprovar and coalesce(p_valor, s.valor) <= 0 then raise exception 'Confira o valor aprovado.'; end if;
  if not p_aprovar and length(trim(coalesce(p_resposta, ''))) = 0 then raise exception 'Diga o motivo da recusa.'; end if;
  update fin_solicitacoes set status = case when p_aprovar then 'aprovada' else 'recusada' end,
    valor_aprovado = case when p_aprovar then round(coalesce(p_valor, s.valor), 2) end,
    resposta = nullif(trim(coalesce(p_resposta, '')), ''), decidido_por = auth.uid(), decidido_em = now()
  where id = p_id;
end $$;

create or replace function public.receber_solicitacao(p_id uuid, p_data date) returns void
language plpgsql security definer set search_path = public as $$
declare s fin_solicitacoes; l uuid;
begin
  if coalesce(public.meu_perfil(), '') <> 'financeiro' then raise exception 'Só o financeiro confirma o recebimento.'; end if;
  select * into s from fin_solicitacoes where id = p_id for update;
  if not found then raise exception 'Solicitação não encontrada.'; end if;
  if s.status <> 'aprovada' then raise exception 'Só dá para confirmar o recebimento de uma solicitação aprovada.'; end if;
  if p_data is null or p_data > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'Confira a data do recebimento.'; end if;
  insert into fin_lancamentos (tipo, categoria_id, descricao, valor, status, data_pagamento, origem, ref)
  values ('entrada', (select id from fin_categorias where sistema = 'aporte'), 'Aporte da diretoria · ' || left(s.motivo, 120),
          s.valor_aprovado, 'pago', p_data, 'aporte', 'sol:' || s.id)
  returning id into l;
  update fin_solicitacoes set status = 'recebida', recebido_em = p_data, lancamento_id = l where id = p_id;
end $$;

create or replace function public.cancelar_solicitacao(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.meu_perfil(), '') <> 'financeiro' then raise exception 'Só o financeiro cancela a solicitação.'; end if;
  update fin_solicitacoes set status = 'cancelada', decidido_em = now() where id = p_id and status = 'pendente';
  if not found then raise exception 'Só dá para cancelar uma solicitação que ainda não foi respondida.'; end if;
end $$;

revoke all on function public.solicitar_caixa(numeric, text, date), public.responder_solicitacao(uuid, boolean, numeric, text),
  public.receber_solicitacao(uuid, date), public.cancelar_solicitacao(uuid) from public, anon;
grant execute on function public.solicitar_caixa(numeric, text, date), public.responder_solicitacao(uuid, boolean, numeric, text),
  public.receber_solicitacao(uuid, date), public.cancelar_solicitacao(uuid) to authenticated;
