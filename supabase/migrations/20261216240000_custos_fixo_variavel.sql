-- Caixa: cada categoria de saída é custo fixo ou variável (aba Custos do caixa).
alter table public.fin_categorias add column if not exists natureza text check (natureza in ('fixo', 'variavel'));
update public.fin_categorias set natureza = case when nome in ('Salários', 'Aluguel', 'Energia', 'Água', 'Internet e telefonia', 'Impostos e taxas') then 'fixo' else 'variavel' end
 where tipo = 'saida' and natureza is null;
