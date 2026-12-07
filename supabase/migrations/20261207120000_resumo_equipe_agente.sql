-- VORA STO · Resumo da equipe e Pote de ouro no perfil do agente (só números agregados da própria equipe).

create or replace function public.resumo_equipe(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m date := date_trunc('month', p_mes)::date; eq text; nome_eq text; meta numeric; r jsonb; top record;
begin
  if public.sou_agente() then select equipe_id into eq from agentes where id = public.meu_agente();
  elsif public.meu_perfil() = 'lider' then eq := public.minha_equipe();
  else raise exception 'Sem permissão.'; end if;
  if eq is null then return null; end if;
  select nome into nome_eq from equipes where id = eq;
  select (x.valor #>> '{}')::numeric into meta from resultados_resumo x
   where x.mes = m and x.chave like 'meta_equipe:%' and jsonb_typeof(x.valor) in ('number','string')
     and split_part(norm_nome(substr(x.chave, 13)), ' ', 1) = split_part(norm_nome(nome_eq), ' ', 1) limit 1;
  select a.nome, count(*) n, coalesce(sum(c.faturamento), 0) f into top
    from resultados_contas c join agentes a on a.id = c.agente_id
   where c.mes = m and c.equipe_id = eq group by a.nome order by 2 desc, 3 desc limit 1;
  select jsonb_build_object('equipe', nome_eq, 'mes', m, 'meta', meta,
           'contas', count(*), 'faturamento', coalesce(sum(faturamento), 0),
           'ticket', case when count(*) > 0 then round(sum(faturamento) / count(*), 2) end,
           'top', case when top.nome is not null then jsonb_build_object('nome', top.nome, 'contas', top.n, 'faturamento', top.f) end)
    into r from resultados_contas where mes = m and equipe_id = eq;
  return r;
end $$;
revoke all on function public.resumo_equipe(date) from public, anon;
grant execute on function public.resumo_equipe(date) to authenticated;

/* pote: agentes também veem, sem o ranking individual */
create or replace function public.pote_semana(p_seg date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare j jsonb;
begin
  if auth.uid() is not null and not (public.ve_promos() or public.meu_perfil() = 'lider' or public.sou_agente()) then raise exception 'Sem permissão.'; end if;
  j := public.pote_calc(p_seg);
  if public.sou_agente() and j is not null then
    j := (j - 'agentes' - 'agente_time' - 'agente_escritorio')
         || jsonb_build_object('minha_equipe', (select equipe_id from agentes where id = public.meu_agente()));
  end if;
  return j;
end $$;
revoke all on function public.pote_semana(date) from public, anon;
grant execute on function public.pote_semana(date) to authenticated;
