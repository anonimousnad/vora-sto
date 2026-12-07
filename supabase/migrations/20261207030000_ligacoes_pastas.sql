/* Pasta de ligações: cada conta (STO ou liderança) guarda as próprias gravações, organizadas em subpastas.
   Uma ligação da pasta é a linha sem destinatário (para = null); enviar cria as linhas dos destinatários e a pasta continua com ela. */
create table if not exists public.ligacoes_pastas (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null default auth.uid() references public.perfis(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 60),
  criado_em timestamptz not null default now()
);
create index if not exists ligacoes_pastas_dono on public.ligacoes_pastas (dono);
alter table public.ligacoes_pastas enable row level security;
drop policy if exists pastas_dono on public.ligacoes_pastas;
create policy pastas_dono on public.ligacoes_pastas for all to authenticated
  using (dono = auth.uid()) with check (dono = auth.uid() and public.meu_perfil() in ('admin','lider'));

alter table public.ligacoes add column if not exists duracao integer;   -- segundos, medido no navegador ao subir
alter table public.ligacoes add column if not exists pasta_id uuid references public.ligacoes_pastas(id) on delete set null;

/* só a linha da própria pasta pode ser editada (mover de subpasta, título, observação) */
drop policy if exists ligacoes_editar_pasta on public.ligacoes;
create policy ligacoes_editar_pasta on public.ligacoes for update to authenticated
  using (de = auth.uid() and para is null)
  with check (de = auth.uid() and para is null
    and (pasta_id is null or exists (select 1 from public.ligacoes_pastas p where p.id = pasta_id and p.dono = auth.uid())));

drop function if exists public.minhas_ligacoes();
create function public.minhas_ligacoes()
returns table (id uuid, envio uuid, de uuid, de_nome text, para uuid, para_nome text, agente_nome text,
               tipo text, observacao text, arquivo text, nome_arquivo text, criado_em timestamptz, lida_em timestamptz,
               resposta text, respondida_em timestamptz, resposta_vista boolean, transcricao text, titulo text, pasta_id uuid, duracao integer)
language sql stable security definer set search_path = public as $$
  select l.id, l.envio, l.de, pd.nome, l.para, pp.nome, a.nome, l.tipo, l.observacao, l.arquivo, l.nome_arquivo, l.criado_em, l.lida_em,
         l.resposta, l.respondida_em, l.resposta_vista, l.transcricao, l.titulo, l.pasta_id, l.duracao
    from ligacoes l join perfis pd on pd.id = l.de left join perfis pp on pp.id = l.para left join agentes a on a.id = l.agente_id
   where l.de = auth.uid() or l.para = auth.uid()
   order by l.criado_em desc
   limit 1000;
$$;
revoke all on function public.minhas_ligacoes() from public, anon;
grant execute on function public.minhas_ligacoes() to authenticated;
grant select, insert, update, delete on public.ligacoes_pastas to authenticated;
