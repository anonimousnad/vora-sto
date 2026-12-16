-- VORA STO · Agentes e closers veem, em tempo real, cada conta fechada no dia por qualquer agente:
--   "<nome no sistema> fez mais uma venda para a equipe <equipe>". Sem valores e sem cliente.
create or replace function public.vendas_hoje_operacao() returns table(id uuid, agente_id uuid, agente text, equipe text, hora text)
language sql stable security definer set search_path = public as $$
  select c.id, c.agente_id, coalesce(a.nome, c.agente_nome), e.nome, to_char(c.hora, 'HH24:MI')
    from resultados_contas c left join agentes a on a.id = c.agente_id left join equipes e on e.id = c.equipe_id
   where c.data = (now() at time zone 'America/Sao_Paulo')::date
     and public.meu_perfil() in ('agente', 'closer')
   order by c.hora nulls last, c.linha $$;
revoke all on function public.vendas_hoje_operacao() from public, anon;
grant execute on function public.vendas_hoje_operacao() to authenticated;
