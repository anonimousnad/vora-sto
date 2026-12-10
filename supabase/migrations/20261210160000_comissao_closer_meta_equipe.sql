-- VORA STO · Comissão dos closers: % sobre o faturamento, maior quando a meta é batida.
--   Padrão: 2% do faturamento da equipe; 3% quando a equipe bate a meta de contas da planilha (closer geral: meta somada das equipes).
--   Por closer (Financeiro): % próprios, meta por agente (cada agente escolhido precisa chegar ao número de contas com ele como auxílio)
--   e faturamento pelos auxílios. As metas que o closer definia (metas_closer) deixam de valer para a comissão.
insert into public.configuracoes (chave, valor) values ('closer_pct_base', '2'), ('closer_pct_meta_equipe', '3') on conflict (chave) do nothing;

alter table public.agentes add column if not exists meta_por_agente int check (meta_por_agente is null or meta_por_agente > 0);
alter table public.agentes add column if not exists pct_base numeric(5,2) check (pct_base is null or pct_base between 0 and 100);
alter table public.agentes add column if not exists pct_meta numeric(5,2) check (pct_meta is null or pct_meta between 0 and 100);

drop function if exists public.definir_regra_closer(uuid, uuid[], boolean);
create or replace function public.definir_regra_closer(p_closer uuid, p_agentes uuid[], p_fat_auxilios boolean,
                                                       p_meta_por_agente int default null, p_pct_base numeric default null, p_pct_meta numeric default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.edita_remuneracao() then raise exception 'Sem permissão.'; end if;
  update agentes set meta_agentes = case when coalesce(array_length(p_agentes, 1), 0) = 0 then null else p_agentes end,
                     fat_auxilios = coalesce(p_fat_auxilios, false),
                     meta_por_agente = case when coalesce(array_length(p_agentes, 1), 0) = 0 then null else p_meta_por_agente end,
                     pct_base = p_pct_base, pct_meta = p_pct_meta
   where id = p_closer and papel = 'closer';
  if not found then raise exception 'Closer não encontrado.'; end if;
end $$;
revoke all on function public.definir_regra_closer(uuid, uuid[], boolean, int, numeric, numeric) from public, anon;
grant execute on function public.definir_regra_closer(uuid, uuid[], boolean, int, numeric, numeric) to authenticated;
