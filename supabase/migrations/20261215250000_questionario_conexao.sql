-- VORA STO · Questionário de conexão (perfil e expectativas), dentro do sistema.
-- · As perguntas ficam no banco (editáveis), não no código.
-- · Quem vem do treinamento e é aprovado preenche no login, junto com a ficha de admissão.
-- · As respostas ficam ligadas à ficha em Funcionários. Só STO, diretoria e suporte leem (há dados pessoais e financeiros).

create table if not exists public.conexao_perguntas (
  id serial primary key,
  ordem int not null default 0,
  texto text not null,
  ajuda text,
  tipo text not null default 'texto' check (tipo in ('texto', 'multipla', 'escala')),
  opcoes jsonb,
  ativo boolean not null default true
);
create table if not exists public.conexao_respostas (
  id uuid primary key default gen_random_uuid(),
  funcionario_id uuid references public.funcionarios(id) on delete set null,
  perfil_id uuid references public.perfis(id) on delete set null,
  nome_informado text,
  origem text not null default 'sistema' check (origem in ('sistema', 'forms')),
  respondido_em timestamptz not null default now(),
  respostas jsonb not null default '[]'::jsonb        -- [{ "p": pergunta, "r": resposta }] (a pergunta vai junto, como foi feita)
);
create unique index if not exists conexao_resp_perfil on public.conexao_respostas (perfil_id) where perfil_id is not null;
create index if not exists conexao_resp_func on public.conexao_respostas (funcionario_id);

create or replace function public.ve_conexao() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('admin', 'diretoria', 'suporte'), false) $$;
revoke all on function public.ve_conexao() from public, anon;
grant execute on function public.ve_conexao() to authenticated;

alter table public.conexao_perguntas enable row level security;
alter table public.conexao_respostas enable row level security;
drop policy if exists cp_ver on public.conexao_perguntas;
create policy cp_ver on public.conexao_perguntas for select to authenticated using (true);
drop policy if exists cp_ger on public.conexao_perguntas;
create policy cp_ger on public.conexao_perguntas for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists cr_ver on public.conexao_respostas;
create policy cr_ver on public.conexao_respostas for select to authenticated using (public.ve_conexao());
drop policy if exists cr_ligar on public.conexao_respostas;
create policy cr_ligar on public.conexao_respostas for update to authenticated using (public.ve_conexao()) with check (public.ve_conexao());
grant select, insert, update, delete on public.conexao_perguntas to authenticated;
grant select, update on public.conexao_respostas to authenticated;
grant usage, select on sequence public.conexao_perguntas_id_seq to authenticated;

-- o agente aprovado no treinamento ainda não respondeu?
create or replace function public.conexao_pendente() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis p join candidatos c on c.id = p.candidato_id
                  where p.id = auth.uid() and p.perfil = 'agente' and c.situacao = 'contratado')
     and not exists (select 1 from conexao_respostas r where r.perfil_id = auth.uid())
     and exists (select 1 from conexao_perguntas where ativo) $$;
revoke all on function public.conexao_pendente() from public, anon;
grant execute on function public.conexao_pendente() to authenticated;

-- envio pelo próprio agente: grava as respostas com o texto das perguntas e liga à ficha dele
create or replace function public.enviar_conexao(p_respostas jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare pf perfis; fid uuid; faltam int;
begin
  select * into pf from perfis where id = auth.uid();
  if pf.id is null or pf.perfil <> 'agente' then raise exception 'Só o agente responde o próprio questionário.'; end if;
  if exists (select 1 from conexao_respostas where perfil_id = pf.id) then raise exception 'Você já respondeu o questionário.'; end if;
  select count(*) into faltam from conexao_perguntas q where q.ativo
     and coalesce(trim((select x->>'r' from jsonb_array_elements(p_respostas) x where (x->>'id')::int = q.id limit 1)), '') = '';
  if faltam > 0 then raise exception 'Responda todas as perguntas (faltam %).', faltam; end if;
  select f.id into fid from funcionarios f where f.perfil_id = pf.id or (pf.agente_id is not null and f.agente_id = pf.agente_id) order by (f.perfil_id = pf.id) desc limit 1;
  insert into conexao_respostas (funcionario_id, perfil_id, nome_informado, origem, respostas)
  values (fid, pf.id, coalesce(nullif(trim(pf.avatar), ''), pf.nome), 'sistema',
          (select coalesce(jsonb_agg(jsonb_build_object('p', q.texto, 'r', trim(x->>'r')) order by q.ordem, q.id), '[]'::jsonb)
             from conexao_perguntas q join jsonb_array_elements(p_respostas) x on (x->>'id')::int = q.id where q.ativo));
end $$;
revoke all on function public.enviar_conexao(jsonb) from public, anon;
grant execute on function public.enviar_conexao(jsonb) to authenticated;

-- a ficha nasce depois do questionário (admissão enviada depois): liga as respostas soltas do mesmo agente
create or replace function public.ligar_conexao_na_ficha() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update conexao_respostas r set funcionario_id = new.id
   where r.funcionario_id is null and r.perfil_id is not null
     and (r.perfil_id = new.perfil_id or r.perfil_id in (select id from perfis where new.agente_id is not null and agente_id = new.agente_id));
  return new;
end $$;
drop trigger if exists ligar_conexao_ficha on public.funcionarios;
create trigger ligar_conexao_ficha after insert or update of perfil_id, agente_id on public.funcionarios
  for each row execute function public.ligar_conexao_na_ficha();
