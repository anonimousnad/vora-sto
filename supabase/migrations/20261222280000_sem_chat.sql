-- O chat saiu do sistema. Os dados ficam guardados; param as rotinas e o tempo real do chat (menos carga no servidor).
do $d$
declare t text;
begin
  foreach t in array array['chat_amizades','chat_chamada_part','chat_chamadas','chat_conversas','chat_fixadas','chat_msgs','chat_part','chat_perfis','chat_reacoes','chat_votos'] loop
    if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime drop table public.%I', t);
    end if;
  end loop;
end $d$;
select cron.unschedule(jobname) from cron.job where jobname in ('chat_limpeza', 'chat_lixo');
