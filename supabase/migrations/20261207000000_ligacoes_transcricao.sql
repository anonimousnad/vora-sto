/* Transcrição das ligações (feita no navegador de quem clica em "Transcrever").
   Fica salva em todas as linhas do mesmo envio, para quem enviou e para quem recebeu. */
alter table public.ligacoes add column if not exists transcricao text;
alter table public.ligacoes add column if not exists transcrita_em timestamptz;

create or replace function public.salvar_transcricao(p_envio uuid, p_texto text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from ligacoes where envio = p_envio and (de = auth.uid() or para = auth.uid())) then
    raise exception 'Sem acesso a esta ligação';
  end if;
  update ligacoes set transcricao = nullif(trim(p_texto), ''), transcrita_em = now() where envio = p_envio;
end $$;
revoke all on function public.salvar_transcricao(uuid, text) from public, anon;
grant execute on function public.salvar_transcricao(uuid, text) to authenticated;

drop function if exists public.minhas_ligacoes();
create function public.minhas_ligacoes()
returns table (id uuid, envio uuid, de uuid, de_nome text, para uuid, para_nome text, agente_nome text,
               tipo text, observacao text, arquivo text, nome_arquivo text, criado_em timestamptz, lida_em timestamptz,
               resposta text, respondida_em timestamptz, resposta_vista boolean, transcricao text)
language sql stable security definer set search_path = public as $$
  select l.id, l.envio, l.de, pd.nome, l.para, pp.nome, a.nome, l.tipo, l.observacao, l.arquivo, l.nome_arquivo, l.criado_em, l.lida_em,
         l.resposta, l.respondida_em, l.resposta_vista, l.transcricao
    from ligacoes l join perfis pd on pd.id = l.de join perfis pp on pp.id = l.para left join agentes a on a.id = l.agente_id
   where l.de = auth.uid() or l.para = auth.uid()
   order by l.criado_em desc
   limit 500;
$$;
revoke all on function public.minhas_ligacoes() from public, anon;
grant execute on function public.minhas_ligacoes() to authenticated;
