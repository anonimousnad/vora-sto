-- Envio com vários áudios: os arquivos mandados juntos formam um lote, com um título só (como um e-mail com anexos).
alter table public.ligacoes add column if not exists lote uuid;
alter table public.ligacoes add column if not exists lote_titulo text;
create index if not exists ligacoes_lote_idx on public.ligacoes (lote) where lote is not null;

drop function if exists public.minhas_ligacoes();
create or replace function public.minhas_ligacoes()
returns table (id uuid, envio uuid, de uuid, de_nome text, para uuid, para_nome text, agente_nome text,
               tipo text, observacao text, arquivo text, nome_arquivo text, criado_em timestamptz, lida_em timestamptz,
               resposta text, respondida_em timestamptz, resposta_vista boolean, transcricao text, titulo text, pasta_id uuid, duracao integer,
               biblioteca boolean, agente_id uuid, lote uuid, lote_titulo text)
language sql stable security definer set search_path = public as $$
  select l.id, l.envio, l.de, pd.nome, l.para, coalesce(ap.nome, pp.nome), a.nome, l.tipo, l.observacao, l.arquivo, l.nome_arquivo, l.criado_em, l.lida_em,
         l.resposta, l.respondida_em, l.resposta_vista, l.transcricao, l.titulo, l.pasta_id, l.duracao, l.biblioteca, l.agente_id, l.lote, l.lote_titulo
    from ligacoes l join perfis pd on pd.id = l.de left join perfis pp on pp.id = l.para
    left join agentes ap on ap.id = pp.agente_id and pp.perfil = 'agente'
    left join agentes a on a.id = l.agente_id
   where l.de = auth.uid() or (l.para = auth.uid() and public.ligacao_visivel(l.para, l.criado_em))
   order by l.criado_em desc
   limit 1000;
$$;
revoke all on function public.minhas_ligacoes() from public, anon;
grant execute on function public.minhas_ligacoes() to authenticated;

-- lista "Enviar para": só o nome no sistema (avatar), sem equipe nem setor
drop function if exists public.destinatarios_ligacao();
create function public.destinatarios_ligacao()
returns table (id uuid, nome text, perfil text, equipe text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(trim(p.avatar), ''), l.nome, p.nome), p.perfil, e.nome
    from perfis p left join liderancas l on l.id = p.lideranca_id left join equipes e on e.id = l.equipe_id
   where p.ativo and p.perfil in ('admin','lider') and p.id <> auth.uid() and public.meu_perfil() in ('admin','lider')
  union all
  select p.id, a.nome, 'agente', e.nome
    from perfis p join agentes a on a.id = p.agente_id left join equipes e on e.id = a.equipe_id
   where p.ativo and p.perfil = 'agente' and a.ativo
     and (public.is_admin() or (public.meu_perfil() = 'lider' and a.equipe_id = public.minha_equipe()))
  order by 3, 2;
$$;
revoke all on function public.destinatarios_ligacao() from public, anon;
grant execute on function public.destinatarios_ligacao() to authenticated;

-- aviso de ligação nova: um envio com vários áudios conta como uma mensagem só
create or replace function public.ligacoes_novas()
returns integer language sql stable security definer set search_path = public as $$
  select count(distinct coalesce(lote, id))::int from ligacoes
   where (para = auth.uid() and lida_em is null and public.ligacao_visivel(para, criado_em))
      or (de = auth.uid() and respondida_em is not null and not resposta_vista);
$$;
revoke all on function public.ligacoes_novas() from public, anon;
grant execute on function public.ligacoes_novas() to authenticated;
