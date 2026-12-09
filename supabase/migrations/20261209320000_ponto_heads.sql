-- VORA STO · Heads ajustam o ponto dos agentes da própria equipe quando solicitados.
-- O head vê o ponto da equipe, lança ou corrige batidas e decide os pedidos de correção dos agentes da equipe.
-- Justificativas, medidas (advertência e multa) e o restante continuam com o suporte e o STO.
create or replace function public.ponto_da_equipe(p_perfil uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() = 'lider' and public.minha_equipe() is not null and exists (
    select 1 from perfis p join agentes a on a.id = p.agente_id
     where p.id = p_perfil and coalesce(a.equipe_id, a.escopo_equipe_id) = public.minha_equipe()), false)
$$;
grant execute on function public.ponto_da_equipe(uuid) to authenticated;

drop policy if exists pb_ver on public.ponto_batidas;
create policy pb_ver on public.ponto_batidas for select to authenticated
  using (perfil_id = auth.uid() or public.ve_ponto() or public.ponto_da_equipe(perfil_id));
drop policy if exists pb_head on public.ponto_batidas;
create policy pb_head on public.ponto_batidas for all to authenticated
  using (public.ponto_da_equipe(perfil_id) and perfil_id <> auth.uid()) with check (public.ponto_da_equipe(perfil_id) and perfil_id <> auth.uid());

drop policy if exists ps_ver on public.ponto_solicitacoes;
create policy ps_ver on public.ponto_solicitacoes for select to authenticated
  using (perfil_id = auth.uid() or public.ve_ponto() or public.ponto_da_equipe(perfil_id));

drop policy if exists pm_ver on public.ponto_medidas;
create policy pm_ver on public.ponto_medidas for select to authenticated
  using (perfil_id = auth.uid() or public.ve_ponto() or public.ponto_da_equipe(perfil_id));

create or replace function public.decidir_correcao(p_id bigint, p_aprovar boolean, p_resposta text default null) returns void
language plpgsql security definer set search_path = public as $$
declare s ponto_solicitacoes; quem text; h timestamptz;
begin
  select * into s from ponto_solicitacoes where id = p_id for update;
  if not found then raise exception 'Solicitação não encontrada.'; end if;
  if s.status <> 'pendente' then raise exception 'Essa solicitação já foi decidida.'; end if;
  if s.perfil_id = auth.uid() then raise exception 'Você não pode decidir a sua própria correção.'; end if;
  if not (public.gere_ponto() or public.meu_perfil() = 'diretoria' or public.ponto_da_equipe(s.perfil_id)) then raise exception 'Sem permissão.'; end if;
  select coalesce(nullif(trim(avatar), ''), nome) into quem from perfis where id = auth.uid();
  if p_aprovar then
    h := (s.dia + s.hora) at time zone 'America/Sao_Paulo';
    insert into ponto_batidas (perfil_id, dia, tipo, hora, origem, obs)
    values (s.perfil_id, s.dia, s.tipo, h, 'correcao', s.motivo)
    on conflict (perfil_id, dia, tipo) do update
      set hora_original = coalesce(ponto_batidas.hora_original, ponto_batidas.hora), hora = excluded.hora, origem = 'correcao', obs = excluded.obs;
  end if;
  update ponto_solicitacoes set status = case when p_aprovar then 'aprovada' else 'recusada' end,
         resposta = nullif(trim(coalesce(p_resposta, '')), ''), decidido_por = auth.uid(), decidido_nome = quem, decidido_em = now()
   where id = p_id;
end $$;

-- pessoas do ponto: o head vê só os agentes da equipe
drop function if exists public.ponto_pessoas();
create or replace function public.ponto_pessoas() returns table (id uuid, nome text, perfil text, equipe text, agente_id uuid, conta boolean)
language sql stable security definer set search_path = public as $$
  select x.id, x.nome, x.perfil, x.equipe, x.agente_id, x.conta from (
    select p.id, coalesce(a.nome, nullif(trim(p.avatar), ''), p.nome) as nome, p.perfil,
           coalesce(e.nome, ee.nome, case p.perfil when 'suporte' then 'Suporte' when 'ti' then 'TI' else 'Geral' end) as equipe, p.agente_id, true as conta,
           coalesce(a.equipe_id, a.escopo_equipe_id) as eq
      from perfis p left join agentes a on a.id = p.agente_id
           left join equipes e on e.id = a.equipe_id left join equipes ee on ee.id = a.escopo_equipe_id
     where p.ativo and p.perfil in ('agente', 'closer', 'suporte', 'ti')
    union all
    select a.id, a.nome, a.papel, coalesce(e.nome, ee.nome, a.rotulo, 'Geral'), a.id, false, coalesce(a.equipe_id, a.escopo_equipe_id)
      from agentes a left join equipes e on e.id = a.equipe_id left join equipes ee on ee.id = a.escopo_equipe_id
     where a.ativo and not exists (select 1 from perfis p where p.agente_id = a.id and p.ativo)
  ) x
  where public.ve_ponto() or (public.meu_perfil() = 'lider' and public.minha_equipe() is not null and x.eq = public.minha_equipe())
  order by case x.perfil when 'agente' then 0 when 'closer' then 1 else 2 end, x.equipe, x.nome
$$;
grant execute on function public.ponto_pessoas() to authenticated;
