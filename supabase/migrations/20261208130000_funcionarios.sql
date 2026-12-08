-- VORA STO · Gestão de funcionários: cadastro, formulário de admissão por link, setores, salário inicial e férias.
--   Suporte vê e edita tudo. Diretoria vê todos os funcionários e setores. Head vê só os da própria equipe.
--   Salário inicial: o suporte cadastra; head (da equipe) e diretoria também podem editar. STO não acessa.
--   O funcionário preenche o formulário por um link de uso único, sem login (sem admissão e sem salário);
--   o envio entra como "aguardando conferência" e o suporte completa setor, equipe, admissão e salário.

create table if not exists public.setores (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (length(trim(nome)) between 1 and 60),
  ordem int not null default 0,
  por_equipe boolean not null default false,          -- setor dividido em equipes (Operacional: Clã e Titanium)
  ativo boolean not null default true
);
insert into public.setores (nome, ordem, por_equipe) values ('STO', 1, false), ('TI', 2, false), ('Operacional', 3, true), ('Suporte', 4, false)
on conflict (nome) do nothing;

create table if not exists public.funcionarios (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 2 and 120),
  nascimento date,
  cpf text unique check (cpf is null or cpf ~ '^\d{11}$'),
  telefone text, email text,
  cep text, logradouro text, numero text, complemento text, bairro text, cidade text, uf text,
  avatar text,                                         -- nome do avatar no sistema
  emergencia_nome text, emergencia_telefone text, emergencia_parentesco text,
  setor_id uuid references public.setores(id),
  equipe_id text references public.equipes(id),       -- só no setor dividido em equipes
  salario numeric(12,2) check (salario is null or salario >= 0),   -- salário inicial
  admissao date, desligamento date,
  status text not null default 'ativo' check (status in ('pendente', 'ativo', 'desligado')),
  origem text not null default 'suporte' check (origem in ('formulario', 'suporte')),
  consentimento_em timestamptz,                        -- aceite do uso dos dados (formulário)
  obs text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- férias: períodos gozados/agendados e ajustes de saldo (positivos ou negativos)
create table if not exists public.ferias (
  id uuid primary key default gen_random_uuid(),
  funcionario_id uuid not null references public.funcionarios(id) on delete cascade,
  tipo text not null check (tipo in ('gozo', 'ajuste')),
  inicio date, fim date,
  dias int not null,
  obs text,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  check (tipo = 'ajuste' or (inicio is not null and fim is not null and fim >= inicio and dias > 0))
);
create index if not exists ferias_func on public.ferias (funcionario_id);

-- links de admissão (uso único, 7 dias)
create table if not exists public.admissao_links (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  nome_previsto text,
  expira_em timestamptz not null default now() + interval '7 days',
  usado_em timestamptz,
  funcionario_id uuid references public.funcionarios(id) on delete set null,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now()
);

create or replace function public.gere_pessoas() returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(public.meu_perfil() = 'suporte', false) $$;
-- quem pode ver o funcionário: suporte e diretoria todos; head só os da própria equipe
create or replace function public.ve_funcionario(p_equipe text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('suporte', 'diretoria'), false)
      or (public.meu_perfil() = 'lider' and p_equipe is not null and p_equipe = public.minha_equipe()) $$;
grant execute on function public.gere_pessoas() to authenticated;
grant execute on function public.ve_funcionario(text) to authenticated;

alter table public.setores enable row level security;
alter table public.funcionarios enable row level security;
alter table public.ferias enable row level security;
alter table public.admissao_links enable row level security;

drop policy if exists setores_ver on public.setores;
create policy setores_ver on public.setores for select to authenticated using (coalesce(public.meu_perfil() in ('suporte', 'diretoria', 'lider'), false));
drop policy if exists setores_ger on public.setores;
create policy setores_ger on public.setores for all to authenticated using (public.gere_pessoas()) with check (public.gere_pessoas());
drop policy if exists func_ger on public.funcionarios;
create policy func_ger on public.funcionarios for all to authenticated using (public.gere_pessoas()) with check (public.gere_pessoas());
drop policy if exists func_ver on public.funcionarios;
create policy func_ver on public.funcionarios for select to authenticated using (public.ve_funcionario(equipe_id));
drop policy if exists ferias_ger on public.ferias;
create policy ferias_ger on public.ferias for all to authenticated using (public.gere_pessoas()) with check (public.gere_pessoas());
drop policy if exists ferias_ver on public.ferias;
create policy ferias_ver on public.ferias for select to authenticated
  using (exists (select 1 from public.funcionarios f where f.id = funcionario_id and public.ve_funcionario(f.equipe_id)));
drop policy if exists adm_links_ger on public.admissao_links;
create policy adm_links_ger on public.admissao_links for all to authenticated using (public.gere_pessoas()) with check (public.gere_pessoas());

revoke all on public.setores, public.funcionarios, public.ferias, public.admissao_links from anon;
grant select, insert, update, delete on public.setores, public.funcionarios, public.ferias, public.admissao_links to authenticated;

-- CPF com dígitos verificadores
create or replace function public.cpf_valido(p text) returns boolean
language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(p, ''), '\D', '', 'g'); s int; r int; i int;
begin
  if length(d) <> 11 or d ~ '^(\d)\1{10}$' then return false; end if;
  for k in 9..10 loop
    s := 0;
    for i in 1..k loop s := s + substr(d, i, 1)::int * (k + 2 - i); end loop;
    r := (s * 10) % 11; if r = 10 then r := 0; end if;
    if r <> substr(d, k + 1, 1)::int then return false; end if;
  end loop;
  return true;
end $$;

create or replace function public.func_cpf_check() returns trigger language plpgsql as $$
begin
  if new.cpf is not null then
    new.cpf := regexp_replace(new.cpf, '\D', '', 'g');
    if not public.cpf_valido(new.cpf) then raise exception 'CPF inválido.'; end if;
  end if;
  new.atualizado_em := now();
  return new;
end $$;
drop trigger if exists func_cpf on public.funcionarios;
create trigger func_cpf before insert or update on public.funcionarios for each row execute function public.func_cpf_check();

-- suporte gera o link
create or replace function public.criar_link_admissao(p_nome text default null) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare tk text;
begin
  if not public.gere_pessoas() then raise exception 'Só o suporte gera links de admissão.'; end if;
  tk := encode(gen_random_bytes(24), 'hex');
  insert into admissao_links (token_hash, nome_previsto) values (encode(digest(tk, 'sha256'), 'hex'), nullif(trim(p_nome), ''));
  return tk;
end $$;

-- quem abre o link (sem login) só descobre se ele vale e o nome previsto
create or replace function public.ver_admissao(p_token text) returns table (valido boolean, nome_previsto text)
language sql stable security definer set search_path = public, extensions as $$
  select (l.usado_em is null and l.expira_em > now()), l.nome_previsto
  from admissao_links l where l.token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')
$$;

-- envio do formulário: grava o funcionário como "aguardando conferência" e queima o link
create or replace function public.enviar_admissao(p_token text, p jsonb) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare l admissao_links; novo uuid; v_cpf text := regexp_replace(coalesce(p->>'cpf', ''), '\D', '', 'g');
begin
  select * into l from admissao_links where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') for update;
  if not found or l.usado_em is not null or l.expira_em <= now() then raise exception 'Link inválido, expirado ou já usado.'; end if;
  if length(trim(coalesce(p->>'nome', ''))) < 2 then raise exception 'Informe o nome completo.'; end if;
  if not public.cpf_valido(v_cpf) then raise exception 'CPF inválido.'; end if;
  if exists (select 1 from funcionarios f where f.cpf = v_cpf) then raise exception 'Este CPF já está cadastrado. Fale com o suporte.'; end if;
  if (p->>'nascimento') is null or (p->>'nascimento')::date > current_date - interval '14 years' then raise exception 'Confira a data de nascimento.'; end if;
  if coalesce((p->>'consentimento')::boolean, false) is not true then raise exception 'É preciso autorizar o uso dos dados para a admissão.'; end if;
  insert into funcionarios (nome, nascimento, cpf, telefone, email, cep, logradouro, numero, complemento, bairro, cidade, uf, avatar,
                            emergencia_nome, emergencia_telefone, emergencia_parentesco, status, origem, consentimento_em)
  values (left(trim(p->>'nome'), 120), (p->>'nascimento')::date, v_cpf, left(p->>'telefone', 30), left(p->>'email', 120),
          left(regexp_replace(coalesce(p->>'cep', ''), '\D', '', 'g'), 8), left(p->>'logradouro', 160), left(p->>'numero', 20), left(p->>'complemento', 80),
          left(p->>'bairro', 80), left(p->>'cidade', 80), left(upper(p->>'uf'), 2), left(p->>'avatar', 60),
          left(p->>'emergencia_nome', 120), left(p->>'emergencia_telefone', 30), left(p->>'emergencia_parentesco', 40), 'pendente', 'formulario', now())
  returning id into novo;
  update admissao_links set usado_em = now(), funcionario_id = novo where id = l.id;
  return true;
end $$;

revoke all on function public.criar_link_admissao(text) from public, anon;
grant execute on function public.criar_link_admissao(text) to authenticated;
grant execute on function public.ver_admissao(text) to anon, authenticated;
grant execute on function public.enviar_admissao(text, jsonb) to anon, authenticated;
grant execute on function public.cpf_valido(text) to anon, authenticated;

-- salário inicial: suporte, diretoria ou o head da equipe do funcionário
create or replace function public.definir_salario(p_id uuid, p_valor numeric) returns void
language plpgsql security definer set search_path = public as $$
declare eq text;
begin
  select equipe_id into eq from funcionarios where id = p_id;
  if not found then raise exception 'Funcionário não encontrado.'; end if;
  if not (public.meu_perfil() in ('suporte', 'diretoria') or (public.meu_perfil() = 'lider' and eq is not null and eq = public.minha_equipe())) then
    raise exception 'Sem permissão para editar o salário deste funcionário.';
  end if;
  if p_valor is not null and p_valor < 0 then raise exception 'Valor inválido.'; end if;
  update funcionarios set salario = p_valor where id = p_id;
end $$;
revoke all on function public.definir_salario(uuid, numeric) from public, anon;
grant execute on function public.definir_salario(uuid, numeric) to authenticated;
