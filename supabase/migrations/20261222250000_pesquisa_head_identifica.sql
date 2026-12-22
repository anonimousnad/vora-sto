-- Pesquisas: o head vê quem respondeu (agentes da equipe dele); o closer continua sem ver nomes.
-- O agente vê as próprias respostas em qualquer aparelho.
alter table public.pesquisa_respostas add column if not exists perfil_id uuid default auth.uid();

drop function if exists public.pesquisa_bloco(uuid, text[], uuid, boolean, text);
create or replace function public.pesquisa_bloco(p_id uuid, p_ks text[], p_closer uuid, p_geral boolean, p_eq text, p_nomes boolean default false)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('k', k, 'respostas',
    (select coalesce(jsonb_agg(jsonb_build_object('t', nullif(r.texto, ''), 'n', r.nota, 'i', r.item,
                       'quem', case when p_nomes then coalesce(a.nome, nullif(trim(pp.avatar), ''), pp.nome) end)
                     order by case when p_nomes then coalesce(a.nome, pp.nome) end, random()), '[]')
       from pesquisa_respostas r left join perfis pp on p_nomes and pp.id = r.perfil_id left join agentes a on a.id = pp.agente_id
      where r.pesquisa_id = p_id and r.pergunta = k
        and (case when p_geral then r.closer_id is null else r.closer_id = p_closer end)
        and (p_eq is null or r.equipe_id = p_eq))) order by o), '[]')
  from unnest(p_ks) with ordinality as u(k, o)
$$;
revoke all on function public.pesquisa_bloco(uuid, text[], uuid, boolean, text, boolean) from public, anon, authenticated;

-- head: mesmas respostas da equipe, com o nome de quem respondeu
do $d$
declare def text;
begin
  select pg_get_functiondef('public.pesquisa_resultados(uuid)'::regprocedure) into def;
  def := replace(def, $a$'geral', pesquisa_bloco(p_id, kg, null, true, eq), 'closers', '[]'::jsonb);$a$,
                      $a$'geral', pesquisa_bloco(p_id, kg, null, true, eq, true), 'closers', '[]'::jsonb, 'nomes', true);$a$);
  def := replace(def, $a$'perguntas', pesquisa_bloco(p_id, kc, c.id, false, eq))));$a$,
                      $a$'perguntas', pesquisa_bloco(p_id, kc, c.id, false, eq, true))));$a$);
  if def not like '%eq, true)%' then raise exception 'pesquisa_resultados: trecho do head não encontrado'; end if;
  execute def;
end $d$;

-- as próprias respostas do agente
create or replace function public.pesquisa_minhas_respostas(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('k', r.pergunta, 'closer', a.nome, 'i', r.item, 'n', r.nota, 't', nullif(r.texto, ''))), '[]')
    from pesquisa_respostas r left join agentes a on a.id = r.closer_id
   where r.pesquisa_id = p_id and r.perfil_id = auth.uid()
$$;
revoke all on function public.pesquisa_minhas_respostas(uuid) from public, anon;
grant execute on function public.pesquisa_minhas_respostas(uuid) to authenticated;

-- aviso de pesquisa nova sem prometer anonimato
create or replace function public.pesquisa_avisar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.aberta and (tg_op = 'INSERT' or not old.aberta) then
    insert into notificacoes (perfil_id, titulo, texto, rota)
    select p.id, 'Nova pesquisa: ' || new.titulo, 'Responda pelo Feed.', 'feed'
      from perfis p join agentes a on a.id = p.agente_id where p.ativo and p.perfil = 'agente' and a.ativo;
  end if;
  return new;
end $$;
