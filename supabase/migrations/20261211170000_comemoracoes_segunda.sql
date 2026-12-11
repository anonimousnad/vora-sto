-- Comemorações da semana que fechou (aparecem a partir da segunda):
--   Rei/Rainha: quem ganhou vê "Você é..."; heads, STO, diretoria e suporte veem quem ganhou.
--   Pote de ouro: a equipe vencedora (agentes, closer e head) vê "Sua equipe ganhou"; STO, diretoria e suporte veem a vencedora.
drop function if exists public.lider_semana();
create or replace function public.lider_semana() returns table (agente_id uuid, nome text, feminino boolean, contas int, semana date, voce boolean)
language plpgsql stable security definer set search_path = public as $$
declare w date := date_trunc('week', (now() at time zone 'America/Sao_Paulo')::date)::date - 7; pf text; meu uuid; minimo int; pr promocoes; r record;
begin
  select p.perfil, p.agente_id into pf, meu from perfis p where p.id = auth.uid() and p.ativo;
  if pf is null then return; end if;
  select * into pr from promocoes where tipo = 'rei' order by ativo desc, criado_em limit 1;
  minimo := coalesce((pr.parametros->>'minimo')::int, 4);
  select c.agente_id, count(*)::int n, coalesce(sum(c.faturamento), 0) f into r from resultados_contas c
   where c.agente_id is not null and c.data between w and w + 6 and (pr.equipes is null or c.equipe_id = any(pr.equipes))
   group by c.agente_id having count(*) >= minimo order by 2 desc, 3 desc limit 1;
  if not found then return; end if;
  if not (r.agente_id = meu or pf in ('lider', 'admin', 'diretoria', 'suporte')) then return; end if;
  return query select a.id, a.nome, a.feminino, r.n, w, r.agente_id = meu from agentes a where a.id = r.agente_id;
end $$;
grant execute on function public.lider_semana() to authenticated;

drop function if exists public.pote_ganho();
create or replace function public.pote_ganho() returns table (semana date, equipe text, cofre numeric, minha boolean)
language plpgsql security definer set search_path = public as $$
declare w date := date_trunc('week', (now() at time zone 'America/Sao_Paulo')::date)::date - 7; j jsonb; eq text; minha_eq text; pf text;
begin
  select p.perfil, case p.perfil when 'agente' then a.equipe_id when 'closer' then a.escopo_equipe_id when 'lider' then l.equipe_id end
    into pf, minha_eq from perfis p left join agentes a on a.id = p.agente_id left join liderancas l on l.id = p.lideranca_id
   where p.id = auth.uid() and p.ativo;
  if pf is null or (minha_eq is null and pf not in ('admin', 'diretoria', 'suporte')) then return; end if;
  j := public.pote_calc(w);
  eq := j->'vencedor'->>'id';
  if eq is null then return; end if;
  if not (eq = minha_eq or pf in ('admin', 'diretoria', 'suporte')) then return; end if;
  return query select w, j->'vencedor'->>'nome', coalesce((j->>'cofre')::numeric, 0), eq = minha_eq;
end $$;
grant execute on function public.pote_ganho() to authenticated;
