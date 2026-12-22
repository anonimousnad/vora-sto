-- Cronômetro: a conta cuja HORA da planilha cai dentro do cronômetro já entra validada (sem validação manual).
do $d$ declare f text := pg_get_functiondef('public.relampago_apurar'::regproc); begin
  f := replace(f, $q$'validacao', null,$q$, $q$'validada', null,$q$);
  execute f;
end $d$;
update promo_registros r set status = 'validada', atualizado_em = now() from promocoes p where p.id = r.promocao_id and p.tipo = 'relampago' and r.status = 'validacao';
