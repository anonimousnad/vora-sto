-- VORA STO · estrutura base
-- Só estrutura e regras de acesso. Nenhum dado real fica neste repositório:
-- cadastros, regulamento e dados entram pelo próprio sistema ou pelo SQL Editor do Supabase.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists unaccent with schema extensions;

/* =========================================================
   Cadastros
   ========================================================= */
create table public.equipes (
  id text primary key,                       -- ex.: tit, cla
  nome text not null,
  ativo boolean not null default true,
  ordem int not null default 0
);

create table public.agentes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  papel text not null default 'agente' check (papel in ('agente','closer')),
  equipe_id text references public.equipes(id),      -- agentes
  escopo_equipe_id text references public.equipes(id), -- closers: equipe que atende (null = geral)
  rotulo text,                                        -- ex.: "Geral · Novatos"
  ativo boolean not null default true,
  ordem int not null default 0,
  entrada date,
  avatar_path text,
  criado_em timestamptz not null default now()
);

create table public.agente_ramais (
  id uuid primary key default gen_random_uuid(),
  agente_id uuid not null references public.agentes(id) on delete cascade,
  ramal text not null,
  desde date not null,
  ate date
);
create index on public.agente_ramais (ramal);

create table public.agente_nomes (                    -- nomes alternativos / avatares
  id uuid primary key default gen_random_uuid(),
  agente_id uuid not null references public.agentes(id) on delete cascade,
  nome text not null
);

create table public.ramais_justificados (
  ramal text primary key,
  motivo text not null,
  por uuid references auth.users(id),
  em timestamptz not null default now()
);

create table public.liderancas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  equipe_id text references public.equipes(id),
  ativo boolean not null default true,
  obs text
);

/* Perfis de acesso: 1 por usuário do Supabase Auth */
create table public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  login text not null unique,
  perfil text not null check (perfil in ('admin','lider','diretoria','closer')),
  lideranca_id uuid references public.liderancas(id),
  agente_id uuid references public.agentes(id),       -- closer vinculado
  reserva boolean not null default false,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

/* Links de primeiro acesso / redefinição: guardamos só o hash do token */
create table public.convites (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  tipo text not null default 'primeiro_acesso' check (tipo in ('primeiro_acesso','redefinicao')),
  perfil text not null check (perfil in ('admin','lider','diretoria','closer')),
  lideranca_id uuid references public.liderancas(id),
  agente_id uuid references public.agentes(id),
  usuario_id uuid references auth.users(id),          -- redefinição: conta alvo
  reserva boolean not null default false,
  rotulo text,
  criado_por uuid references auth.users(id),
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null default now() + interval '24 hours',
  usado_em timestamptz,
  usado_por uuid references auth.users(id)
);

create table public.configuracoes (
  chave text primary key,
  valor jsonb not null
);

/* =========================================================
   Produtividade (telefonia)
   ========================================================= */
create table public.importacoes (
  id uuid primary key default gen_random_uuid(),
  arquivo text not null,
  criado_em timestamptz not null default now(),
  linhas int not null default 0,
  novas int not null default 0,
  duplicadas int not null default 0,
  datas date[] not null default '{}',
  por uuid references auth.users(id)
);

-- Linhas brutas do CSV: contêm números de clientes → só a administradora lê.
create table public.chamadas (
  id bigint generated always as identity primary key,
  importacao_id uuid references public.importacoes(id) on delete cascade,
  chave text not null unique,                          -- linha idêntica = duplicada
  data date not null,
  hora time not null,
  origem text, destino text, ramal_destino text, usuario text,
  duracao int not null default 0,
  status char(1) not null,                             -- A atendida · N não atendida · B ocupado
  tipo char(1) not null,                               -- D discador · M manual
  link text
);
create index on public.chamadas (data);

-- Apuração consolidada por agente e dia (o que líderes, diretoria e closers enxergam)
create table public.produtividade_dia (
  data date not null,
  agente_id uuid not null references public.agentes(id) on delete cascade,
  tempo int not null default 0,          -- segundos falados
  contatos int not null default 0,       -- números distintos atendidos
  atendidas int not null default 0,
  discagens int not null default 0,
  horas int[] not null default '{}',     -- discagens por hora (8h–21h)
  atualizado_em timestamptz not null default now(),
  primary key (data, agente_id)
);

create table public.marcacoes_dia (      -- folga, falta, atestado…
  data date not null,
  agente_id uuid not null references public.agentes(id) on delete cascade,
  status text not null,
  por uuid references auth.users(id),
  em timestamptz not null default now(),
  primary key (data, agente_id)
);

/* =========================================================
   Qualidade
   ========================================================= */
create table public.erros_catalogo (
  id int primary key,
  categoria text not null,
  gravidade text not null check (gravidade in ('LEVE','GRAVE','MUITO GRAVE')),
  texto text not null,
  curto text not null,
  ativo boolean not null default true
);

create table public.ocorrencias (
  id uuid primary key default gen_random_uuid(),
  agente_id uuid not null references public.agentes(id),
  cliente text,
  data_ligacao date,
  data_auditoria date not null default current_date,
  erro_id int references public.erros_catalogo(id),
  descricao text,
  observacao text,
  providencia text,
  aplicacao_responsavel text not null default 'sto',  -- 'sto' ou id da liderança
  aplicada_em timestamptz,
  aplicada_por uuid references auth.users(id),
  audio_path text,
  criado_por uuid references auth.users(id),
  criado_em timestamptz not null default now()
);

/* =========================================================
   Feedbacks
   ========================================================= */
create table public.feedbacks (
  id uuid primary key default gen_random_uuid(),
  agente_id uuid not null references public.agentes(id),
  titulo text not null,
  prioridade int not null default 2,                   -- 1 alta · 2 média · 3 baixa
  status text not null default 'pendente' check (status in ('pendente','aplicado','cancelado')),
  responsavel_tipo text not null default 'sto' check (responsavel_tipo in ('sto','lider','closer')),
  responsavel_id uuid references auth.users(id),       -- quem aplica (líder ou closer)
  conteudo jsonb not null default '{}',                -- pontos, exemplos, orientação
  prazo timestamptz,
  aplicado_em timestamptz,
  aplicado_por uuid references auth.users(id),
  observacao_aplicacao text,
  audio_path text,
  criado_por uuid references auth.users(id),
  criado_em timestamptz not null default now()
);

create table public.solicitacoes (
  id uuid primary key default gen_random_uuid(),
  tipo text not null,                                  -- feedback, acompanhamento…
  de uuid references auth.users(id),
  para text not null,                                  -- 'sto' ou id do usuário
  agente_id uuid references public.agentes(id),
  texto text not null,
  status text not null default 'aberta' check (status in ('aberta','respondida','encerrada')),
  resposta text,
  criado_em timestamptz not null default now()
);

/* =========================================================
   Habilidades
   ========================================================= */
create table public.habilidades (
  id int primary key,
  nome text not null,
  ordem int not null default 0,
  descricao text,
  criterios jsonb not null default '[]'
);

create table public.avaliacoes_habilidade (
  id uuid primary key default gen_random_uuid(),
  agente_id uuid not null references public.agentes(id) on delete cascade,
  habilidade_id int not null references public.habilidades(id),
  nota numeric(3,1) not null check (nota between 0 and 5),
  estagio int,
  justificativa text,
  origem text not null default 'rubrica' check (origem in ('rubrica','ajuste')),
  data date not null default current_date,
  por uuid references auth.users(id),
  criado_em timestamptz not null default now()
);

/* =========================================================
   Resultados (planilha Google, enviados pelo Apps Script)
   ========================================================= */
create table public.resultados_contas (
  id uuid primary key default gen_random_uuid(),
  aba text not null,
  linha int not null,
  mes date not null,                                   -- 1º dia do mês
  data date,
  marca text,
  agente_nome text,
  agente_id uuid references public.agentes(id),
  auxiliar_nome text,
  auxiliar_id uuid references public.agentes(id),
  equipe_nome text,
  equipe_id text references public.equipes(id),
  faturamento numeric(12,2),
  potencial text,
  origem text,
  tratativa text,
  primeiro_contato date,
  cadencia int,
  sincronizado_em timestamptz not null default now(),
  unique (aba, linha)
);

create table public.resultados_resumo (                -- metas e leads recebidos, como estão na planilha
  mes date not null,
  chave text not null,                                 -- ex.: meta_equipe:tit, leads:<agente_id>
  valor jsonb not null,
  sincronizado_em timestamptz not null default now(),
  primary key (mes, chave)
);

create table public.closers_produtividade (
  data date not null,
  closer_id uuid not null references public.agentes(id),
  assumidas int not null default 0,
  espelhadas int not null default 0,
  primary key (data, closer_id)
);

/* =========================================================
   Alertas e pendências (só administradora)
   ========================================================= */
create table public.alertas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null,
  referencia text,
  titulo text not null,
  detalhe jsonb not null default '{}',
  status text not null default 'aberto' check (status in ('aberto','resolvido','ignorado')),
  justificativa text,
  criado_em timestamptz not null default now(),
  resolvido_em timestamptz,
  por uuid references auth.users(id)
);

/* =========================================================
   Funções de escopo (usadas pelas regras de acesso)
   ========================================================= */
create or replace function public.meu_perfil() returns text
language sql stable security definer set search_path = public as $$
  select perfil from public.perfis where id = auth.uid() and ativo
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() = 'admin', false)
$$;

-- Equipe que o usuário enxerga: null = todas; '-' = nenhuma
create or replace function public.minha_equipe() returns text
language sql stable security definer set search_path = public as $$
  select case p.perfil
           when 'admin' then null
           when 'diretoria' then null
           when 'lider' then coalesce((select l.equipe_id from public.liderancas l where l.id = p.lideranca_id), '-')
           when 'closer' then (select a.escopo_equipe_id from public.agentes a where a.id = p.agente_id)
         end
  from public.perfis p where p.id = auth.uid() and p.ativo
$$;

create or replace function public.tem_acesso() returns boolean
language sql stable security definer set search_path = public as $$
  select public.meu_perfil() is not null
$$;

create or replace function public.pode_ver_equipe(eq text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.tem_acesso() and (public.minha_equipe() is null or public.minha_equipe() = eq)
$$;

create or replace function public.pode_ver_agente(ag uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.tem_acesso() and (
    public.minha_equipe() is null
    or exists (select 1 from public.agentes a
               where a.id = ag and coalesce(a.equipe_id, a.escopo_equipe_id) = public.minha_equipe())
    or exists (select 1 from public.perfis p where p.id = auth.uid() and p.agente_id = ag)
  )
$$;

/* =========================================================
   Regras de acesso (RLS)
   ========================================================= */
alter table public.equipes enable row level security;
alter table public.agentes enable row level security;
alter table public.agente_ramais enable row level security;
alter table public.agente_nomes enable row level security;
alter table public.ramais_justificados enable row level security;
alter table public.liderancas enable row level security;
alter table public.perfis enable row level security;
alter table public.convites enable row level security;
alter table public.configuracoes enable row level security;
alter table public.importacoes enable row level security;
alter table public.chamadas enable row level security;
alter table public.produtividade_dia enable row level security;
alter table public.marcacoes_dia enable row level security;
alter table public.erros_catalogo enable row level security;
alter table public.ocorrencias enable row level security;
alter table public.feedbacks enable row level security;
alter table public.solicitacoes enable row level security;
alter table public.habilidades enable row level security;
alter table public.avaliacoes_habilidade enable row level security;
alter table public.resultados_contas enable row level security;
alter table public.resultados_resumo enable row level security;
alter table public.closers_produtividade enable row level security;
alter table public.alertas enable row level security;

-- Administradora: tudo, em todas as tabelas
do $$
declare t text;
begin
  foreach t in array array['equipes','agentes','agente_ramais','agente_nomes','ramais_justificados','liderancas',
    'perfis','convites','configuracoes','importacoes','chamadas','produtividade_dia','marcacoes_dia','erros_catalogo',
    'ocorrencias','feedbacks','solicitacoes','habilidades','avaliacoes_habilidade','resultados_contas',
    'resultados_resumo','closers_produtividade','alertas']
  loop
    execute format('create policy admin_tudo on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

-- Leitura geral para quem tem perfil ativo
create policy leitura on public.equipes for select to authenticated using (public.tem_acesso());
create policy leitura on public.liderancas for select to authenticated using (public.tem_acesso());
create policy leitura on public.configuracoes for select to authenticated using (public.tem_acesso());
create policy leitura on public.habilidades for select to authenticated using (public.tem_acesso());
create policy leitura on public.resultados_contas for select to authenticated using (public.tem_acesso());
create policy leitura on public.resultados_resumo for select to authenticated using (public.tem_acesso());
create policy leitura on public.closers_produtividade for select to authenticated using (public.tem_acesso());
create policy leitura on public.erros_catalogo for select to authenticated using (public.meu_perfil() in ('lider','diretoria'));

-- Cadastro de agentes: todos veem a lista (Resultados mostra todos); fichas detalhadas seguem o escopo nas outras tabelas
create policy leitura on public.agentes for select to authenticated using (public.tem_acesso());

-- Próprio perfil
create policy proprio on public.perfis for select to authenticated using (id = auth.uid());

-- Por escopo de equipe
-- Produtividade: líder e diretoria veem todas as equipes; closer vê o próprio escopo
create policy escopo on public.produtividade_dia for select to authenticated
  using (public.meu_perfil() in ('lider','diretoria') or public.pode_ver_agente(agente_id));
create policy escopo on public.marcacoes_dia for select to authenticated
  using (public.meu_perfil() in ('lider','diretoria') or public.pode_ver_agente(agente_id));
create policy escopo on public.avaliacoes_habilidade for select to authenticated using (public.pode_ver_agente(agente_id));
create policy escopo on public.ocorrencias for select to authenticated
  using (public.meu_perfil() in ('lider','diretoria') and public.pode_ver_agente(agente_id));

-- Líder confirma a aplicação de ocorrência atribuída à sua liderança
create policy lider_aplica on public.ocorrencias for update to authenticated
  using (public.meu_perfil() = 'lider'
         and aplicacao_responsavel = (select lideranca_id::text from public.perfis where id = auth.uid()))
  with check (public.meu_perfil() = 'lider');

-- Feedbacks
create policy escopo on public.feedbacks for select to authenticated using (
  public.pode_ver_agente(agente_id) and (
    public.meu_perfil() in ('lider','diretoria')
    or (public.meu_perfil() = 'closer' and (status = 'aplicado' or responsavel_id = auth.uid()))
  ));
create policy responsavel_aplica on public.feedbacks for update to authenticated
  using (responsavel_id = auth.uid()) with check (responsavel_id = auth.uid());

-- Solicitações: quem enviou ou quem recebeu
create policy envolvidos on public.solicitacoes for select to authenticated
  using (de = auth.uid() or para = auth.uid()::text);
create policy criar on public.solicitacoes for insert to authenticated
  with check (public.tem_acesso() and de = auth.uid());
create policy responder on public.solicitacoes for update to authenticated
  using (para = auth.uid()::text) with check (para = auth.uid()::text);

/* =========================================================
   Convites (links de primeiro acesso)
   ========================================================= */
-- Cria o link. Só a administradora (pelo sistema) ou o SQL Editor do Supabase.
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
  tk := encode(gen_random_bytes(24), 'hex');
  insert into public.convites (token_hash, perfil, lideranca_id, agente_id, reserva, rotulo, criado_por)
  values (encode(digest(tk, 'sha256'), 'hex'), p_perfil, p_lideranca, p_agente, coalesce(p_reserva,false), p_rotulo, auth.uid());
  return tk;
end $$;

-- Link de redefinição de senha para uma conta existente
create or replace function public.criar_redefinicao(p_usuario uuid)
returns text
language plpgsql security definer set search_path = public, extensions as $$
declare tk text; pf record;
begin
  if not public.is_admin() and not (auth.uid() is null and session_user in ('postgres','supabase_admin')) then
    raise exception 'Sem permissão.';
  end if;
  select * into pf from public.perfis where id = p_usuario;
  if not found then raise exception 'Conta não encontrada.'; end if;
  tk := encode(gen_random_bytes(24), 'hex');
  insert into public.convites (token_hash, tipo, perfil, usuario_id, criado_por)
  values (encode(digest(tk, 'sha256'), 'hex'), 'redefinicao', pf.perfil, p_usuario, auth.uid());
  return tk;
end $$;

-- O que a tela de primeiro acesso mostra antes de criar a conta (sem expor dados)
create or replace function public.ver_convite(p_token text)
returns table (valido boolean, tipo text, perfil text, equipe text, reserva boolean, rotulo text)
language sql stable security definer set search_path = public, extensions as $$
  select (c.usado_em is null and c.expira_em > now()), c.tipo, c.perfil,
         coalesce((select e.nome from public.liderancas l join public.equipes e on e.id = l.equipe_id where l.id = c.lideranca_id),
                  (select coalesce(a.rotulo, e2.nome) from public.agentes a left join public.equipes e2 on e2.id = a.escopo_equipe_id where a.id = c.agente_id)),
         c.reserva, c.rotulo
  from public.convites c
  where c.token_hash = encode(digest(p_token, 'sha256'), 'hex')
$$;

revoke all on function public.criar_convite(text, uuid, uuid, boolean, text) from public, anon;
revoke all on function public.criar_redefinicao(uuid) from public, anon;
grant execute on function public.criar_convite(text, uuid, uuid, boolean, text) to authenticated;
grant execute on function public.criar_redefinicao(uuid) to authenticated;
grant execute on function public.ver_convite(text) to anon, authenticated;

/* =========================================================
   Armazenamento de áudios e avatares (privados)
   ========================================================= */
insert into storage.buckets (id, name, public) values ('audios', 'audios', false) on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('avatares', 'avatares', false) on conflict (id) do nothing;

-- Caminho dos arquivos: <agente_id>/<arquivo>
create policy audios_admin on storage.objects for all to authenticated
  using (bucket_id in ('audios','avatares') and public.is_admin())
  with check (bucket_id in ('audios','avatares') and public.is_admin());
create policy audios_lider on storage.objects for select to authenticated
  using (bucket_id = 'audios' and public.meu_perfil() = 'lider'
         and public.pode_ver_agente(((storage.foldername(name))[1])::uuid));
create policy avatares_leitura on storage.objects for select to authenticated
  using (bucket_id = 'avatares' and public.tem_acesso());

/* =========================================================
   Configurações padrão (regras do sistema, sem dados pessoais)
   ========================================================= */
insert into public.configuracoes (chave, valor) values
  ('meta_individual', '7'),
  ('faixa_baixa_min', '90'),
  ('faixa_alta_min', '180'),
  ('prazo_feedback_h', '48'),
  ('sem_acompanhamento_dias', '15'),
  ('alerta_cadencia_dias', '7'),
  ('numeros_sistema', '[]')
on conflict (chave) do nothing;
