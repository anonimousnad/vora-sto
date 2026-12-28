-- Heads: leem a regra salarial individual dos agentes da própria equipe (antes a aba Salário da ficha usava só a regra geral para eles).
drop policy if exists ra_lider on public.remuneracao_agente;
create policy ra_lider on public.remuneracao_agente for select to authenticated
  using ((select public.meu_perfil()) = 'lider' and exists (select 1 from public.agentes a where a.id = remuneracao_agente.agente_id and a.equipe_id = (select public.minha_equipe())));
