-- VORA STO · O financeiro também vê e responde os chamados do T.I.

create or replace function public.atende_chamados() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('ti', 'financeiro'), false) or public.is_admin() $$;
grant execute on function public.atende_chamados() to authenticated;

drop policy if exists ch_ver on public.chamados;
create policy ch_ver on public.chamados for select to authenticated using (aberto_por = auth.uid() or public.atende_chamados());
drop policy if exists ch_atualizar on public.chamados;
create policy ch_atualizar on public.chamados for update to authenticated using (aberto_por = auth.uid() or public.atende_chamados()) with check (true);

create or replace function public.chamado_antes() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.aberto_por := auth.uid(); new.status := 'aberto'; new.atendente := null; new.resposta := null; new.resolvido_em := null;
    select coalesce(nullif(trim(p.avatar), ''), a.nome, l.nome, p.nome) into new.aberto_nome
      from perfis p left join agentes a on a.id = p.agente_id left join liderancas l on l.id = p.lideranca_id where p.id = auth.uid();
  else
    new.aberto_por := old.aberto_por; new.aberto_nome := old.aberto_nome; new.criado_em := old.criado_em;
    -- quem abriu só pode cancelar o próprio chamado em aberto
    if not public.atende_chamados() then
      if old.aberto_por <> auth.uid() or old.status <> 'aberto' or new.status <> 'cancelado' then raise exception 'Só o T.I. e o financeiro atualizam chamados.'; end if;
      new.titulo := old.titulo; new.descricao := old.descricao; new.categoria := old.categoria; new.prioridade := old.prioridade;
    end if;
    if new.status in ('andamento', 'resolvido') and (old.atendente is null or new.status <> old.status) then
      new.atendente := auth.uid();
      select coalesce(nullif(trim(avatar), ''), nome) into new.atendente_nome from perfis where id = auth.uid();
    end if;
    new.resolvido_em := case when new.status = 'resolvido' then coalesce(old.resolvido_em, now()) end;
  end if;
  new.atualizado_em := now();
  return new;
end $$;
drop trigger if exists chamado_antes on public.chamados;
create trigger chamado_antes before insert or update on public.chamados for each row execute function public.chamado_antes();
