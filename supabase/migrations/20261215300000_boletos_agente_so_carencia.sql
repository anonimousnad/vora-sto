-- VORA STO · Boletos e negados: agentes e closers veem só o que está em carência. Vencidos e ativados: suporte e gestão.

-- lista para toda a operação (com busca)
create or replace function public.boletos_lista(p_busca text default null)
returns table (id uuid, tipo text, cliente_nome text, cliente_email text, gerado_em date, ate date, situacao text, em_carencia boolean,
               responsavel text, equipe text, meu boolean, obs text, ativado_por text, conta_data date, criado_em timestamptz)
language sql stable security definer set search_path = public as $$
  select b.id, b.tipo, b.cliente_nome,
         case when b.perfil_id = auth.uid() or public.gere_boletos() or public.meu_perfil() in ('lider', 'diretoria') then b.cliente_email else public.email_parcial(b.cliente_email) end,
         b.gerado_em, b.ate, b.situacao,
         b.situacao = 'aberto' and (now() at time zone 'America/Sao_Paulo')::date <= b.ate,
         a.nome, e.nome, b.perfil_id = auth.uid(),
         case when b.perfil_id = auth.uid() or public.gere_boletos() or public.meu_perfil() in ('lider', 'diretoria') then b.obs end,
         b.ativado_por, b.conta_data, b.criado_em
    from boletos_negados b join agentes a on a.id = b.agente_id left join equipes e on e.id = a.equipe_id
   where public.ve_boletos() and b.situacao <> 'cancelado'
     -- agentes e closers só veem o que está em carência (vencidos e ativados ficam para o suporte e a gestão)
     and (public.meu_perfil() not in ('agente', 'closer') or (b.situacao = 'aberto' and (now() at time zone 'America/Sao_Paulo')::date <= b.ate))
     and (coalesce(trim(p_busca), '') = ''
          or public.nome_chave(b.cliente_nome) like '%' || public.nome_chave(p_busca) || '%'
          or lower(b.cliente_email) like '%' || lower(trim(p_busca)) || '%')
   order by (b.situacao = 'aberto' and (now() at time zone 'America/Sao_Paulo')::date <= b.ate) desc, b.gerado_em desc, b.criado_em desc
   limit 500
$$;
