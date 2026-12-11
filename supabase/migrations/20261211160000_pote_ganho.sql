-- Comemoração do pote de ouro: a semana fechada mais recente (segunda a domingo). Só responde para quem é da equipe vencedora
-- (agentes, closer da equipe e head), com o nome da equipe e o valor do cofre.
create or replace function public.pote_ganho() returns table (semana date, equipe text, cofre numeric)
language plpgsql security definer set search_path = public as $$
declare w date := date_trunc('week', (now() at time zone 'America/Sao_Paulo')::date)::date - 7; j jsonb; eq text; minha text;
begin
  select case p.perfil when 'agente' then a.equipe_id when 'closer' then a.escopo_equipe_id when 'lider' then l.equipe_id end
    into minha from perfis p left join agentes a on a.id = p.agente_id left join liderancas l on l.id = p.lideranca_id
   where p.id = auth.uid() and p.ativo;
  if minha is null then return; end if;
  j := public.pote_calc(w);
  eq := j->'vencedor'->>'id';
  if eq is null or eq <> minha then return; end if;
  return query select w, j->'vencedor'->>'nome', coalesce((j->>'cofre')::numeric, 0);
end $$;
grant execute on function public.pote_ganho() to authenticated;
