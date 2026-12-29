-- Atrasos na entrada: atraso justificado (advertência ou multa anulada) não conta na ordem do mês.
-- Ordem: 1º atraso nada, 2º advertência, 3º em diante multa — contando só os que não foram justificados.
-- Quando um atraso é justificado, os pendentes seguintes do mês são reordenados (multa pode voltar a advertência).
create or replace function public.ponto_atrasos_reordenar(p_perfil uuid, p_mes date) returns void
language plpgsql security definer set search_path = public as $$
declare b record; x ponto_atrasos; n int := 0; tp text; val numeric; oc uuid; m0 date := date_trunc('month', p_mes)::date; m1 date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
begin
  select nullif(valor->>'multa_atraso', '')::numeric into val from configuracoes where chave = 'ponto_horarios';
  for b in select bt.dia, public.minutos_atraso(bt.perfil_id, bt.dia, bt.hora) mins from ponto_batidas bt
            where bt.perfil_id = p_perfil and bt.tipo = 'entrada' and bt.dia between m0 and m1 order by bt.dia loop
    continue when b.mins <= 0;
    select * into x from ponto_atrasos where perfil_id = p_perfil and dia = b.dia;
    if found and x.status = 'justificada' then continue; end if;   -- anulado: não conta
    n := n + 1;
    if not found or x.status <> 'pendente' then continue; end if;   -- já decidido: conta, mas não muda
    tp := case when n >= 3 then 'multa' when n = 2 then 'advertencia' end;
    oc := x.ocorrencia_id;
    -- sempre solta o atraso antes de apagar a ocorrência: apagar a ocorrência ligada marca o atraso como justificado (ponto_oc_sync)
    if tp is null then
      delete from ponto_atrasos where id = x.id;
      if oc is not null then delete from ocorrencias where id = oc and aplicada_em is null; end if;
    elsif tp <> x.tipo then
      update ponto_atrasos set ordem = n, tipo = tp, valor = case when tp = 'multa' then coalesce(x.valor, val) end, ocorrencia_id = null where id = x.id;
      if oc is not null then delete from ocorrencias where id = oc and aplicada_em is null; perform public.ponto_oc_criar(x.id); end if;
    elsif x.ordem <> n then
      update ponto_atrasos set ordem = n where id = x.id;
    end if;
  end loop;
end $$;
revoke all on function public.ponto_atrasos_reordenar(uuid, date) from public, anon, authenticated;

create or replace function public.ponto_atrasos_apos_justificar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'justificada' and old.status is distinct from 'justificada' then
    perform public.ponto_atrasos_reordenar(new.perfil_id, new.dia);
  end if;
  return null;
end $$;
drop trigger if exists ponto_atrasos_reordena on public.ponto_atrasos;
create trigger ponto_atrasos_reordena after update of status on public.ponto_atrasos
  for each row when (new.status = 'justificada') execute function public.ponto_atrasos_apos_justificar();

-- na batida: a contagem do mês desconta os atrasos justificados
do $d$
declare def text;
begin
  select pg_get_functiondef('public.ponto_atraso_auto()'::regprocedure) into def;
  if def not like '%status = ''justificada''%' then
    def := replace(def, $q$     and public.minutos_atraso(b.perfil_id, b.dia, b.hora) > 0;$q$,
      $q$     and public.minutos_atraso(b.perfil_id, b.dia, b.hora) > 0
     and not exists (select 1 from ponto_atrasos j where j.perfil_id = b.perfil_id and j.dia = b.dia and j.status = 'justificada');$q$);
    if def not like '%status = ''justificada''%' then raise exception 'ponto_atraso_auto: trecho não encontrado'; end if;
    execute def;
  end if;
end $d$;

-- corrige os pendentes de agora
select public.ponto_atrasos_reordenar(perfil_id, dia) from (select distinct perfil_id, date_trunc('month', dia)::date dia from ponto_atrasos where status = 'pendente') s;
