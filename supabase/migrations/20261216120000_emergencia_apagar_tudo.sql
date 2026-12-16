-- VORA STO · Botão de emergência da diretoria (suspeita de vazamento de dados).
--   A diretoria cria uma chave de segurança (só o hash fica no banco; nem o STO vê).
--   Disparo (função de borda "emergencia", com frase + chave + senha da própria conta):
--     apaga as contas de todos, menos a de quem disparou (que vira administradora), desliga a planilha
--     e apaga todos os dados do sistema e os arquivos. Ficam só tabelas de configuração sem dados pessoais.
--   As funções que apagam só rodam com a chave de serviço (pela função de borda), nunca pelo navegador.

create table if not exists public.seguranca_chave (
  id int primary key default 1 check (id = 1),
  hash text not null,
  definida_por text, definida_em timestamptz not null default now(),
  disparado_em timestamptz
);
alter table public.seguranca_chave enable row level security;   -- sem política: ninguém lê pelo navegador
revoke all on public.seguranca_chave from anon, authenticated;

-- a diretoria sabe se já existe chave (sem ver a chave)
create or replace function public.emergencia_tem_chave() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() = 'diretoria', false) and exists (select 1 from seguranca_chave) $$;

-- criar ou trocar a chave: só a diretoria; para trocar, precisa da chave atual
create or replace function public.emergencia_definir_chave(p_nova text, p_atual text default null) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare h text;
begin
  if coalesce(public.meu_perfil(), '') <> 'diretoria' then raise exception 'Só a diretoria define a chave de segurança.'; end if;
  if length(coalesce(p_nova, '')) < 12 then raise exception 'A chave precisa de pelo menos 12 caracteres.'; end if;
  select hash into h from seguranca_chave where id = 1;
  if h is not null and (p_atual is null or crypt(p_atual, h) <> h) then raise exception 'A chave atual não confere.'; end if;
  insert into seguranca_chave (id, hash, definida_por, definida_em) values (1, crypt(p_nova, gen_salt('bf', 10)), (select nome from perfis where id = auth.uid()), now())
  on conflict (id) do update set hash = excluded.hash, definida_por = excluded.definida_por, definida_em = now();
end $$;

-- conferência da chave (só a função de borda chama)
create or replace function public.emergencia_conferir_chave(p_chave text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select coalesce((select crypt(coalesce(p_chave, ''), hash) = hash from seguranca_chave where id = 1), false) $$;

-- apaga todos os dados; mantém a conta de quem disparou, agora como administradora
create or replace function public.emergencia_apagar_dados(p_manter uuid) returns int
language plpgsql security definer set search_path = public as $$
declare t record; n int := 0; nome_m text; login_m text;
  manter text[] := array['seguranca_chave', 'erros_catalogo', 'habilidades', 'fin_categorias', 'inv_categorias', 'inv_locais',
                         'setores', 'remuneracao_agente_regra', 'comissoes_regras', 'conexao_perguntas', 'configuracoes'];
begin
  select nome, login into nome_m, login_m from perfis where id = p_manter;
  if login_m is null then raise exception 'Conta que fica não encontrada.'; end if;
  for t in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
            where s.nspname = 'public' and c.relkind in ('r', 'p') and c.relname <> all (manter) loop
    execute format('truncate table public.%I restart identity cascade', t.relname); n := n + 1;
  end loop;
  insert into perfis (id, nome, login, perfil, ativo) values (p_manter, nome_m, login_m, 'admin', true);
  update seguranca_chave set disparado_em = now() where id = 1;
  return n;
end $$;

revoke all on function public.emergencia_conferir_chave(text), public.emergencia_apagar_dados(uuid) from public, anon, authenticated;
grant execute on function public.emergencia_conferir_chave(text), public.emergencia_apagar_dados(uuid) to service_role;
revoke all on function public.emergencia_tem_chave(), public.emergencia_definir_chave(text, text) from public, anon;
grant execute on function public.emergencia_tem_chave(), public.emergencia_definir_chave(text, text) to authenticated;
