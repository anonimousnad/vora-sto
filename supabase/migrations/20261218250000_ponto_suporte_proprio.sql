-- O suporte pode corrigir as próprias batidas (direto no Ponto ou aprovando o próprio pedido de correção).
-- Fica registrado: origem da batida, hora original e quem decidiu. Os demais gestores continuam sem mexer no próprio ponto.
drop policy if exists pb_ger on public.ponto_batidas;
create policy pb_ger on public.ponto_batidas for all to authenticated
  using (public.gere_ponto() and (perfil_id <> auth.uid() or public.meu_perfil() = 'suporte'))
  with check (public.gere_ponto() and (perfil_id <> auth.uid() or public.meu_perfil() = 'suporte'));

create or replace function public.decidir_correcao(p_id bigint, p_aprovar boolean, p_resposta text default null) returns void
language plpgsql security definer set search_path = public as $$
declare s ponto_solicitacoes; quem text; h timestamptz;
begin
  select * into s from ponto_solicitacoes where id = p_id for update;
  if not found then raise exception 'Solicitação não encontrada.'; end if;
  if s.status <> 'pendente' then raise exception 'Essa solicitação já foi decidida.'; end if;
  if s.perfil_id = auth.uid() and coalesce(public.meu_perfil(), '') <> 'suporte' then raise exception 'Você não pode decidir a sua própria correção.'; end if;
  if not (public.gere_ponto() or public.meu_perfil() = 'diretoria' or public.ponto_da_equipe(s.perfil_id)) then raise exception 'Sem permissão.'; end if;
  select coalesce(nullif(trim(avatar), ''), nome) into quem from perfis where id = auth.uid();
  if p_aprovar then
    h := (s.dia + s.hora) at time zone 'America/Sao_Paulo';
    insert into ponto_batidas (perfil_id, dia, tipo, hora, origem, obs) values (s.perfil_id, s.dia, s.tipo, h, 'correcao', s.motivo)
    on conflict (perfil_id, dia, tipo) do update set hora_original = coalesce(ponto_batidas.hora_original, ponto_batidas.hora), hora = excluded.hora, origem = 'correcao', obs = excluded.obs;
  end if;
  update ponto_solicitacoes set status = case when p_aprovar then 'aprovada' else 'recusada' end, resposta = nullif(trim(coalesce(p_resposta, '')), ''),
         decidido_por = auth.uid(), decidido_nome = quem, decidido_em = now() where id = p_id;
end $$;
