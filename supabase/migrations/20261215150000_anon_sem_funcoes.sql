-- VORA STO · Blindagem: quem não fez login não executa nenhuma função do banco,
-- exceto as três das telas públicas (primeiro acesso e ficha de admissão, que validam o token do link).
-- Quem está logado continua com o mesmo acesso de antes; o que cada um vê segue o RLS de sempre.

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prokind in ('f', 'p')
              and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    -- quem já executava logado continua executando; as internas (fechadas para todos) continuam fechadas
    if has_function_privilege('authenticated', f.sig, 'execute') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
    execute format('grant execute on function %s to service_role', f.sig);
    execute format('revoke execute on function %s from public, anon', f.sig);
  end loop;
end $$;

-- internas: só o próprio banco usa
revoke execute on function public.pote_calc(date) from authenticated;
revoke execute on function public.doc_regra(uuid) from authenticated;
revoke execute on function public.doc_copiar(uuid, uuid, text) from authenticated;

-- funções novas já nascem fechadas para quem não fez login
alter default privileges in schema public revoke execute on functions from public, anon;
alter default privileges in schema public grant execute on functions to authenticated, service_role;

-- telas públicas (o token do link é a chave)
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('ver_convite', 'ver_admissao', 'enviar_admissao') loop
    execute format('grant execute on function %s to anon', f.sig);
  end loop;
end $$;
