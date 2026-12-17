-- SAC: nomes (do sistema) de quem abriu/respondeu, e avisos.
--   Resposta do suporte → avisa o agente e o head da equipe dele. SAC novo ou reenviado → avisa o suporte.
create or replace function public.sac_nomes()
returns table (id uuid, nome text) language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(trim(p.avatar), ''), p.nome) from perfis p
   where p.id in (select s.perfil_id from sac s where s.perfil_id = auth.uid() or public.sac_ve_todos()
                  union select e.autor from sac_eventos e join sac s on s.id = e.sac_id where s.perfil_id = auth.uid() or public.sac_ve_todos()) $$;
revoke execute on function public.sac_nomes() from public, anon;
grant execute on function public.sac_nomes() to authenticated;

create or replace function public.sac_avisar() returns trigger language plpgsql security definer set search_path = public as $$
declare s sac; eq text; st text;
begin
  if tg_table_name = 'sac' then
    insert into notificacoes (perfil_id, titulo, texto, rota)
    select p.id, 'Novo SAC', 'Cliente ' || new.cliente_email || ': ' || left(new.motivo, 120), 'sac' from perfis p where p.ativo and p.perfil = 'suporte';
    return new;
  end if;
  select * into s from sac where id = new.sac_id;
  if new.tipo = 'resposta' then
    st := case new.status when 'recebido' then 'recebido' when 'andamento' then 'em andamento' when 'resolvido' then 'resolvido' when 'nao_resolvido' then 'não resolvido' else coalesce(new.status, '') end;
    eq := public.ponto_equipe_de(s.perfil_id);
    insert into notificacoes (perfil_id, titulo, texto, rota)
    select p.id, 'SAC respondido', 'Cliente ' || s.cliente_email || ': ' || st || coalesce(' · prazo ' || to_char(new.prazo, 'DD/MM/YY'), '') || coalesce(' · ' || left(new.texto, 120), ''), 'sac'
      from perfis p where p.ativo and (p.id = s.perfil_id or (eq is not null and p.perfil = 'lider' and public.ponto_equipe_de(p.id) = eq));
  elsif new.tipo = 'reenvio' then
    insert into notificacoes (perfil_id, titulo, texto, rota)
    select p.id, 'SAC reenviado para revisão', 'Cliente ' || s.cliente_email || coalesce(': ' || left(new.texto, 120), ''), 'sac' from perfis p where p.ativo and p.perfil = 'suporte';
  end if;
  return new;
end $$;
drop trigger if exists sac_avisar on public.sac;
create trigger sac_avisar after insert on public.sac for each row execute function public.sac_avisar();
drop trigger if exists sac_avisar on public.sac_eventos;
create trigger sac_avisar after insert on public.sac_eventos for each row execute function public.sac_avisar();
