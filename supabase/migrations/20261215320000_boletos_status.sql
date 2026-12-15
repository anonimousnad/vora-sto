-- VORA STO · Boletos e negados: status do atendimento, que o agente atualiza (Pendente, Aguardando pagamento, ...).
alter table public.boletos_negados add column if not exists andamento text not null default 'Pendente';

drop function if exists public.boletos_lista(text);
create or replace function public.boletos_lista(p_busca text default null)
returns table (id uuid, tipo text, cliente_nome text, cliente_email text, gerado_em date, ate date, situacao text, em_carencia boolean,
               responsavel text, equipe text, meu boolean, obs text, ativado_quem text, conta_codigo text, conta_agente text, conta_data date, criado_em timestamptz, andamento text)
language sql stable security definer set search_path = public as $$
  select b.id, b.tipo, b.cliente_nome,
         case when b.perfil_id = auth.uid() or public.gere_boletos() or public.meu_perfil() in ('lider', 'diretoria') then b.cliente_email else public.email_parcial(b.cliente_email) end,
         b.gerado_em, b.ate, b.situacao,
         b.situacao = 'aberto' and (now() at time zone 'America/Sao_Paulo')::date <= b.ate,
         a.nome, e.nome, b.perfil_id = auth.uid(),
         case when b.perfil_id = auth.uid() or public.gere_boletos() or public.meu_perfil() in ('lider', 'diretoria') then b.obs end,
         b.ativado_quem, b.conta_codigo, b.conta_agente, b.conta_data, b.criado_em, b.andamento
    from boletos_negados b join agentes a on a.id = b.agente_id left join equipes e on e.id = a.equipe_id
   where public.ve_boletos() and b.situacao <> 'cancelado'
     -- agentes e closers: só o que está em carência
     and (public.meu_perfil() not in ('agente', 'closer') or (b.situacao = 'aberto' and (now() at time zone 'America/Sao_Paulo')::date <= b.ate))
     and (coalesce(trim(p_busca), '') = ''
          or public.nome_chave(b.cliente_nome) like '%' || public.nome_chave(p_busca) || '%'
          or lower(b.cliente_email) like '%' || lower(trim(p_busca)) || '%')
   order by (b.situacao = 'aberto' and (now() at time zone 'America/Sao_Paulo')::date <= b.ate) desc, b.gerado_em desc, b.criado_em desc
   limit 500
$$;
revoke all on function public.boletos_lista(text) from public, anon;
grant execute on function public.boletos_lista(text) to authenticated;

-- registrar já com o status
drop function if exists public.registrar_boleto(text, text, text, date, text);
create or replace function public.registrar_boleto(p_tipo text, p_nome text, p_email text, p_data date, p_obs text default null, p_andamento text default 'Pendente')
returns uuid language plpgsql security definer set search_path = public as $$
declare ag uuid := public.meu_agente(); hoje date := (now() at time zone 'America/Sao_Paulo')::date; em text := lower(trim(coalesce(p_email, ''))); x record; novo uuid;
begin
  if public.meu_perfil() not in ('agente', 'closer') or ag is null then raise exception 'Só agentes e closers registram boletos e negados.'; end if;
  if p_tipo not in ('boleto', 'negado') then raise exception 'Tipo inválido.'; end if;
  if length(trim(coalesce(p_nome, ''))) < 5 or position(' ' in trim(p_nome)) = 0 then raise exception 'Informe o nome completo do cliente.'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail do cliente inválido.'; end if;
  if p_data is null or p_data > hoje or p_data < hoje - 7 then raise exception 'A data precisa ser de hoje ou dos últimos 7 dias.'; end if;
  select b.ate, a.nome into x from boletos_negados b join agentes a on a.id = b.agente_id
   where lower(b.cliente_email) = em and b.situacao = 'aberto' and b.ate >= hoje order by b.ate desc limit 1;
  if found then raise exception 'Este cliente já está em carência com % até %.', x.nome, to_char(x.ate, 'DD/MM'); end if;
  insert into boletos_negados (tipo, cliente_nome, cliente_email, gerado_em, agente_id, perfil_id, obs, andamento)
  values (p_tipo, trim(p_nome), em, p_data, ag, auth.uid(), nullif(trim(coalesce(p_obs, '')), ''), coalesce(nullif(trim(p_andamento), ''), 'Pendente')) returning id into novo;
  return novo;
end $$;
revoke all on function public.registrar_boleto(text, text, text, date, text, text) from public, anon;
grant execute on function public.registrar_boleto(text, text, text, date, text, text) to authenticated;

-- trocar o status (quem registrou, enquanto aberto; suporte e STO sempre)
create or replace function public.status_boleto(p_id uuid, p_andamento text) returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(p_andamento), '') = '' then raise exception 'Escolha o status.'; end if;
  update boletos_negados set andamento = left(trim(p_andamento), 60)
   where id = p_id and (public.gere_boletos() or (perfil_id = auth.uid() and situacao = 'aberto'));
  if not found then raise exception 'Registro não encontrado ou sem permissão.'; end if;
end $$;
revoke all on function public.status_boleto(uuid, text) from public, anon;
grant execute on function public.status_boleto(uuid, text) to authenticated;
