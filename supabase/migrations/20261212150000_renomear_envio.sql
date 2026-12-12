-- Título de um envio com vários áudios: quem enviou pode trocar (vale para todos os áudios e para quem recebeu).
create or replace function public.renomear_envio(p_lote uuid, p_titulo text) returns void
language plpgsql security definer set search_path = public as $$
declare t text := nullif(trim(coalesce(p_titulo, '')), '');
begin
  if t is null then raise exception 'Escreva o título.'; end if;
  update ligacoes set lote_titulo = left(t, 120) where lote = p_lote and de = auth.uid();
  if not found then raise exception 'Envio não encontrado.'; end if;
end $$;
revoke all on function public.renomear_envio(uuid, text) from public, anon;
grant execute on function public.renomear_envio(uuid, text) to authenticated;
