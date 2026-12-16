-- Desligamento na ficha desativa o login (perfis.ativo); reativar a ficha reativa o login.
-- Mudança de setor (sto.mudanca_setor = '1') não mexe no login.
create or replace function public.ficha_status_login()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('sto.mudanca_setor', true), '') = '1' then return new; end if;
  if new.status = 'desligado' and old.status is distinct from 'desligado' then
    update perfis set ativo = false
     where ativo and (id = new.perfil_id or (new.agente_id is not null and agente_id = new.agente_id));
  elsif new.status = 'ativo' and old.status = 'desligado' then
    update perfis set ativo = true
     where not ativo and (id = new.perfil_id or (new.agente_id is not null and agente_id = new.agente_id));
  end if;
  return new;
end $$;
revoke execute on function public.ficha_status_login() from public, anon, authenticated;

drop trigger if exists ficha_status_login on public.funcionarios;
create trigger ficha_status_login after update of status on public.funcionarios
  for each row execute function public.ficha_status_login();

-- Logins de fichas já desligadas que ficaram ativos
update public.perfis p set ativo = false
 where p.ativo and p.perfil not in ('admin', 'diretoria')
   and exists (select 1 from public.funcionarios f
                where f.status = 'desligado' and (f.perfil_id = p.id or (f.agente_id is not null and f.agente_id = p.agente_id)))
   and not exists (select 1 from public.funcionarios f
                    where f.status <> 'desligado' and (f.perfil_id = p.id or (f.agente_id is not null and f.agente_id = p.agente_id)));
