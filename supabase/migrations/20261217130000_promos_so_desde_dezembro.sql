-- Promoções no sistema só valem de dezembro/2026 em diante (antes foram pagas fora do sistema).
update public.promo_registros set status_antes = status, status = 'cancelada', motivo = 'Antes de dezembro não conta no sistema (pago fora)', atualizado_em = now()
 where mes_pagamento < '2026-12-01' and status not in ('cancelada', 'recusada');

do $$
declare src text;
begin
  select pg_get_functiondef('public.gerar_promocoes(date)'::regprocedure) into src;
  if position('promoções antes de dezembro/2026' in src) = 0 then
    src := regexp_replace(src, '(\n\s*-- base: contas válidas do período)',
      E'\n  if m_fim < date ''2026-12-01'' then return jsonb_build_object(''gerados'', 0); end if;   -- promoções antes de dezembro/2026 foram pagas fora do sistema\\1');
    if position('promoções antes de dezembro/2026' in src) = 0 then raise exception 'gerar_promocoes mudou; trava não aplicada'; end if;
    execute src;
  end if;
end $$;
