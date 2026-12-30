-- Atrasos x Ocorrências:
-- 1) ao reordenar, a descrição da ocorrência acompanha o nº do atraso ("3º atraso no mês...");
-- 2) acerta as descrições que ficaram com o número antigo;
-- 3) advertências de atraso já aplicadas sem ocorrência ganham a ocorrência (aplicada), para aparecerem no histórico.
do $d$
declare def text;
begin
  select pg_get_functiondef('public.ponto_atrasos_reordenar(uuid,date)'::regprocedure) into def;
  if def not like '%º atraso%' then
    def := replace(def, $q$    elsif x.ordem <> n then
      update ponto_atrasos set ordem = n where id = x.id;$q$, $q$    elsif x.ordem <> n then
      update ponto_atrasos set ordem = n where id = x.id;
      if oc is not null then update ocorrencias set descricao = regexp_replace(descricao, '^\d+º atraso', n || 'º atraso') where id = oc; end if;$q$);
    if def not like '%º atraso%' then raise exception 'ponto_atrasos_reordenar: trecho não encontrado'; end if;
    execute def;
  end if;
end $d$;

update ocorrencias o set descricao = regexp_replace(o.descricao, '^\d+º atraso', t.ordem || 'º atraso')
  from ponto_atrasos t
 where t.ocorrencia_id = o.id and o.origem = 'ponto' and o.descricao ~ '^\d+º atraso' and o.descricao !~ ('^' || t.ordem || 'º atraso');

do $d$
declare x record; oc uuid;
begin
  for x in select id, decidido_em, decidido_por from ponto_atrasos where tipo = 'advertencia' and status = 'enviada' and ocorrencia_id is null loop
    oc := public.ponto_oc_criar(x.id);
    if oc is not null then update ocorrencias set aplicada_em = coalesce(x.decidido_em, now()), aplicada_por = x.decidido_por where id = oc; end if;
  end loop;
end $d$;
