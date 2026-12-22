-- Desempenho: nas regras de acesso, as funções "quem sou eu" (perfil, admin, agente, uid…) passam a ser calculadas
-- uma vez por consulta, e não uma vez por linha. Mesma regra, só mais rápido. Também apura as promoções pelo cron
-- (a cada 5 min) para as telas não precisarem esperar a apuração.
do $d$
declare r record; q text; c text; re text := '(?<![A-Za-z_.])((?:public\.)?(?:is_admin|meu_perfil|tem_acesso|sou_agente|meu_agente|minha_equipe|ve_ponto|gere_ponto|ve_promos|edita_financas|ve_financas|ve_caixa|gere_pessoas|atende_chamados|inv_ve|inv_gere|rs_gerencia|e_ti|chat_pode|feed_publica|class_cria|ve_treino|sac_gere|sac_ve_todos|ve_boletos|gere_boletos|cria_promo|valida_promo|edita_remuneracao|define_codigos|ve_conexao|chat_aud_pode|bate_ponto)\(\)|auth\.uid\(\))';
    n int := 0;
begin
  for r in select schemaname, tablename, policyname, qual, with_check from pg_policies where schemaname = 'public' loop
    q := case when r.qual is not null then regexp_replace(r.qual, re, '(select \1)', 'g') end;
    c := case when r.with_check is not null then regexp_replace(r.with_check, re, '(select \1)', 'g') end;
    if q is distinct from r.qual or c is distinct from r.with_check then
      execute format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename)
        || case when q is not null then format(' using (%s)', q) else '' end
        || case when c is not null then format(' with check (%s)', c) else '' end;
      n := n + 1;
    end if;
  end loop;
  raise notice 'regras otimizadas: %', n;
end $d$;

select cron.unschedule('gerar_promocoes') where exists (select 1 from cron.job where jobname = 'gerar_promocoes');
select cron.schedule('gerar_promocoes', '*/5 * * * *', $c$
  select public.gerar_promocoes(date_trunc('month', now() at time zone 'America/Sao_Paulo')::date);
  select public.gerar_promocoes((date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '1 month')::date)
   where extract(day from now() at time zone 'America/Sao_Paulo') <= 7 $c$);
