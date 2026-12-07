-- VORA STO · Ocorrências com desconto (multa) que entra no cálculo salarial; quem registra ocorrências;
-- leitura da regra salarial dos agentes pelos heads (para a aba Salário da ficha do agente).

alter table public.ocorrencias add column if not exists desconto numeric(12,2) check (desconto is null or desconto >= 0);

-- quem vê
drop policy if exists oc_fin_sup on public.ocorrencias;
create policy oc_fin_sup on public.ocorrencias for select to authenticated
  using (public.meu_perfil() in ('suporte', 'financeiro'));
drop policy if exists oc_agente on public.ocorrencias;
create policy oc_agente on public.ocorrencias for select to authenticated
  using (public.sou_agente() and agente_id = public.meu_agente() and desconto > 0);

-- quem registra: STO (já tem acesso total), suporte, diretoria e o head da equipe do agente
drop policy if exists oc_criar on public.ocorrencias;
create policy oc_criar on public.ocorrencias for insert to authenticated
  with check (criado_por = auth.uid() and (
    public.meu_perfil() in ('suporte', 'diretoria')
    or (public.meu_perfil() = 'lider' and exists (select 1 from agentes a where a.id = agente_id and a.equipe_id = public.minha_equipe()))));
drop policy if exists oc_editar on public.ocorrencias;
create policy oc_editar on public.ocorrencias for update to authenticated
  using (public.meu_perfil() in ('suporte', 'diretoria') or (public.meu_perfil() = 'lider' and criado_por = auth.uid()))
  with check (public.meu_perfil() in ('suporte', 'diretoria') or (public.meu_perfil() = 'lider' and criado_por = auth.uid()));
grant select, insert, update on public.ocorrencias to authenticated;

-- heads leem a regra salarial dos agentes (salário da equipe na ficha)
drop policy if exists regra_lider on public.remuneracao_agente_regra;
create policy regra_lider on public.remuneracao_agente_regra for select to authenticated using (public.meu_perfil() = 'lider');

