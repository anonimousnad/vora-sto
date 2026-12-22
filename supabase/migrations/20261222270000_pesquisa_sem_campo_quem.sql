-- Pesquisas: para quem não vê nomes (closer, STO, diretoria), a resposta nem traz o campo "quem".
create or replace function public.pesquisa_bloco(p_id uuid, p_ks text[], p_closer uuid, p_geral boolean, p_eq text, p_nomes boolean default false)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('k', k, 'respostas',
    (select coalesce(jsonb_agg(jsonb_build_object('t', nullif(r.texto, ''), 'n', r.nota, 'i', r.item)
                       || case when p_nomes then jsonb_build_object('quem', coalesce(a.nome, nullif(trim(pp.avatar), ''), pp.nome)) else '{}'::jsonb end
                     order by case when p_nomes then coalesce(a.nome, pp.nome) end, random()), '[]')
       from pesquisa_respostas r left join perfis pp on p_nomes and pp.id = r.perfil_id left join agentes a on a.id = pp.agente_id
      where r.pesquisa_id = p_id and r.pergunta = k
        and (case when p_geral then r.closer_id is null else r.closer_id = p_closer end)
        and (p_eq is null or r.equipe_id = p_eq))) order by o), '[]')
  from unnest(p_ks) with ordinality as u(k, o)
$$;
