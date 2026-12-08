-- VORA STO · Recrutamento e seleção por turma: funil com etapas numeradas (renomeáveis), candidatos,
-- comentários, aprovações e feedbacks (da turma e de cada candidato).
--   Suporte e STO gerenciam tudo; heads responsáveis pela turma e a diretoria acompanham, comentam e aprovam.
--   Dados do candidato: só nome, contato e origem (e quem indicou, quando for indicação).

create table if not exists public.turmas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 80),
  equipe_id text references public.equipes(id),
  heads uuid[] not null default '{}',                 -- liderancas.id responsáveis
  inicio date,
  status text not null default 'aberta' check (status in ('aberta', 'treinamento', 'encerrada')),
  etapas jsonb not null default '["Etapa 1","Etapa 2","Etapa 3","Etapa 4","Etapa 5"]'::jsonb,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now()
);

create table if not exists public.candidatos (
  id uuid primary key default gen_random_uuid(),
  turma_id uuid not null references public.turmas(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 120),
  contato text, origem text, indicado_por text,          -- origem "Indicação": quem indicou
  etapa int not null default 0,                       -- posição em turmas.etapas
  situacao text not null default 'ativo' check (situacao in ('ativo', 'contratado', 'fora')),
  motivo text,                                        -- reprovado / desistiu
  agente_id uuid references public.agentes(id),
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists candidatos_turma on public.candidatos (turma_id);

-- histórico do candidato: mudanças de etapa, aprovações, comentários e feedbacks
create table if not exists public.candidato_eventos (
  id uuid primary key default gen_random_uuid(),
  candidato_id uuid not null references public.candidatos(id) on delete cascade,
  tipo text not null check (tipo in ('etapa', 'aprovado', 'reprovado', 'contratado', 'comentario', 'feedback')),
  texto text,
  autor uuid default auth.uid(),
  autor_nome text,
  criado_em timestamptz not null default now()
);
create index if not exists cand_ev on public.candidato_eventos (candidato_id);

-- diário da turma (treinamento)
create table if not exists public.turma_feedbacks (
  id uuid primary key default gen_random_uuid(),
  turma_id uuid not null references public.turmas(id) on delete cascade,
  data date not null default current_date,
  texto text not null check (length(trim(texto)) > 0),
  autor uuid default auth.uid(),
  autor_nome text,
  criado_em timestamptz not null default now()
);

-- quem gerencia e quem acompanha
create or replace function public.rs_gerencia() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('admin', 'suporte'), false) $$;
create or replace function public.rs_ve(p_turma uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.rs_gerencia() or public.meu_perfil() = 'diretoria'
      or (public.meu_perfil() = 'lider' and exists (select 1 from turmas t join perfis p on p.id = auth.uid()
                                                     where t.id = p_turma and p.lideranca_id = any(t.heads))) $$;
grant execute on function public.rs_gerencia() to authenticated;
grant execute on function public.rs_ve(uuid) to authenticated;

alter table public.turmas enable row level security;
alter table public.candidatos enable row level security;
alter table public.candidato_eventos enable row level security;
alter table public.turma_feedbacks enable row level security;

drop policy if exists t_ver on public.turmas;
create policy t_ver on public.turmas for select to authenticated using (public.rs_ve(id));
drop policy if exists t_ger on public.turmas;
create policy t_ger on public.turmas for all to authenticated using (public.rs_gerencia()) with check (public.rs_gerencia());

-- candidatos: quem vê a turma também move, aprova e reprova
drop policy if exists c_ver on public.candidatos;
create policy c_ver on public.candidatos for select to authenticated using (public.rs_ve(turma_id));
drop policy if exists c_mov on public.candidatos;
create policy c_mov on public.candidatos for update to authenticated using (public.rs_ve(turma_id)) with check (public.rs_ve(turma_id));
drop policy if exists c_ger on public.candidatos;
create policy c_ger on public.candidatos for all to authenticated using (public.rs_gerencia()) with check (public.rs_gerencia());

drop policy if exists ce_ver on public.candidato_eventos;
create policy ce_ver on public.candidato_eventos for select to authenticated
  using (exists (select 1 from candidatos c where c.id = candidato_id and public.rs_ve(c.turma_id)));
drop policy if exists ce_criar on public.candidato_eventos;
create policy ce_criar on public.candidato_eventos for insert to authenticated
  with check (autor = auth.uid() and exists (select 1 from candidatos c where c.id = candidato_id and public.rs_ve(c.turma_id)));
drop policy if exists ce_apagar on public.candidato_eventos;
create policy ce_apagar on public.candidato_eventos for delete to authenticated using (autor = auth.uid() or public.rs_gerencia());

drop policy if exists tf_ver on public.turma_feedbacks;
create policy tf_ver on public.turma_feedbacks for select to authenticated using (public.rs_ve(turma_id));
drop policy if exists tf_criar on public.turma_feedbacks;
create policy tf_criar on public.turma_feedbacks for insert to authenticated with check (autor = auth.uid() and public.rs_ve(turma_id));
drop policy if exists tf_apagar on public.turma_feedbacks;
create policy tf_apagar on public.turma_feedbacks for delete to authenticated using (autor = auth.uid() or public.rs_gerencia());

grant select, insert, update, delete on public.turmas, public.candidatos, public.candidato_eventos, public.turma_feedbacks to authenticated;

-- contratado: vira agente da equipe de destino (ramal e acesso seguem o fluxo normal em Configurações)
create or replace function public.contratar_candidato(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c candidatos; t turmas; novo uuid;
begin
  if not public.rs_gerencia() then raise exception 'Só o suporte ou o STO cadastram o agente.'; end if;
  select * into c from candidatos where id = p_id; if not found then raise exception 'Candidato não encontrado.'; end if;
  if c.agente_id is not null then return c.agente_id; end if;
  select * into t from turmas where id = c.turma_id;
  insert into agentes (nome, papel, equipe_id, ativo, entrada) values (trim(c.nome), 'agente', t.equipe_id, true, current_date) returning id into novo;
  update candidatos set situacao = 'contratado', agente_id = novo, atualizado_em = now() where id = p_id;
  insert into candidato_eventos (candidato_id, tipo, texto, autor, autor_nome)
  values (p_id, 'contratado', 'Cadastrado como agente', auth.uid(), (select nome from perfis where id = auth.uid()));
  return novo;
end $$;
revoke all on function public.contratar_candidato(uuid) from public, anon;
grant execute on function public.contratar_candidato(uuid) to authenticated;
