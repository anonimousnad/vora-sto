-- Cronômetro sem tempo real: a tela confere a cada 30 s. Tira a última tabela da publicação (alivia o servidor).
do $d$ begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'promocoes') then
    alter publication supabase_realtime drop table public.promocoes;
  end if;
end $d$;
