-- VORA STO · Tarefas criadas pelos heads: só a diretoria acompanha.
-- Quem vê: o head que criou, o agente que recebeu e a diretoria. O STO e os closers deixam de ver.

create or replace function public.criada_por_head(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = p and perfil = 'lider');
$$;
revoke all on function public.criada_por_head(uuid) from public, anon;
grant execute on function public.criada_por_head(uuid) to authenticated;

drop policy if exists tarefas_admin on public.tarefas;
create policy tarefas_admin on public.tarefas for all to authenticated
  using (public.is_admin() and agente_id is not null and not public.criada_por_head(criado_por))
  with check (public.is_admin() and agente_id is not null);

drop policy if exists tarefas_closer on public.tarefas;
create policy tarefas_closer on public.tarefas for all to authenticated
  using (public.meu_perfil() = 'closer' and agente_id is not null and not public.criada_por_head(criado_por)
         and exists (select 1 from agentes a where a.id = agente_id and a.papel = 'agente' and public.pode_ver_agente(a.id)))
  with check (public.meu_perfil() = 'closer' and agente_id is not null
         and exists (select 1 from agentes a where a.id = agente_id and a.papel = 'agente' and public.pode_ver_agente(a.id)));
