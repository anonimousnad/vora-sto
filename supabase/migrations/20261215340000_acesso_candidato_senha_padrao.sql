-- VORA STO · Acesso do candidato sem link: login com primeiro e segundo nome e senha padrão do treinamento
-- (criado pela função acesso-candidato). Quando vira agente, cria a própria senha no primeiro login.
alter table public.perfis add column if not exists trocar_senha boolean not null default false;

create or replace function public.senha_trocada() returns void language sql security definer set search_path = public as $$
  update perfis set trocar_senha = false where id = auth.uid() $$;
revoke all on function public.senha_trocada() from public, anon;
grant execute on function public.senha_trocada() to authenticated;
