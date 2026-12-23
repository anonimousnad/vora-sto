-- Pesquisas: quem ainda não respondeu (STO, diretoria e heads) e lembrete para eles.
create or replace function public.pesquisa_faltam(p_id uuid) returns table (perfil_id uuid, nome text, equipe text)
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(public.meu_perfil(), '') not in ('admin', 'diretoria', 'lider') then raise exception 'Sem permissão.'; end if;
  return query
    select p.id, coalesce(a.nome, p.nome), coalesce(e.nome, a.equipe_id)
      from perfis p join agentes a on a.id = p.agente_id left join equipes e on e.id = a.equipe_id
     where p.ativo and p.perfil = 'agente' and a.ativo
       and not exists (select 1 from pesquisa_respondeu r where r.pesquisa_id = p_id and r.perfil_id = p.id)
     order by 3, 2;
end $$;

create or replace function public.pesquisa_lembrar(p_id uuid) returns int
language plpgsql security definer set search_path = public as $$
declare q pesquisas; n int;
begin
  if coalesce(public.meu_perfil(), '') not in ('admin', 'diretoria', 'lider') then raise exception 'Sem permissão.'; end if;
  select * into q from pesquisas where id = p_id;
  if not found or not q.aberta then raise exception 'A pesquisa não está aberta.'; end if;
  insert into notificacoes (perfil_id, titulo, texto, rota)
    select f.perfil_id, 'Falta responder a pesquisa', format('"%s" está esperando a sua resposta. Responda pelo Feed.', q.titulo), 'feed'
      from public.pesquisa_faltam(p_id) f;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.pesquisa_faltam(uuid), public.pesquisa_lembrar(uuid) from public, anon;
grant execute on function public.pesquisa_faltam(uuid), public.pesquisa_lembrar(uuid) to authenticated;
