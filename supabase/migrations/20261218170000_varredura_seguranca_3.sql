-- Varredura de segurança 3 (18/12/2026)

-- 1) Conta desativada não entra mais: bloqueia o login e encerra as sessões abertas. Reativou, desbloqueia.
create or replace function public.bloquear_login_inativo() returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  if new.ativo is distinct from old.ativo then
    update auth.users set banned_until = case when new.ativo then null else 'infinity'::timestamptz end where id = new.id;
    if not new.ativo then
      delete from auth.refresh_tokens where user_id = new.id::text;
      delete from auth.sessions where user_id = new.id;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.bloquear_login_inativo() from public, anon, authenticated;
drop trigger if exists bloquear_login_inativo on public.perfis;
create trigger bloquear_login_inativo after update of ativo on public.perfis for each row execute function public.bloquear_login_inativo();

-- contas que já estão desativadas
update auth.users u set banned_until = 'infinity' from public.perfis p where p.id = u.id and not p.ativo and u.banned_until is null;
delete from auth.refresh_tokens t using public.perfis p where p.id::text = t.user_id and not p.ativo;
delete from auth.sessions s using public.perfis p where p.id = s.user_id and not p.ativo;

-- 2) Limites nos depósitos de arquivos que estavam sem limite
update storage.buckets set file_size_limit = 104857600 where id = 'audios';
update storage.buckets set file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'] where id = 'avatares';

-- 3) Avisos do painel de segurança do Supabase
alter function public.tarefa_bate(jsonb, date) set search_path = public;
