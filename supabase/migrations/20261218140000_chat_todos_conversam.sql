-- Chat: todos conversam com todos sem pedido de amizade. Só o agente precisa de amizade aceita para abrir conversa com a diretoria.
create or replace function public.chat_privada(p_outro uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if p_outro is null or p_outro = auth.uid() or not exists (select 1 from public.perfis where id = p_outro and ativo and perfil <> 'candidato') then
    raise exception 'Pessoa não encontrada.'; end if;
  if coalesce(public.meu_perfil(), '') = 'agente' and exists (select 1 from public.perfis where id = p_outro and perfil = 'diretoria')
     and not exists (select 1 from public.chat_amizades where status = 'aceita' and ((de = auth.uid() and para = p_outro) or (de = p_outro and para = auth.uid())))
    then raise exception 'Peça amizade para conversar com a diretoria.'; end if;
  select c.id into v from public.chat_conversas c where c.tipo = 'p'
     and exists (select 1 from public.chat_part where conversa_id = c.id and perfil_id = auth.uid())
     and exists (select 1 from public.chat_part where conversa_id = c.id and perfil_id = p_outro) limit 1;
  if v is null then
    insert into public.chat_conversas (tipo, criador) values ('p', auth.uid()) returning id into v;
    insert into public.chat_part (conversa_id, perfil_id) values (v, auth.uid()), (v, p_outro);
  else update public.chat_part set oculta = false where conversa_id = v and perfil_id = auth.uid(); end if;
  return v;
end $$;

-- pedidos pendentes que deixaram de ser necessários viram amizade aceita (só fica pendente agente → diretoria)
update public.chat_amizades a set status = 'aceita'
 where a.status = 'pendente'
   and not exists (select 1 from public.perfis d, public.perfis o
                    where d.id = a.para and d.perfil = 'diretoria' and o.id = a.de and o.perfil = 'agente');
