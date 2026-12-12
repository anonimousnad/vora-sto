-- Biblioteca de ligações: só entra o que foi adicionado direto nela (biblioteca = true) ou o que foi salvo numa pasta.
-- Enviadas e recebidas ficam só nas suas caixas, a não ser que a pessoa use "Salvar na pasta".
alter table public.ligacoes add column if not exists biblioteca boolean not null default false;
-- o que já existe: cópias sem destinatário que nunca foram enviadas para ninguém (ou cujo destinatário foi excluído)
update public.ligacoes l set biblioteca = true
 where l.para is null and l.pasta_id is null and not l.biblioteca
   and not exists (select 1 from public.ligacoes o where o.envio = l.envio and o.para is not null);

drop function if exists public.minhas_ligacoes();
create or replace function public.minhas_ligacoes()
returns table (id uuid, envio uuid, de uuid, de_nome text, para uuid, para_nome text, agente_nome text,
               tipo text, observacao text, arquivo text, nome_arquivo text, criado_em timestamptz, lida_em timestamptz,
               resposta text, respondida_em timestamptz, resposta_vista boolean, transcricao text, titulo text, pasta_id uuid, duracao integer,
               biblioteca boolean, agente_id uuid)
language sql stable security definer set search_path = public as $$
  select l.id, l.envio, l.de, pd.nome, l.para, coalesce(ap.nome, pp.nome), a.nome, l.tipo, l.observacao, l.arquivo, l.nome_arquivo, l.criado_em, l.lida_em,
         l.resposta, l.respondida_em, l.resposta_vista, l.transcricao, l.titulo, l.pasta_id, l.duracao, l.biblioteca, l.agente_id
    from ligacoes l join perfis pd on pd.id = l.de left join perfis pp on pp.id = l.para
    left join agentes ap on ap.id = pp.agente_id and pp.perfil = 'agente'
    left join agentes a on a.id = l.agente_id
   where l.de = auth.uid() or (l.para = auth.uid() and public.ligacao_visivel(l.para, l.criado_em))
   order by l.criado_em desc
   limit 1000;
$$;
revoke all on function public.minhas_ligacoes() from public, anon;
grant execute on function public.minhas_ligacoes() to authenticated;

-- ligação recebida salva numa pasta: quem salvou continua ouvindo o áudio mesmo depois que a recebida expira
drop policy if exists ligacoes_arq_ver on storage.objects;
create policy ligacoes_arq_ver on storage.objects for select to authenticated
  using (bucket_id = 'ligacoes' and ((storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.ligacoes l where l.arquivo = name and l.para = auth.uid() and public.ligacao_visivel(l.para, l.criado_em))
    or exists (select 1 from public.ligacoes l where l.arquivo = name and l.de = auth.uid() and l.para is null)));
