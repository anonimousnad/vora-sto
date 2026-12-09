-- VORA STO · Ficha do funcionário ligada ao agente automaticamente.
--   Procura o agente pelo avatar ou pelo nome da ficha (sem acento, maiúsculas), comparando com o nome do agente
--   e os nomes alternativos. Só liga quando há exatamente um agente que bate e ele ainda não tem ficha.
--   Vale ao cadastrar/editar a ficha, ao cadastrar um agente novo e para quem já está cadastrado (agora).

create or replace function public.achar_agente_da_ficha(p_nome text, p_avatar text) returns uuid
language sql stable security definer set search_path = public as $$
  with alvo as (select public.nome_chave(x) k from unnest(array[p_avatar, p_nome]) x where nullif(trim(x), '') is not null),
       cand as (
         select a.id from agentes a where public.nome_chave(a.nome) in (select k from alvo)
         union select n.agente_id from agente_nomes n where public.nome_chave(n.nome) in (select k from alvo))
  select case when (select count(*) from cand c where not exists (select 1 from funcionarios f where f.agente_id = c.id)) = 1
              then (select c.id from cand c where not exists (select 1 from funcionarios f where f.agente_id = c.id)) end
$$;

create or replace function public.ligar_ficha_agente() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.agente_id is null then new.agente_id := public.achar_agente_da_ficha(new.nome, new.avatar); end if;
  return new;
end $$;
drop trigger if exists ligar_agente on public.funcionarios;
create trigger ligar_agente before insert or update of nome, avatar, agente_id on public.funcionarios for each row execute function public.ligar_ficha_agente();

-- agente cadastrado depois da ficha: liga a ficha que ainda não tem agente e bate pelo nome ou avatar
create or replace function public.ligar_agente_novo() returns trigger
language plpgsql security definer set search_path = public as $$
declare f uuid;
begin
  select id into f from funcionarios
  where agente_id is null and public.nome_chave(new.nome) in (public.nome_chave(avatar), public.nome_chave(nome))
  limit 2;
  if found and (select count(*) from funcionarios where agente_id is null and public.nome_chave(new.nome) in (public.nome_chave(avatar), public.nome_chave(nome))) = 1
     and not exists (select 1 from funcionarios where agente_id = new.id) then
    update funcionarios set agente_id = new.id where id = f;
  end if;
  return new;
end $$;
drop trigger if exists ligar_ficha on public.agentes;
create trigger ligar_ficha after insert on public.agentes for each row execute function public.ligar_agente_novo();

-- quem já está cadastrado
update public.funcionarios f set agente_id = public.achar_agente_da_ficha(f.nome, f.avatar) where f.agente_id is null;
