-- VORA STO · Tarefas para si mesmo (qualquer perfil) e contagem de vendas para os avisos de quem gerencia.

-- cada pessoa cria, edita e exclui as próprias tarefas (para si mesma)
drop policy if exists tarefas_proprias on public.tarefas;
create policy tarefas_proprias on public.tarefas for all to authenticated
  using (criado_por = auth.uid() and (para_perfil = auth.uid() or (public.sou_agente() and agente_id = public.meu_agente())))
  with check (criado_por = auth.uid() and (para_perfil = auth.uid() or (public.sou_agente() and agente_id = public.meu_agente())));

/* vendas do dia para os avisos: head vê a própria equipe; STO e diretoria veem a empresa.
   Devolve o total e as últimas contas (agente, equipe, valor, hora) — nada de cliente. */
create or replace function public.vendas_hoje() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare eq text; hoje date := (now() at time zone 'America/Sao_Paulo')::date; r jsonb;
begin
  if public.meu_perfil() = 'lider' then eq := public.minha_equipe(); if eq is null then return null; end if;
  elsif not (public.is_admin() or public.meu_perfil() = 'diretoria') then return null; end if;
  select jsonb_build_object('total', count(*), 'faturamento', coalesce(sum(c.faturamento), 0),
    'ultimas', coalesce((select jsonb_agg(x) from (
        select coalesce(a.nome, c2.agente_nome) agente, e.nome equipe, c2.faturamento valor, to_char(c2.hora, 'HH24:MI') hora
          from resultados_contas c2 left join agentes a on a.id = c2.agente_id left join equipes e on e.id = c2.equipe_id
         where c2.data = hoje and (eq is null or c2.equipe_id = eq)
         order by c2.hora desc nulls last, c2.linha desc limit 5) x), '[]'::jsonb))
    into r from resultados_contas c where c.data = hoje and (eq is null or c.equipe_id = eq);
  return r;
end $$;
revoke all on function public.vendas_hoje() from public, anon;
grant execute on function public.vendas_hoje() to authenticated;
