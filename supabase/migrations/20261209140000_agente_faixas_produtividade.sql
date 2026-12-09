-- VORA STO · "Minha produtividade": o agente lê os limites das faixas de tempo falado (baixa e alta).
drop policy if exists agente_config on public.configuracoes;
create policy agente_config on public.configuracoes for select to authenticated
  using (public.sou_agente() and chave in ('head_desconto_liquido_pct', 'meta_individual', 'faixa_baixa_min', 'faixa_alta_min'));
