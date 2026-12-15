-- Ligações:
-- 1) Diretoria usa Ligações como o head: recebe, envia, guarda na biblioteca (envia para qualquer agente, como o STO).
-- 2) Pastas da biblioteca do STO podem ser compartilhadas com heads e diretoria (só ouvem e baixam).
-- 3) Agentes pedem ligações (ex.: "quero ouvir a minha ligação de ontem às 15h"); STO e o head da equipe respondem.

-- 1) diretoria
create or replace function public.recebe_ligacao(p uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = p and ativo and perfil in ('admin','lider','diretoria'))
      or exists (select 1 from perfis pf join agentes a on a.id = pf.agente_id
                  where pf.id = p and pf.ativo and pf.perfil = 'agente'
                    and (public.is_admin() or public.meu_perfil() = 'diretoria' or (public.meu_perfil() = 'lider' and a.equipe_id = public.minha_equipe())));
$$;

drop policy if exists ligacoes_enviar on public.ligacoes;
create policy ligacoes_enviar on public.ligacoes for insert to authenticated
  with check (de = auth.uid() and public.meu_perfil() in ('admin','lider','diretoria')
    and (para is null or (para <> auth.uid() and public.recebe_ligacao(para))));

drop policy if exists pastas_dono on public.ligacoes_pastas;
create policy pastas_dono on public.ligacoes_pastas for all to authenticated
  using (dono = auth.uid()) with check (dono = auth.uid() and public.meu_perfil() in ('admin','lider','diretoria'));

drop policy if exists ligacoes_arq_subir on storage.objects;
create policy ligacoes_arq_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'ligacoes' and (storage.foldername(name))[1] = auth.uid()::text
    and public.meu_perfil() in ('admin','lider','diretoria'));

drop function if exists public.destinatarios_ligacao();
create function public.destinatarios_ligacao()
returns table (id uuid, nome text, perfil text, equipe text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(trim(p.avatar), ''), l.nome, p.nome), p.perfil, e.nome
    from perfis p left join liderancas l on l.id = p.lideranca_id left join equipes e on e.id = l.equipe_id
   where p.ativo and p.perfil in ('admin','lider','diretoria') and p.id <> auth.uid() and public.meu_perfil() in ('admin','lider','diretoria')
  union all
  select p.id, a.nome, 'agente', e.nome
    from perfis p join agentes a on a.id = p.agente_id left join equipes e on e.id = a.equipe_id
   where p.ativo and p.perfil = 'agente' and a.ativo
     and (public.is_admin() or public.meu_perfil() = 'diretoria' or (public.meu_perfil() = 'lider' and a.equipe_id = public.minha_equipe()))
  order by 3, 2;
$$;
revoke all on function public.destinatarios_ligacao() from public, anon;
grant execute on function public.destinatarios_ligacao() to authenticated;

-- 2) pastas compartilhadas
alter table public.ligacoes_pastas add column if not exists compartilhada boolean not null default false;
create or replace function public.ve_pasta_compartilhada(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('lider', 'diretoria') and exists (
    select 1 from ligacoes_pastas lp join perfis d on d.id = lp.dono where lp.id = p and lp.compartilhada and d.perfil = 'admin'), false) $$;
grant execute on function public.ve_pasta_compartilhada(uuid) to authenticated;

drop policy if exists pastas_compartilhadas on public.ligacoes_pastas;
create policy pastas_compartilhadas on public.ligacoes_pastas for select to authenticated using (public.ve_pasta_compartilhada(id));

create or replace function public.ligacoes_compartilhadas()
returns table (id uuid, envio uuid, de_nome text, agente_nome text, tipo text, observacao text, arquivo text, nome_arquivo text,
               criado_em timestamptz, transcricao text, titulo text, pasta_id uuid, duracao integer, pasta_nome text)
language sql stable security definer set search_path = public as $$
  select l.id, l.envio, coalesce(nullif(trim(d.avatar), ''), d.nome), a.nome, l.tipo, l.observacao, l.arquivo, l.nome_arquivo,
         l.criado_em, l.transcricao, l.titulo, l.pasta_id, l.duracao, lp.nome
    from ligacoes l join ligacoes_pastas lp on lp.id = l.pasta_id join perfis d on d.id = l.de left join agentes a on a.id = l.agente_id
   where l.para is null and public.ve_pasta_compartilhada(lp.id)
   order by lp.nome, l.criado_em desc
   limit 2000;
$$;
revoke all on function public.ligacoes_compartilhadas() from public, anon;
grant execute on function public.ligacoes_compartilhadas() to authenticated;

drop policy if exists ligacoes_arq_ver on storage.objects;
create policy ligacoes_arq_ver on storage.objects for select to authenticated
  using (bucket_id = 'ligacoes' and ((storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.ligacoes l where l.arquivo = name and l.para = auth.uid() and public.ligacao_visivel(l.para, l.criado_em))
    or exists (select 1 from public.ligacoes l where l.arquivo = name and l.de = auth.uid() and l.para is null)
    or exists (select 1 from public.ligacoes l where l.arquivo = name and l.para is null and l.pasta_id is not null and public.ve_pasta_compartilhada(l.pasta_id))));

-- 3) pedidos de ligação dos agentes
create table if not exists public.ligacao_pedidos (
  id bigserial primary key,
  perfil_id uuid not null default auth.uid() references public.perfis(id) on delete cascade,
  agente_id uuid references public.agentes(id) on delete set null,
  data date,
  hora text,
  descricao text not null check (length(trim(descricao)) between 3 and 1000),
  status text not null default 'pendente' check (status in ('pendente', 'atendido', 'recusado')),
  resposta text,
  respondido_por uuid references public.perfis(id) on delete set null,
  respondido_nome text,
  criado_em timestamptz not null default now(),
  respondido_em timestamptz
);
create index if not exists ligacao_pedidos_status on public.ligacao_pedidos (status, criado_em desc);

create or replace function public.ligacao_pedido_antes() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.perfil_id := auth.uid(); new.status := 'pendente'; new.resposta := null; new.respondido_por := null; new.respondido_em := null;
    select agente_id into new.agente_id from perfis where id = auth.uid();
  else
    new.perfil_id := old.perfil_id; new.agente_id := old.agente_id; new.descricao := old.descricao; new.data := old.data; new.hora := old.hora; new.criado_em := old.criado_em;
    if new.status <> old.status then
      new.respondido_por := auth.uid(); new.respondido_em := now();
      select coalesce(nullif(trim(avatar), ''), nome) into new.respondido_nome from perfis where id = auth.uid();
    end if;
  end if;
  return new;
end $$;
drop trigger if exists ligacao_pedido_antes on public.ligacao_pedidos;
create trigger ligacao_pedido_antes before insert or update on public.ligacao_pedidos for each row execute function public.ligacao_pedido_antes();

create or replace function public.responde_pedido_ligacao(p_agente uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.is_admin() or (public.meu_perfil() = 'lider' and exists (select 1 from agentes a where a.id = p_agente and a.equipe_id = public.minha_equipe())), false) $$;
grant execute on function public.responde_pedido_ligacao(uuid) to authenticated;

alter table public.ligacao_pedidos enable row level security;
drop policy if exists lpd_ver on public.ligacao_pedidos;
create policy lpd_ver on public.ligacao_pedidos for select to authenticated using (perfil_id = auth.uid() or public.responde_pedido_ligacao(agente_id));
drop policy if exists lpd_pedir on public.ligacao_pedidos;
create policy lpd_pedir on public.ligacao_pedidos for insert to authenticated with check (public.meu_perfil() = 'agente');
drop policy if exists lpd_responder on public.ligacao_pedidos;
create policy lpd_responder on public.ligacao_pedidos for update to authenticated using (public.responde_pedido_ligacao(agente_id)) with check (true);
grant select, insert, update on public.ligacao_pedidos to authenticated;
grant usage, select on sequence public.ligacao_pedidos_id_seq to authenticated;
