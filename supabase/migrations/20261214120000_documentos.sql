-- Documentos (estilo ClickUp): espaços (pastas de cima), pastas e subpastas, com páginas escritas no sistema e anexos (arquivos, áudios, imagens).
-- Cada pasta define quem tem acesso (perfis, setores, pessoas incluídas e excluídas); subpasta herda da de cima enquanto "herda" estiver marcado.
-- Quem tem acesso modifica tudo dentro (páginas, subpastas, duplicar); compartilhar (mudar o acesso) e excluir a pasta inteira só a diretoria,
-- o STO e quem criou a pasta. A diretoria vê tudo. Agentes não têm acesso.

create table if not exists public.doc_pastas (
  id uuid primary key default gen_random_uuid(),
  pai_id uuid references public.doc_pastas(id) on delete cascade,
  nome text not null,
  cor text,
  ordem int not null default 0,
  herda boolean not null default true,
  ver_perfis text[] not null default '{}',
  ver_setores uuid[] not null default '{}',
  ver_incluir uuid[] not null default '{}',
  ver_excluir uuid[] not null default '{}',
  editar_perfis text[] not null default '{}',
  editar_incluir uuid[] not null default '{}',
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now()
);
create index if not exists doc_pastas_pai on public.doc_pastas (pai_id);

create table if not exists public.doc_paginas (
  id uuid primary key default gen_random_uuid(),
  pasta_id uuid not null references public.doc_pastas(id) on delete cascade,
  titulo text not null default 'Sem título',
  conteudo text not null default '',
  ordem int not null default 0,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_por uuid default auth.uid(),
  atualizado_em timestamptz not null default now()
);
create index if not exists doc_paginas_pasta on public.doc_paginas (pasta_id);

create table if not exists public.doc_anexos (
  id uuid primary key default gen_random_uuid(),
  pagina_id uuid not null references public.doc_paginas(id) on delete cascade,
  arquivo text not null,
  nome text not null,
  tipo text,
  tamanho bigint,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now()
);
create index if not exists doc_anexos_pagina on public.doc_anexos (pagina_id);

-- setor de quem está logado (pela ficha em Funcionários)
create or replace function public.meu_setor() returns uuid language sql stable security definer set search_path = public as $$
  select f.setor_id from funcionarios f
   where f.status <> 'desligado' and f.setor_id is not null
     and (f.perfil_id = auth.uid() or (public.meu_agente() is not null and f.agente_id = public.meu_agente()))
   order by (f.perfil_id = auth.uid()) desc limit 1 $$;
grant execute on function public.meu_setor() to authenticated;

-- pasta que define o acesso: a própria, ou a primeira acima dela que não herda (a de cima de tudo nunca herda)
create or replace function public.doc_regra(p_pasta uuid) returns public.doc_pastas
language sql stable security definer set search_path = public as $$
  with recursive s as (
    select p.id, p.pai_id, p.herda, 0 as nivel from doc_pastas p where p.id = p_pasta
    union all
    select q.id, q.pai_id, q.herda, s.nivel + 1 from doc_pastas q join s on q.id = s.pai_id where s.herda
  )
  select d.* from doc_pastas d where d.id = (select id from s order by nivel desc limit 1) $$;

create or replace function public.doc_ve(p_pasta uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare pf text := public.meu_perfil(); r doc_pastas; eu uuid := auth.uid();
begin
  if pf is null or pf in ('agente', 'candidato') then return false; end if;
  if pf = 'diretoria' then return true; end if;
  -- todas as pastas acima também precisam ser visíveis (não dá para entrar numa pasta escondida pelo caminho)
  if exists (select 1 from doc_pastas p where p.id = p_pasta and p.pai_id is not null) and not public.doc_ve((select pai_id from doc_pastas where id = p_pasta)) then return false; end if;
  if exists (select 1 from doc_pastas p where p.id = p_pasta and p.criado_por = eu) then return true; end if;
  r := public.doc_regra(p_pasta);
  if r.id is null then return false; end if;
  if eu = any(r.ver_excluir) then return false; end if;
  return pf = any(r.ver_perfis) or eu = any(r.ver_incluir) or coalesce(public.meu_setor() = any(r.ver_setores), false)
      or pf = any(r.editar_perfis) or eu = any(r.editar_incluir);
end $$;

-- quem tem acesso modifica o que está dentro
create or replace function public.doc_edita(p_pasta uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.doc_ve(p_pasta) $$;
grant execute on function public.doc_ve(uuid) to authenticated;
grant execute on function public.doc_edita(uuid) to authenticated;
revoke all on function public.doc_regra(uuid) from public, anon;

-- compartilhar (mudar o acesso) e excluir a pasta inteira: diretoria, STO (nas pastas que vê) e quem criou a pasta
create or replace function public.doc_gerencia(p_pasta uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() = 'diretoria', false)
      or (public.doc_ve(p_pasta) and (coalesce(public.meu_perfil() = 'admin', false) or exists (select 1 from doc_pastas where id = p_pasta and criado_por = auth.uid()))) $$;
grant execute on function public.doc_gerencia(uuid) to authenticated;

-- só a diretoria e o STO criam pastas na raiz; subpasta: quem edita a pasta de cima
create or replace function public.doc_pode_criar(p_pai uuid) returns boolean language sql stable security definer set search_path = public as $$
  select case when p_pai is null then coalesce(public.meu_perfil() in ('diretoria', 'admin'), false) else public.doc_edita(p_pai) end $$;
grant execute on function public.doc_pode_criar(uuid) to authenticated;

-- mudar o acesso só quem gerencia; renomear/mover/excluir quem edita
create or replace function public.doc_pasta_guarda() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.herda, new.ver_perfis, new.ver_setores, new.ver_incluir, new.ver_excluir, new.editar_perfis, new.editar_incluir)
     is distinct from (old.herda, old.ver_perfis, old.ver_setores, old.ver_incluir, old.ver_excluir, old.editar_perfis, old.editar_incluir)
     and not public.doc_gerencia(old.id) then
    raise exception 'Só a diretoria, o STO ou quem criou a pasta muda o compartilhamento.';
  end if;
  if new.pai_id is distinct from old.pai_id and not public.doc_pode_criar(new.pai_id) then raise exception 'Sem permissão para mover para essa pasta.'; end if;
  new.criado_por := old.criado_por;
  return new;
end $$;
drop trigger if exists doc_pasta_guarda on public.doc_pastas;
create trigger doc_pasta_guarda before update on public.doc_pastas for each row execute function public.doc_pasta_guarda();

alter table public.doc_pastas add column if not exists cor text;
alter table public.doc_pastas enable row level security;
alter table public.doc_paginas enable row level security;
alter table public.doc_anexos enable row level security;
drop policy if exists dp_ver on public.doc_pastas;
create policy dp_ver on public.doc_pastas for select to authenticated using (public.doc_ve(id));
drop policy if exists dp_criar on public.doc_pastas;
create policy dp_criar on public.doc_pastas for insert to authenticated with check (public.doc_pode_criar(pai_id) and criado_por = auth.uid());
drop policy if exists dp_editar on public.doc_pastas;
create policy dp_editar on public.doc_pastas for update to authenticated using (public.doc_edita(id)) with check (true);
drop policy if exists dp_apagar on public.doc_pastas;
create policy dp_apagar on public.doc_pastas for delete to authenticated using (public.doc_gerencia(id));
drop policy if exists dg_ver on public.doc_paginas;
create policy dg_ver on public.doc_paginas for select to authenticated using (public.doc_ve(pasta_id));
drop policy if exists dg_escr on public.doc_paginas;
create policy dg_escr on public.doc_paginas for all to authenticated using (public.doc_edita(pasta_id)) with check (public.doc_edita(pasta_id));
drop policy if exists da_ver on public.doc_anexos;
create policy da_ver on public.doc_anexos for select to authenticated using (exists (select 1 from doc_paginas g where g.id = pagina_id and public.doc_ve(g.pasta_id)));
drop policy if exists da_escr on public.doc_anexos;
create policy da_escr on public.doc_anexos for all to authenticated
  using (exists (select 1 from doc_paginas g where g.id = pagina_id and public.doc_edita(g.pasta_id)))
  with check (exists (select 1 from doc_paginas g where g.id = pagina_id and public.doc_edita(g.pasta_id)));
grant select, insert, update, delete on public.doc_pastas, public.doc_paginas, public.doc_anexos to authenticated;

-- arquivos: guardados em documentos/<id da página>/...; vê quem vê a página, sobe e apaga quem edita
insert into storage.buckets (id, name, public, file_size_limit) values ('documentos', 'documentos', false, 104857600) on conflict (id) do nothing;
create or replace function public.doc_arq_pasta(p_nome text) returns uuid language sql stable security definer set search_path = public as $$
  select g.pasta_id from doc_paginas g where g.id::text = split_part(p_nome, '/', 1) $$;
grant execute on function public.doc_arq_pasta(text) to authenticated;
drop policy if exists doc_arq_ver on storage.objects;
create policy doc_arq_ver on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and (public.doc_ve(public.doc_arq_pasta(name))
         or exists (select 1 from public.doc_anexos a join public.doc_paginas g on g.id = a.pagina_id where a.arquivo = name and public.doc_ve(g.pasta_id))));
drop policy if exists doc_arq_subir on storage.objects;
create policy doc_arq_subir on storage.objects for insert to authenticated with check (bucket_id = 'documentos' and public.doc_edita(public.doc_arq_pasta(name)));
drop policy if exists doc_arq_apagar on storage.objects;
create policy doc_arq_apagar on storage.objects for delete to authenticated using (bucket_id = 'documentos' and public.doc_edita(public.doc_arq_pasta(name)));

-- um arquivo pode estar em mais de uma página (duplicada): só apaga o arquivo quando ninguém mais usa
create or replace function public.doc_arquivo_em_uso(p_arquivo text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from doc_anexos where arquivo = p_arquivo) $$;
grant execute on function public.doc_arquivo_em_uso(text) to authenticated;

-- duplicar pasta (com subpastas, páginas e anexos que a pessoa vê); a cópia fica ao lado da original
create or replace function public.doc_copiar(p_pasta uuid, p_pai uuid, p_nome text) returns uuid
language plpgsql security definer set search_path = public as $$
declare o doc_pastas; novo uuid; g record; ng uuid; s record;
begin
  select * into o from doc_pastas where id = p_pasta;
  insert into doc_pastas (pai_id, nome, ordem, herda, ver_perfis, ver_setores, ver_incluir, ver_excluir, editar_perfis, editar_incluir, criado_por)
  values (p_pai, p_nome, o.ordem + 1, o.herda, o.ver_perfis, o.ver_setores, o.ver_incluir, o.ver_excluir, o.editar_perfis, o.editar_incluir, auth.uid())
  returning id into novo;
  for g in select * from doc_paginas where pasta_id = p_pasta loop
    insert into doc_paginas (pasta_id, titulo, conteudo, ordem) values (novo, g.titulo, g.conteudo, g.ordem) returning id into ng;
    insert into doc_anexos (pagina_id, arquivo, nome, tipo, tamanho) select ng, arquivo, nome, tipo, tamanho from doc_anexos where pagina_id = g.id;
  end loop;
  for s in select * from doc_pastas where pai_id = p_pasta loop
    if public.doc_ve(s.id) then perform public.doc_copiar(s.id, novo, s.nome); end if;
  end loop;
  return novo;
end $$;
revoke all on function public.doc_copiar(uuid, uuid, text) from public, anon, authenticated;
create or replace function public.doc_duplicar_pasta(p_pasta uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare o doc_pastas;
begin
  select * into o from doc_pastas where id = p_pasta;
  if not found or not public.doc_ve(p_pasta) then raise exception 'Pasta não encontrada.'; end if;
  if not public.doc_pode_criar(o.pai_id) then raise exception 'Sem permissão para criar pastas aqui.'; end if;
  return public.doc_copiar(p_pasta, o.pai_id, o.nome || ' (cópia)');
end $$;
revoke all on function public.doc_duplicar_pasta(uuid) from public, anon;
grant execute on function public.doc_duplicar_pasta(uuid) to authenticated;

-- pessoas e setores para a tela de acesso (só nomes no sistema, sem dados pessoais)
create or replace function public.doc_pessoas() returns table (id uuid, nome text, perfil text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(trim(p.avatar), ''), a.nome, l.nome, p.nome), p.perfil
    from perfis p left join agentes a on a.id = p.agente_id left join liderancas l on l.id = p.lideranca_id
   where p.ativo and p.perfil not in ('agente', 'candidato') and public.meu_perfil() in ('diretoria', 'admin', 'suporte', 'lider', 'financeiro', 'closer')
   order by 2 $$;
grant execute on function public.doc_pessoas() to authenticated;
