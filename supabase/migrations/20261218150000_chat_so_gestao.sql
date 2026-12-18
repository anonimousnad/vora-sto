-- Chat: só para STO, heads, T.I., suporte e financeiro, sem ligações (a empresa já tem outro sistema de chat).
create or replace function public.chat_pode() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('admin', 'lider', 'ti', 'suporte', 'financeiro'), false)
$$;
create or replace function public.chat_pode_perfil(p_perfil uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where id = p_perfil and ativo and perfil in ('admin', 'lider', 'ti', 'suporte', 'financeiro'))
$$;
-- quem não tem o chat não lê nem escreve em conversa nenhuma
create or replace function public.chat_participa(p_conv uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.chat_pode() and exists (select 1 from public.chat_part where conversa_id = p_conv and perfil_id = auth.uid())
$$;
-- a lista de pessoas mostra só quem tem o chat
create or replace function public.chat_pessoas() returns table (id uuid, nome text, papel text, foto_path text, status text, recado text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(trim(a.nome), ''), nullif(trim(p.avatar), ''), l.nome, p.nome),
         case p.perfil when 'lider' then 'Head' when 'admin' then 'STO' when 'suporte' then 'Suporte' when 'ti' then 'T.I.' when 'financeiro' then 'Financeiro' else '' end,
         cp.foto_path, coalesce(cp.status, 'ausente'), cp.recado
    from public.perfis p left join public.agentes a on a.id = p.agente_id left join public.liderancas l on l.id = p.lideranca_id
    left join public.chat_perfis cp on cp.perfil_id = p.id
   where p.ativo and p.perfil in ('admin', 'lider', 'ti', 'suporte', 'financeiro') and public.chat_pode()
$$;
-- só abre conversa e grupo com quem tem o chat
create or replace function public.chat_privada(p_outro uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public.chat_pode() then raise exception 'Chat indisponível.'; end if;
  if p_outro is null or p_outro = auth.uid() or not public.chat_pode_perfil(p_outro) then raise exception 'Pessoa não encontrada.'; end if;
  select c.id into v from public.chat_conversas c where c.tipo = 'p'
     and exists (select 1 from public.chat_part where conversa_id = c.id and perfil_id = auth.uid())
     and exists (select 1 from public.chat_part where conversa_id = c.id and perfil_id = p_outro) limit 1;
  if v is null then
    insert into public.chat_conversas (tipo, criador) values ('p', auth.uid()) returning id into v;
    insert into public.chat_part (conversa_id, perfil_id) values (v, auth.uid()), (v, p_outro);
  else update public.chat_part set oculta = false where conversa_id = v and perfil_id = auth.uid(); end if;
  return v;
end $$;
-- ligações desligadas
create or replace function public.chat_lig_pode(p_perfil uuid default auth.uid()) returns boolean language sql stable security definer set search_path = public as $$
  select false
$$;
-- grupos: só com quem tem o chat
create or replace function public.chat_grupo(p_nome text, p_membros uuid[], p_exp bigint default 0) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public.chat_pode() or public.meu_perfil() not in ('admin', 'lider', 'suporte') then raise exception 'Só a gestão cria grupos.'; end if;
  if coalesce(trim(p_nome), '') = '' then raise exception 'Dê um nome ao grupo.'; end if;
  insert into public.chat_conversas (tipo, nome, criador, exp_ms) values ('g', trim(p_nome), auth.uid(), coalesce(p_exp, 0)) returning id into v;
  insert into public.chat_part (conversa_id, perfil_id, admin) values (v, auth.uid(), true);
  insert into public.chat_part (conversa_id, perfil_id) select v, x from unnest(p_membros) x
   where x <> auth.uid() and public.chat_pode_perfil(x) on conflict do nothing;
  perform public._chat_sis(v, 'criou o grupo');
  return v;
end $$;
create or replace function public.chat_membro(p_conv uuid, p_perfil uuid, p_acao text) returns void
language plpgsql security definer set search_path = public as $$
declare n text;
begin
  if not public.chat_pode() or not exists (select 1 from public.chat_part pt join public.chat_conversas c on c.id = pt.conversa_id where pt.conversa_id = p_conv and pt.perfil_id = auth.uid() and pt.admin and c.tipo = 'g')
    then raise exception 'Só os admins do grupo fazem isso.'; end if;
  select coalesce(nome, '') into n from public.chat_pessoas() where id = p_perfil;
  if p_acao = 'adicionar' then
    if not public.chat_pode_perfil(p_perfil) then raise exception 'Pessoa não encontrada.'; end if;
    insert into public.chat_part (conversa_id, perfil_id) values (p_conv, p_perfil) on conflict do nothing; perform public._chat_sis(p_conv, 'adicionou ' || n);
  elsif p_acao = 'remover' then delete from public.chat_part where conversa_id = p_conv and perfil_id = p_perfil; perform public._chat_sis(p_conv, 'removeu ' || n);
  elsif p_acao = 'admin' then update public.chat_part set admin = true where conversa_id = p_conv and perfil_id = p_perfil; perform public._chat_sis(p_conv, 'tornou ' || n || ' admin');
  elsif p_acao = 'tiraradmin' then update public.chat_part set admin = false where conversa_id = p_conv and perfil_id = p_perfil; perform public._chat_sis(p_conv, 'tirou ' || n || ' de admin');
  else raise exception 'Ação inválida.'; end if;
end $$;
