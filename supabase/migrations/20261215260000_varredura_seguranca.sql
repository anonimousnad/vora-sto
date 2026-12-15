-- VORA STO · Varredura de segurança (15/12)
-- 1) Devolve à planilha (Apps Script) o envio de resultados: sync_resultados é chamada sem login e valida o token da integração.
--    A blindagem do 104 tinha fechado essa porta junto com as outras.
-- 2) Fecha as funções criadas depois do 104 que ainda aceitavam chamada sem login, e o padrão do Postgres que abria
--    toda função nova para todos (era global, não por esquema).
-- 3) Sem login não há acesso direto a nenhuma tabela (as regras por perfil já bloqueavam; agora nem a permissão existe).
-- 4) Fixa o search_path das funções auxiliares que o verificador do Supabase apontou.

do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prokind in ('f', 'p')
              and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    if f.proname in ('ver_convite', 'ver_admissao', 'enviar_admissao', 'sync_resultados') then
      execute format('grant execute on function %s to anon', f.sig);
    end if;
  end loop;
end $$;

-- funções novas nascem fechadas (o padrão "todos executam" é global no Postgres)
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon;
alter default privileges in schema public grant execute on functions to authenticated, service_role;

-- tabelas e sequências: nada para quem não fez login
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

-- search_path fixo nas auxiliares
do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prokind = 'f' and p.proconfig is null
              and p.proname in ('mais_dias_uteis', 'func_cpf_check', 'cpf_valido', 'cadencia_valida', 'sigla_perfil', 'agora', 'sigla_cargo', 'nome_chave', 'chamado_nivel') loop
    execute format('alter function %s set search_path = public', f.sig);
  end loop;
end $$;
