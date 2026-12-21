-- Placar das promoções em andamento (duplas e faixas): ranking parcial pela planilha enquanto a promoção vale.
-- Agentes e closers veem na tela Equipe; heads, diretoria e STO no Resumo.
-- Quando alguém assume o 1º lugar, avisa suporte, agentes e closers (como o ranking da semana).

create or replace function public.promo_placar_interno() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  p promocoes; out jsonb := '[]'; linhas jsonb; jini date; jfim date;
begin
  for p in select * from promocoes where ativo and tipo in ('duplas', 'faixas') and inicio is not null and fim is not null
                                    and inicio <= hoje and fim >= hoje and coalesce(alvo, 'agentes') <> 'heads' order by fim, nome loop
    if p.tipo = 'duplas' then
      select coalesce(jsonb_agg(x order by (x->>'total')::int desc, (x->>'nome')), '[]') into linhas from (
        select jsonb_build_object('nome', coalesce(g->>'nome', 'Dupla ' || gi),
                 'total', (select count(*) from resultados_contas c where c.agente_id = any(m.ids) and c.data between p.inicio and hoje),
                 'membros', (select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome,
                               'contas', (select count(*) from resultados_contas c where c.agente_id = a.id and c.data between p.inicio and hoje)) order by a.nome)
                               from agentes a where a.id = any(m.ids))) x
          from jsonb_array_elements(coalesce(p.parametros->'grupos', '[]')) with ordinality as t(g, gi),
               lateral (select array(select (v)::uuid from jsonb_array_elements_text(coalesce(g->'agentes', '[]')) v) ids) m) z;
      out := out || jsonb_build_array(jsonb_build_object('id', p.id, 'tipo', 'duplas', 'nome', p.nome, 'inicio', p.inicio, 'fim', p.fim,
        'meta', (p.parametros->>'meta')::int, 'minimo', (p.parametros->>'minimo')::int, 'minimo_modo', coalesce(p.parametros->>'minimo_modo', 'todos'),
        'bonus_minimo', (p.parametros->>'bonus_minimo')::int, 'linhas', linhas));
    else
      -- janela que vale hoje: dia, semana ou o período todo
      jini := case coalesce(p.apuracao, 'periodo') when 'dia' then hoje when 'semana' then greatest(date_trunc('week', hoje)::date, p.inicio) else p.inicio end;
      jfim := case coalesce(p.apuracao, 'periodo') when 'dia' then hoje when 'semana' then least(date_trunc('week', hoje)::date + 6, p.fim) else p.fim end;
      select coalesce(jsonb_agg(jsonb_build_object('id', q.ag, 'nome', a.nome, 'equipe', coalesce(a.equipe_id, a.escopo_equipe_id), 'contas', q.n) order by q.n desc, a.nome), '[]') into linhas
        from (select case when p.alvo = 'closers' then c.auxiliar_id else c.agente_id end ag, count(*)::int n
                from resultados_contas c
               where c.data between jini and least(jfim, hoje) and (p.equipes is null or c.equipe_id = any(p.equipes))
                 and (p.alvo <> 'closers' or c.auxiliar_id is not null)
                 and (p.pessoas is null or (case when p.alvo = 'closers' then c.auxiliar_id else c.agente_id end) = any(p.pessoas))
                 and (p.contas_de is null or c.agente_id = any(p.contas_de))
               group by 1) q join agentes a on a.id = q.ag;
      out := out || jsonb_build_array(jsonb_build_object('id', p.id, 'tipo', 'faixas', 'nome', p.nome, 'inicio', p.inicio, 'fim', p.fim,
        'janela_ini', jini, 'janela_fim', jfim, 'apuracao', coalesce(p.apuracao, 'periodo'), 'alvo', coalesce(p.alvo, 'agentes'),
        'faixas', coalesce(p.parametros->'faixas', '[]'), 'linhas', linhas));
    end if;
  end loop;
  return out;
end $$;
revoke all on function public.promo_placar_interno() from public, anon, authenticated;

create or replace function public.promo_placar() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(public.meu_perfil(), 'candidato') = 'candidato' then raise exception 'Sem permissão.'; end if;
  return public.promo_placar_interno();
end $$;
revoke all on function public.promo_placar() from public, anon;
grant execute on function public.promo_placar() to authenticated;

-- quem está em 1º em cada promoção (para avisar só quando muda)
create table if not exists public.promo_lider (
  promocao_id uuid primary key references public.promocoes(id) on delete cascade,
  chave text not null,
  em timestamptz not null default now()
);
alter table public.promo_lider enable row level security;
revoke all on public.promo_lider from anon, authenticated;

create or replace function public.promo_placar_conferir() returns int
language plpgsql security definer set search_path = public as $$
declare pr jsonb; l jsonb; seg jsonb; chave text; nome text; ids uuid[]; ant text; n int := 0; total int;
begin
  for pr in select x from jsonb_array_elements(public.promo_placar_interno()) x loop
    l := pr->'linhas'->0; seg := pr->'linhas'->1;
    continue when l is null;
    if pr->>'tipo' = 'duplas' then
      total := (l->>'total')::int;
      continue when total = 0 or (seg is not null and (seg->>'total')::int = total);   -- empate: sem líder
      chave := l->>'nome'; nome := (l->>'nome') || ' (' || (select string_agg(m->>'nome', ' e ') from jsonb_array_elements(l->'membros') m) || ')';
      ids := array(select (m->>'id')::uuid from jsonb_array_elements(l->'membros') m);
    else
      total := (l->>'contas')::int;
      continue when total = 0 or (seg is not null and (seg->>'contas')::int = total);
      chave := l->>'id'; nome := l->>'nome'; ids := array[(l->>'id')::uuid];
    end if;
    select promo_lider.chave into ant from promo_lider where promocao_id = (pr->>'id')::uuid;
    continue when ant = chave;
    insert into promo_lider (promocao_id, chave) values ((pr->>'id')::uuid, chave)
      on conflict (promocao_id) do update set chave = excluded.chave, em = now();
    -- quem assumiu o 1º lugar
    insert into notificacoes (perfil_id, titulo, texto, rota)
      select p.id, (pr->>'nome') || ': você está em 1º', format('%s em 1º lugar com %s contas. Segura a posição!', case when pr->>'tipo' = 'duplas' then 'Sua dupla está' else 'Você está' end, total), 'minhaequipe'
        from perfis p where p.ativo and p.agente_id = any(ids);
    -- suporte, agentes e closers
    insert into notificacoes (perfil_id, titulo, texto, rota)
      select p.id, (pr->>'nome') || ': novo 1º lugar', format('%s assumiu o 1º lugar com %s contas.', nome, total),
             case when p.perfil = 'suporte' then 'promocoes' else 'minhaequipe' end
        from perfis p where p.ativo and p.perfil in ('suporte', 'agente', 'closer') and (p.agente_id is null or not p.agente_id = any(ids));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.promo_placar_conferir() from public, anon, authenticated;
-- quem já está em 1º hoje não dispara aviso ao publicar
insert into public.promo_lider (promocao_id, chave) select (x->>'id')::uuid,
  case when x->>'tipo' = 'duplas' then x->'linhas'->0->>'nome' else x->'linhas'->0->>'id' end
  from jsonb_array_elements(public.promo_placar_interno()) x where x->'linhas'->0 is not null on conflict do nothing;
select cron.unschedule('promo_placar_conferir') where exists (select 1 from cron.job where jobname = 'promo_placar_conferir');
select cron.schedule('promo_placar_conferir', '*/5 * * * *', $c$ select public.promo_placar_conferir() $c$);
