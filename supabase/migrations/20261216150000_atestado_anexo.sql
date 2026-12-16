-- VORA STO · Atestado com anexo (opcional) na justificativa do ponto.
--   Quem anexa: o head (só da própria equipe) e o suporte. Quem abre o arquivo: head (da equipe), diretoria e suporte.
--   O funcionário não anexa nem vê o arquivo. Heads passam a lançar justificativas da própria equipe.

alter table public.ponto_justificativas add column if not exists anexo text;   -- caminho no bucket "atestados": <pessoa>/<arquivo>

-- equipe de uma pessoa do ponto (conta ou agente sem conta)
create or replace function public.ponto_equipe_de(p_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select coalesce(a.equipe_id, a.escopo_equipe_id, l.equipe_id) from perfis p left join agentes a on a.id = p.agente_id left join liderancas l on l.id = p.lideranca_id where p.id = p_id),
    (select coalesce(a.equipe_id, a.escopo_equipe_id) from agentes a where a.id = p_id)) $$;

create or replace function public.head_da_pessoa(p_perfil uuid, p_agente uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() = 'lider' and public.minha_equipe() is not null
    and public.ponto_equipe_de(coalesce(p_perfil, p_agente)) = public.minha_equipe(), false) $$;

drop policy if exists pj_head on public.ponto_justificativas;
create policy pj_head on public.ponto_justificativas for all to authenticated
  using (public.head_da_pessoa(perfil_id, agente_id)) with check (public.head_da_pessoa(perfil_id, agente_id));

-- arquivo: pode abrir/enviar quem é suporte, diretoria (só abrir) ou head da pessoa da pasta
create or replace function public.atestado_acesso(p_pasta text, p_enviar boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare id uuid;
begin
  begin id := p_pasta::uuid; exception when others then return false; end;
  if public.meu_perfil() = 'suporte' then return true; end if;
  if public.meu_perfil() = 'diretoria' then return not p_enviar; end if;
  return public.head_da_pessoa(id, id);
end $$;

insert into storage.buckets (id, name, public, file_size_limit) values ('atestados', 'atestados', false, 10485760) on conflict (id) do nothing;
drop policy if exists atestados_ver on storage.objects;
create policy atestados_ver on storage.objects for select to authenticated
  using (bucket_id = 'atestados' and public.atestado_acesso((storage.foldername(name))[1], false));
drop policy if exists atestados_enviar on storage.objects;
create policy atestados_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'atestados' and public.atestado_acesso((storage.foldername(name))[1], true));
drop policy if exists atestados_apagar on storage.objects;
create policy atestados_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'atestados' and public.atestado_acesso((storage.foldername(name))[1], true));

revoke all on function public.ponto_equipe_de(uuid), public.head_da_pessoa(uuid, uuid), public.atestado_acesso(text, boolean) from public, anon;
grant execute on function public.ponto_equipe_de(uuid), public.head_da_pessoa(uuid, uuid), public.atestado_acesso(text, boolean) to authenticated;
