-- VORA STO · Plano de comissão dos agentes (faixas por contas + GOALs cumulativos), sobre o faturamento líquido.
--   Faixa: o percentual da maior faixa alcançada incide sobre todo o líquido das contas do mês.
--   GOAL: cada meta de contas alcançada soma o seu prêmio; os anteriores continuam valendo.
--   Diretoria, financeiro e suporte alteram em "Regras de remuneração".

alter table public.remuneracao_agente_regra add column if not exists faixas jsonb;   -- [{"min": 0, "pct": 8}, …]
alter table public.remuneracao_agente_regra add column if not exists goals jsonb;    -- [{"contas": 5, "valor": 100}, …]

insert into public.remuneracao_agente_regra (id) values (1) on conflict do nothing;
update public.remuneracao_agente_regra set
  faixas = '[{"min":0,"pct":8},{"min":8,"pct":10},{"min":11,"pct":12},{"min":14,"pct":14},{"min":17,"pct":15}]'::jsonb,
  goals  = '[{"contas":5,"valor":100},{"contas":8,"valor":150},{"contas":11,"valor":250},{"contas":14,"valor":400},{"contas":17,"valor":500}]'::jsonb,
  comissao_pct = null, atualizado_em = now()
where id = 1 and faixas is null;
