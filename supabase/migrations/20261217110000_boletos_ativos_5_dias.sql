-- Cliente ativo fica 5 dias na aba Ativados e depois é apagado do banco (o sistema não guarda base de clientes ativos).
-- Registros excluídos (cancelados) também são apagados.
create extension if not exists pg_cron;

create or replace function public.limpar_boletos_antigos()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from boletos_negados
   where (situacao = 'ativado' and ativado_em < now() - interval '5 days')
      or situacao = 'cancelado';
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.limpar_boletos_antigos() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'limpar_boletos_antigos';
select cron.schedule('limpar_boletos_antigos', '15 * * * *', 'select public.limpar_boletos_antigos()');

-- a lista já esconde o ativo depois de 5 dias, mesmo antes da limpeza rodar
do $$
declare src text;
begin
  select pg_get_functiondef('public.boletos_lista(text)'::regprocedure) into src;
  src := replace(src, 'where public.ve_boletos() and b.situacao <> ''cancelado''',
                      'where public.ve_boletos() and b.situacao <> ''cancelado''
     and not (b.situacao = ''ativado'' and b.ativado_em < now() - interval ''5 days'')');
  execute src;
end $$;
