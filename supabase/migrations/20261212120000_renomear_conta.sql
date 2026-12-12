-- Corrigir o nome de uma conta (só STO): troca o nome e o login (o login sai do nome, igual ao primeiro acesso).
-- A senha continua a mesma; a pessoa passa a entrar com o nome corrigido.
create or replace function public.renomear_conta(p_id uuid, p_nome text, p_login text) returns void
language plpgsql security definer set search_path = public, auth as $$
declare v_nome text := regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g');
begin
  if not public.is_admin() then raise exception 'Só o STO pode corrigir contas.'; end if;
  if length(v_nome) < 3 then raise exception 'Informe o nome.'; end if;
  if coalesce(p_login, '') !~ '^[a-z0-9]+(\.[a-z0-9]+)*$' then raise exception 'Nome inválido para login.'; end if;
  if exists (select 1 from public.perfis where login = p_login and id <> p_id) then raise exception 'Já existe uma conta com esse nome. Use nome e sobrenome.'; end if;
  update public.perfis set nome = v_nome, login = p_login where id = p_id;
  if not found then raise exception 'Conta não encontrada.'; end if;
  update auth.users set email = p_login || '@usuarios.vora-sto.app',
         raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('nome', v_nome)
   where id = p_id;
  begin
    update auth.identities set identity_data = identity_data || jsonb_build_object('email', p_login || '@usuarios.vora-sto.app')
     where user_id = p_id and provider = 'email';
  exception when undefined_table or undefined_column then null;
  end;
end $$;
revoke all on function public.renomear_conta(uuid, text, text) from public;
grant execute on function public.renomear_conta(uuid, text, text) to authenticated;
