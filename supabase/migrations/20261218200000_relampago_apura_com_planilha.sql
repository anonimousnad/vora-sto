-- Cronômetro relâmpago: apura assim que a planilha chega (além da conferência a cada 5 minutos),
-- para o agente ver o aviso de prêmio o quanto antes. Nunca atrapalha a importação da planilha.
create or replace function public.relampago_apos_planilha() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from promocoes where tipo = 'relampago' and ativo and (parametros->>'ini')::timestamptz > now() - interval '3 days') then
    begin perform public.relampago_apurar(); exception when others then null; end;
  end if;
  return null;
end $$;
revoke all on function public.relampago_apos_planilha() from public, anon, authenticated;
drop trigger if exists relampago_apos_planilha on public.resultados_contas;
create trigger relampago_apos_planilha after insert on public.resultados_contas for each statement execute function public.relampago_apos_planilha();
