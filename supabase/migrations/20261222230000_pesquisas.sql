-- Pesquisas anônimas (ex.: visão dos agentes sobre os closers).
-- Quem responde não é gravado junto da resposta: as respostas não têm perfil nem horário;
-- só fica, à parte, a marca de que a pessoa já respondeu (para não responder duas vezes).
create table if not exists public.pesquisas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  intro text,
  perguntas jsonb not null,          -- [{k, parte, txt, tipo: 'aberta'|'nota', closer: bool, closers_veem: bool}]
  partes jsonb,                      -- {"1": "título da parte", ...}
  alvo text not null default 'agentes',
  minimo int not null default 3,     -- respostas mínimas para alguém ver o resultado
  aberta boolean not null default false,
  criado_em timestamptz not null default now()
);
alter table public.pesquisas enable row level security;
create policy pesq_ver on public.pesquisas for select to authenticated using (true);
create policy pesq_admin on public.pesquisas for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create table if not exists public.pesquisa_respondeu (
  pesquisa_id uuid not null references public.pesquisas(id) on delete cascade,
  perfil_id uuid not null,
  primary key (pesquisa_id, perfil_id)
);
alter table public.pesquisa_respondeu enable row level security;   -- só pelas funções

create table if not exists public.pesquisa_respostas (
  id uuid primary key default gen_random_uuid(),
  pesquisa_id uuid not null references public.pesquisas(id) on delete cascade,
  equipe_id text,
  closer_id uuid,                    -- null: pergunta sobre o cargo em geral
  pergunta text not null,
  nota int check (nota between 0 and 10),
  texto text not null
);
create index if not exists pesq_resp_idx on public.pesquisa_respostas (pesquisa_id, closer_id, equipe_id);
alter table public.pesquisa_respostas enable row level security;  -- só pelas funções

-- closers que cada equipe avalia: o closer da equipe e os closers gerais
create or replace function public.pesquisa_closers_da_equipe(p_eq text)
returns table (id uuid, nome text) language sql stable security definer set search_path = public as $$
  select a.id, a.nome from agentes a where a.papel = 'closer' and a.ativo and (a.escopo_equipe_id = p_eq or a.escopo_equipe_id is null)
   order by a.escopo_equipe_id is null, a.nome
$$;

-- pesquisas para a tela: o agente recebe as abertas que ainda não respondeu, com os closers que vai avaliar
create or replace function public.pesquisas_minhas()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare pf text := public.meu_perfil(); eq text; res jsonb;
begin
  if pf is null then return '[]'; end if;
  select a.equipe_id into eq from perfis p join agentes a on a.id = p.agente_id where p.id = auth.uid();
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', q.id, 'titulo', q.titulo, 'intro', q.intro, 'perguntas', q.perguntas, 'partes', q.partes, 'aberta', q.aberta, 'minimo', q.minimo,
           'respondi', exists (select 1 from pesquisa_respondeu r where r.pesquisa_id = q.id and r.perfil_id = auth.uid()),
           'closers', case when pf = 'agente' then (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome)), '[]') from pesquisa_closers_da_equipe(eq) c) end,
           'respostas', (select count(*) from pesquisa_respondeu r where r.pesquisa_id = q.id),
           'publico', (select count(*) from perfis p join agentes a on a.id = p.agente_id where p.ativo and p.perfil = 'agente' and a.ativo)
         ) order by q.criado_em desc), '[]') into res
    from pesquisas q
   where (pf = 'agente' and q.aberta) or pf in ('admin', 'diretoria', 'closer', 'lider');
  return res;
end $$;

-- responder: confere tudo e grava sem identificar
create or replace function public.responder_pesquisa(p_id uuid, p_resp jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare q pesquisas; eq text; pg jsonb; c record; x jsonb; n int := 0;
begin
  if public.meu_perfil() <> 'agente' then raise exception 'Esta pesquisa é para os agentes.'; end if;
  select * into q from pesquisas where id = p_id for share;
  if not found or not q.aberta then raise exception 'Esta pesquisa não está aberta.'; end if;
  select a.equipe_id into eq from perfis p join agentes a on a.id = p.agente_id where p.id = auth.uid() and a.ativo;
  if eq is null then raise exception 'Seu cadastro não tem equipe.'; end if;
  insert into pesquisa_respondeu (pesquisa_id, perfil_id) values (p_id, auth.uid()) on conflict do nothing;
  if not found then raise exception 'Você já respondeu esta pesquisa.'; end if;
  for pg in select * from jsonb_array_elements(q.perguntas) loop
    if coalesce((pg->>'closer')::boolean, false) then
      for c in select * from pesquisa_closers_da_equipe(eq) loop
        select e into x from jsonb_array_elements(p_resp) e where e->>'k' = pg->>'k' and e->>'closer_id' = c.id::text limit 1;
        if x is null or length(trim(coalesce(x->>'texto', ''))) < 2 or (pg->>'tipo' = 'nota' and (x->>'nota') is null) then
          raise exception 'Responda todas as perguntas (falta: % sobre %).', pg->>'txt', c.nome;
        end if;
        insert into pesquisa_respostas (pesquisa_id, equipe_id, closer_id, pergunta, nota, texto)
        values (p_id, eq, c.id, pg->>'k', case when pg->>'tipo' = 'nota' then (x->>'nota')::int end, left(trim(x->>'texto'), 4000));
        n := n + 1;
      end loop;
    else
      select e into x from jsonb_array_elements(p_resp) e where e->>'k' = pg->>'k' and coalesce(e->>'closer_id', '') = '' limit 1;
      if x is null or length(trim(coalesce(x->>'texto', ''))) < 2 then raise exception 'Responda todas as perguntas (falta: %).', pg->>'txt'; end if;
      insert into pesquisa_respostas (pesquisa_id, equipe_id, closer_id, pergunta, nota, texto)
      values (p_id, eq, null, pg->>'k', case when pg->>'tipo' = 'nota' then (x->>'nota')::int end, left(trim(x->>'texto'), 4000));
      n := n + 1;
    end if;
  end loop;
end $$;

-- resultados: o closer vê só o que foi dito sobre ele (e as perguntas gerais marcadas closers_veem); o head vê o que a equipe dele respondeu (sobre os closers e sobre o cargo).
-- STO e diretoria veem tudo. Ninguém mais vê o conteúdo. Abaixo do mínimo de respostas, nada aparece. As respostas vêm embaralhadas por pergunta.
create or replace function public.pesquisa_resultados(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare pf text := public.meu_perfil(); q pesquisas; meu uuid; eq text; out jsonb := '{}'; bloco jsonb; nresp int; c record;
begin
  select * into q from pesquisas where id = p_id; if not found then return null; end if;
  if pf = 'closer' then
    select p.agente_id into meu from perfis p where p.id = auth.uid();
    select count(*) into nresp from pesquisa_respostas where pesquisa_id = p_id and closer_id = meu
       and pergunta = (select e->>'k' from jsonb_array_elements(q.perguntas) e where (e->>'closer')::boolean limit 1);
    if nresp < q.minimo then return jsonb_build_object('papel', pf, 'n', nresp, 'minimo', q.minimo, 'bloqueado', true); end if;
    select jsonb_agg(jsonb_build_object('k', e->>'k', 'respostas',
             (select coalesce(jsonb_agg(jsonb_build_object('t', r.texto, 'n', r.nota) order by random()), '[]') from pesquisa_respostas r where r.pesquisa_id = p_id and r.closer_id = meu and r.pergunta = e->>'k'),
             'media', (select round(avg(r.nota), 1) from pesquisa_respostas r where r.pesquisa_id = p_id and r.closer_id = meu and r.pergunta = e->>'k')))
      into bloco from jsonb_array_elements(q.perguntas) e where (e->>'closer')::boolean;
    eq := (select escopo_equipe_id from agentes where id = meu);   -- null: closer geral (todas as equipes)
    return jsonb_build_object('papel', pf, 'n', nresp, 'minimo', q.minimo,
      'closers', jsonb_build_array(jsonb_build_object('id', meu, 'nome', (select nome from agentes where id = meu), 'perguntas', bloco)),
      -- perguntas gerais que os closers também veem (ex.: quem seria um bom closer), das equipes que ele atende
      'geral', (select jsonb_agg(jsonb_build_object('k', e->>'k', 'respostas',
                  (select coalesce(jsonb_agg(jsonb_build_object('t', r.texto) order by random()), '[]') from pesquisa_respostas r
                    where r.pesquisa_id = p_id and r.closer_id is null and r.pergunta = e->>'k' and (eq is null or r.equipe_id = eq))))
                  from jsonb_array_elements(q.perguntas) e where coalesce((e->>'closers_veem')::boolean, false)));
  elsif pf = 'lider' then
    eq := public.minha_equipe();
    select count(*) into nresp from pesquisa_respostas where pesquisa_id = p_id and equipe_id = eq
       and pergunta = (select e->>'k' from jsonb_array_elements(q.perguntas) e where not coalesce((e->>'closer')::boolean, false) limit 1);
    if eq is null or nresp < q.minimo then return jsonb_build_object('papel', pf, 'n', coalesce(nresp, 0), 'minimo', q.minimo, 'bloqueado', true); end if;
    select jsonb_agg(jsonb_build_object('k', e->>'k', 'respostas',
             (select coalesce(jsonb_agg(jsonb_build_object('t', r.texto, 'n', r.nota) order by random()), '[]') from pesquisa_respostas r where r.pesquisa_id = p_id and r.equipe_id = eq and r.closer_id is null and r.pergunta = e->>'k')))
      into bloco from jsonb_array_elements(q.perguntas) e where not coalesce((e->>'closer')::boolean, false);
    out := jsonb_build_object('papel', pf, 'n', nresp, 'minimo', q.minimo, 'geral', bloco, 'closers', '[]'::jsonb);
    for c in select * from pesquisa_closers_da_equipe(eq) loop
      select jsonb_agg(jsonb_build_object('k', e->>'k', 'respostas',
               (select coalesce(jsonb_agg(jsonb_build_object('t', r.texto, 'n', r.nota) order by random()), '[]') from pesquisa_respostas r where r.pesquisa_id = p_id and r.equipe_id = eq and r.closer_id = c.id and r.pergunta = e->>'k'),
               'media', (select round(avg(r.nota), 1) from pesquisa_respostas r where r.pesquisa_id = p_id and r.equipe_id = eq and r.closer_id = c.id and r.pergunta = e->>'k')))
        into bloco from jsonb_array_elements(q.perguntas) e where (e->>'closer')::boolean;
      out := jsonb_set(out, '{closers}', (out->'closers') || jsonb_build_array(jsonb_build_object('id', c.id, 'nome', c.nome, 'perguntas', bloco)));
    end loop;
    return out;
  elsif pf in ('admin', 'diretoria') then
    -- STO e diretoria: todos os closers e as perguntas gerais de todas as equipes (cada bloco só com o mínimo de respostas)
    select count(*) into nresp from pesquisa_respostas where pesquisa_id = p_id
       and pergunta = (select e->>'k' from jsonb_array_elements(q.perguntas) e where not coalesce((e->>'closer')::boolean, false) limit 1);
    if nresp < q.minimo then return jsonb_build_object('papel', pf, 'n', nresp, 'minimo', q.minimo, 'bloqueado', true); end if;
    select jsonb_agg(jsonb_build_object('k', e->>'k', 'respostas',
             (select coalesce(jsonb_agg(jsonb_build_object('t', r.texto, 'n', r.nota) order by random()), '[]') from pesquisa_respostas r where r.pesquisa_id = p_id and r.closer_id is null and r.pergunta = e->>'k')))
      into bloco from jsonb_array_elements(q.perguntas) e where not coalesce((e->>'closer')::boolean, false);
    out := jsonb_build_object('papel', pf, 'n', nresp, 'minimo', q.minimo, 'geral', bloco, 'closers', '[]'::jsonb);
    for c in select a.id, a.nome from agentes a where a.papel = 'closer' and a.ativo order by a.escopo_equipe_id is null, a.nome loop
      select count(*) into nresp from pesquisa_respostas where pesquisa_id = p_id and closer_id = c.id
         and pergunta = (select e->>'k' from jsonb_array_elements(q.perguntas) e where (e->>'closer')::boolean limit 1);
      if nresp < q.minimo then
        out := jsonb_set(out, '{closers}', (out->'closers') || jsonb_build_array(jsonb_build_object('id', c.id, 'nome', c.nome, 'n', nresp, 'bloqueado', true)));
        continue;
      end if;
      select jsonb_agg(jsonb_build_object('k', e->>'k', 'respostas',
               (select coalesce(jsonb_agg(jsonb_build_object('t', r.texto, 'n', r.nota) order by random()), '[]') from pesquisa_respostas r where r.pesquisa_id = p_id and r.closer_id = c.id and r.pergunta = e->>'k'),
               'media', (select round(avg(r.nota), 1) from pesquisa_respostas r where r.pesquisa_id = p_id and r.closer_id = c.id and r.pergunta = e->>'k')))
        into bloco from jsonb_array_elements(q.perguntas) e where (e->>'closer')::boolean;
      out := jsonb_set(out, '{closers}', (out->'closers') || jsonb_build_array(jsonb_build_object('id', c.id, 'nome', c.nome, 'n', nresp, 'perguntas', bloco)));
    end loop;
    return out;
  end if;
  return jsonb_build_object('papel', pf, 'bloqueado', true, 'sem_acesso', true);
end $$;

-- ao abrir uma pesquisa, avisa os agentes
create or replace function public.pesquisa_avisar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.aberta and (tg_op = 'INSERT' or not old.aberta) then
    insert into notificacoes (perfil_id, titulo, texto, rota)
    select p.id, 'Nova pesquisa: ' || new.titulo, 'Responda em Pesquisas. É anônima.', 'pesquisas'
      from perfis p join agentes a on a.id = p.agente_id where p.ativo and p.perfil = 'agente' and a.ativo;
  end if;
  return new;
end $$;
drop trigger if exists pesquisa_avisar on public.pesquisas;
create trigger pesquisa_avisar after insert or update of aberta on public.pesquisas for each row execute function public.pesquisa_avisar();

revoke all on function public.pesquisa_closers_da_equipe(text), public.pesquisa_avisar() from public, anon, authenticated;
revoke all on function public.pesquisas_minhas(), public.responder_pesquisa(uuid, jsonb), public.pesquisa_resultados(uuid) from public, anon;
grant execute on function public.pesquisas_minhas(), public.responder_pesquisa(uuid, jsonb), public.pesquisa_resultados(uuid) to authenticated;
grant select, insert, update, delete on public.pesquisas to authenticated;
