-- VORA STO · Ocorrências do T.I. (equipamento: mau uso, quebra, perda…).
--   O T.I. registra advertência ou multa para agentes e closers e vê só as ocorrências lançadas pelo T.I.
--   A multa pode ser descontada de uma vez ou parcelada (parcelas mensais a partir do mês da ocorrência) e vai para a folha.
alter table public.ocorrencias add column if not exists parcelas int not null default 1;
alter table public.ocorrencias drop constraint if exists ocorrencias_parcelas_check;
alter table public.ocorrencias add constraint ocorrencias_parcelas_check check (parcelas between 1 and 12);
alter table public.ocorrencias add column if not exists origem text not null default 'operacao';
alter table public.ocorrencias drop constraint if exists ocorrencias_origem_check;
alter table public.ocorrencias add constraint ocorrencias_origem_check check (origem in ('operacao', 'ti'));

drop policy if exists oc_ti_ver on public.ocorrencias;
create policy oc_ti_ver on public.ocorrencias for select to authenticated using (public.meu_perfil() = 'ti' and origem = 'ti');
drop policy if exists oc_ti_criar on public.ocorrencias;
create policy oc_ti_criar on public.ocorrencias for insert to authenticated
  with check (public.meu_perfil() = 'ti' and origem = 'ti' and tipo = 'administrativa' and criado_por = auth.uid());
drop policy if exists oc_ti_editar on public.ocorrencias;
create policy oc_ti_editar on public.ocorrencias for update to authenticated
  using (public.meu_perfil() = 'ti' and origem = 'ti') with check (public.meu_perfil() = 'ti' and origem = 'ti' and tipo = 'administrativa');
drop policy if exists oc_ti_apagar on public.ocorrencias;
create policy oc_ti_apagar on public.ocorrencias for delete to authenticated using (public.meu_perfil() = 'ti' and origem = 'ti' and criado_por = auth.uid());

-- o T.I. escolhe a pessoa (agentes e closers ativos, pelo nome no sistema)
create or replace function public.ti_pessoas() returns table(id uuid, nome text, papel text, equipe text)
language sql stable security definer set search_path = public as $$
  select a.id, a.nome, a.papel, coalesce(e.nome, a.rotulo, '')
    from agentes a left join equipes e on e.id = coalesce(a.equipe_id, a.escopo_equipe_id)
   where a.ativo and a.papel in ('agente', 'closer') and public.meu_perfil() = 'ti'
   order by a.nome $$;
revoke all on function public.ti_pessoas() from public, anon;
grant execute on function public.ti_pessoas() to authenticated;
