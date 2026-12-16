-- VORA STO · Mês em que a multa de uma ocorrência é descontada na folha.
--   Vazio = mês da ocorrência (como sempre). Preenchido = desconta a partir desse mês
--   (ex.: multa já descontada na folha anterior, fora do sistema).
alter table public.ocorrencias add column if not exists mes_desconto date;
