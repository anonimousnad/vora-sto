-- VORA STO · Comissão do head: 12% do líquido da equipe; 15% no mês em que a equipe bate a meta de contas.
--   Os dois percentuais ficam em configurações (o STO e o financeiro alteram em "Regras de remuneração").
insert into public.configuracoes (chave, valor) values ('head_comissao_pct', '12'::jsonb)
on conflict (chave) do update set valor = '12'::jsonb where public.configuracoes.valor = '20'::jsonb;
insert into public.configuracoes (chave, valor) values ('head_comissao_meta_pct', '15'::jsonb) on conflict (chave) do nothing;
