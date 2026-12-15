-- VORA STO · Boletos e negados: "Editar" e "Excluir" (no lugar de "Cancelar").
-- Quem registrou edita ou exclui os próprios enquanto estão abertos; o suporte e o STO, qualquer um.

create or replace function public.editar_boleto(p_id uuid, p_tipo text, p_nome text, p_email text, p_data date, p_obs text default null)
returns void language plpgsql security definer set search_path = public as $$
declare b boletos_negados; hoje date := (now() at time zone 'America/Sao_Paulo')::date; em text := lower(trim(coalesce(p_email, ''))); x record;
begin
  select * into b from boletos_negados where id = p_id for update;
  if not found or b.situacao = 'cancelado' then raise exception 'Registro não encontrado.'; end if;
  if not (public.gere_boletos() or (b.perfil_id = auth.uid() and b.situacao = 'aberto')) then raise exception 'Sem permissão para editar este registro.'; end if;
  if p_tipo not in ('boleto', 'negado') then raise exception 'Tipo inválido.'; end if;
  if length(trim(coalesce(p_nome, ''))) < 5 or position(' ' in trim(p_nome)) = 0 then raise exception 'Informe o nome completo do cliente.'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail do cliente inválido.'; end if;
  if p_data is null or p_data > hoje or (not public.gere_boletos() and p_data < hoje - 7) then raise exception 'A data precisa ser de hoje ou dos últimos 7 dias.'; end if;
  select bb.ate, a.nome into x from boletos_negados bb join agentes a on a.id = bb.agente_id
   where lower(bb.cliente_email) = em and bb.id <> p_id and bb.situacao = 'aberto' and bb.ate >= hoje order by bb.ate desc limit 1;
  if found then raise exception 'Este cliente já está em carência com % até %.', x.nome, to_char(x.ate, 'DD/MM'); end if;
  update boletos_negados set tipo = p_tipo, cliente_nome = trim(p_nome), cliente_email = em, gerado_em = p_data, obs = nullif(trim(coalesce(p_obs, '')), '')
   where id = p_id;
end $$;
revoke all on function public.editar_boleto(uuid, text, text, text, date, text) from public, anon;
grant execute on function public.editar_boleto(uuid, text, text, text, date, text) to authenticated;

create or replace function public.excluir_boleto(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  delete from boletos_negados where id = p_id and (public.gere_boletos() or (perfil_id = auth.uid() and situacao = 'aberto'));
  if not found then raise exception 'Registro não encontrado ou sem permissão para excluir.'; end if;
end $$;
revoke all on function public.excluir_boleto(uuid) from public, anon;
grant execute on function public.excluir_boleto(uuid) to authenticated;
