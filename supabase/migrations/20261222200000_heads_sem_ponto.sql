-- Heads não batem ponto: saem do ponto, das faltas, dos atrasos e da recorrência de pausas.
do $d$
declare f text; def text;
begin
  foreach f in array array['ponto_atraso_auto', 'ponto_pausas_recorrencia', 'bate_ponto', 'ponto_pessoas', 'ponto_faltas'] loop
    select pg_get_functiondef(p.oid) into def from pg_proc p where p.proname = f and p.pronamespace = 'public'::regnamespace;
    if def is null then continue; end if;
    def := replace(def, '(''agente'', ''closer'', ''suporte'', ''lider'', ''admin'')', '(''agente'', ''closer'', ''suporte'', ''admin'')');
    execute def;
  end loop;
end $d$;

-- atrasos que já tinham sido gerados para heads (e as ocorrências ligadas a eles) saem
create temp table _oc_heads on commit drop as
  select a.ocorrencia_id id from public.ponto_atrasos a join public.perfis p on p.id = a.perfil_id
   where p.perfil = 'lider' and a.ocorrencia_id is not null;
delete from public.ponto_atrasos a using public.perfis p where p.id = a.perfil_id and p.perfil = 'lider';
delete from public.ocorrencias o using _oc_heads h where o.id = h.id and o.origem = 'ponto';
