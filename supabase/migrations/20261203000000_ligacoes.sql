/* Ligações avulsas: STO e lideranças trocam gravações (boas, ruins, para treinamento).
   Não é feedback. Cada destinatário recebe uma linha; o arquivo é o mesmo para todos do envio. */

create table if not exists public.ligacoes (
  id uuid primary key default gen_random_uuid(),
  envio uuid not null,                                   -- agrupa os destinatários de um mesmo envio
  de uuid not null default auth.uid() references public.perfis(id) on delete cascade,
  para uuid not null references public.perfis(id) on delete cascade,
  agente_id uuid references public.agentes(id) on delete set null,
  tipo text not null check (tipo in ('boa','ruim','outra')),
  observacao text,
  arquivo text not null,                                 -- caminho no bucket "ligacoes"
  nome_arquivo text not null,
  criado_em timestamptz not null default now(),
  lida_em timestamptz,                                   -- quando o destinatário abriu a página e viu
  resposta text,                                         -- resposta opcional do destinatário
  respondida_em timestamptz,
  resposta_vista boolean not null default false          -- quem enviou já viu a resposta
);
create index if not exists ligacoes_para on public.ligacoes (para, lida_em);
create index if not exists ligacoes_de on public.ligacoes (de);
alter table public.ligacoes enable row level security;

/* destinatário válido: conta ativa de admin ou liderança (lida sem a restrição de perfis) */
create or replace function public.recebe_ligacao(p uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = p and ativo and perfil in ('admin','lider'));
$$;
revoke all on function public.recebe_ligacao(uuid) from public, anon;
grant execute on function public.recebe_ligacao(uuid) to authenticated;

drop policy if exists ligacoes_ver on public.ligacoes;
create policy ligacoes_ver on public.ligacoes for select to authenticated
  using (de = auth.uid() or para = auth.uid());
drop policy if exists ligacoes_enviar on public.ligacoes;
create policy ligacoes_enviar on public.ligacoes for insert to authenticated
  with check (de = auth.uid() and public.meu_perfil() in ('admin','lider') and para <> auth.uid()
    and public.recebe_ligacao(para));
drop policy if exists ligacoes_apagar on public.ligacoes;
create policy ligacoes_apagar on public.ligacoes for delete to authenticated using (de = auth.uid());

/* quem pode receber: contas ativas de admin e liderança, menos a própria */
create or replace function public.destinatarios_ligacao()
returns table (id uuid, nome text, perfil text, equipe text)
language sql stable security definer set search_path = public as $$
  select p.id, p.nome, p.perfil, e.nome
    from perfis p left join liderancas l on l.id = p.lideranca_id left join equipes e on e.id = l.equipe_id
   where p.ativo and p.perfil in ('admin','lider') and p.id <> auth.uid()
     and public.meu_perfil() in ('admin','lider')
   order by p.perfil, p.nome;
$$;

/* caixa de entrada e enviados, com os nomes */
create or replace function public.minhas_ligacoes()
returns table (id uuid, envio uuid, de uuid, de_nome text, para uuid, para_nome text, agente_nome text,
               tipo text, observacao text, arquivo text, nome_arquivo text, criado_em timestamptz, lida_em timestamptz,
               resposta text, respondida_em timestamptz, resposta_vista boolean)
language sql stable security definer set search_path = public as $$
  select l.id, l.envio, l.de, pd.nome, l.para, pp.nome, a.nome, l.tipo, l.observacao, l.arquivo, l.nome_arquivo, l.criado_em, l.lida_em,
         l.resposta, l.respondida_em, l.resposta_vista
    from ligacoes l join perfis pd on pd.id = l.de join perfis pp on pp.id = l.para left join agentes a on a.id = l.agente_id
   where l.de = auth.uid() or l.para = auth.uid()
   order by l.criado_em desc
   limit 500;
$$;

/* novidades: ligações recebidas ainda não vistas + respostas ainda não vistas por quem enviou */
create or replace function public.ligacoes_novas()
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from ligacoes
   where (para = auth.uid() and lida_em is null)
      or (de = auth.uid() and respondida_em is not null and not resposta_vista);
$$;

create or replace function public.marcar_ligacoes_vistas()
returns void language plpgsql security definer set search_path = public as $$
begin
  update ligacoes set lida_em = now() where para = auth.uid() and lida_em is null;
  update ligacoes set resposta_vista = true where de = auth.uid() and respondida_em is not null and not resposta_vista;
end $$;

create or replace function public.responder_ligacao(p_id uuid, p_texto text)
returns void language sql security definer set search_path = public as $$
  update ligacoes set resposta = nullif(trim(p_texto), ''), respondida_em = now(), resposta_vista = false,
         lida_em = coalesce(lida_em, now())
   where id = p_id and para = auth.uid() and nullif(trim(p_texto), '') is not null;
$$;

revoke all on function public.destinatarios_ligacao() from public, anon;
revoke all on function public.minhas_ligacoes() from public, anon;
revoke all on function public.ligacoes_novas() from public, anon;
revoke all on function public.marcar_ligacoes_vistas() from public, anon;
revoke all on function public.responder_ligacao(uuid, text) from public, anon;
grant execute on function public.destinatarios_ligacao() to authenticated;
grant execute on function public.minhas_ligacoes() to authenticated;
grant execute on function public.ligacoes_novas() to authenticated;
grant execute on function public.marcar_ligacoes_vistas() to authenticated;
grant execute on function public.responder_ligacao(uuid, text) to authenticated;

/* arquivos: bucket privado; cada um sobe na própria pasta (<id da conta>/...) */
insert into storage.buckets (id, name, public, file_size_limit) values ('ligacoes', 'ligacoes', false, 52428800)
  on conflict (id) do nothing;

drop policy if exists ligacoes_arq_subir on storage.objects;
create policy ligacoes_arq_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'ligacoes' and (storage.foldername(name))[1] = auth.uid()::text
    and public.meu_perfil() in ('admin','lider'));
drop policy if exists ligacoes_arq_ver on storage.objects;
create policy ligacoes_arq_ver on storage.objects for select to authenticated
  using (bucket_id = 'ligacoes' and ((storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.ligacoes l where l.arquivo = name and l.para = auth.uid())));
drop policy if exists ligacoes_arq_apagar on storage.objects;
create policy ligacoes_arq_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'ligacoes' and (storage.foldername(name))[1] = auth.uid()::text);
