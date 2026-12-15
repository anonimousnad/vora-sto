-- Funcionários: o head registra o desligamento de quem é da própria equipe (o resto da ficha continua com suporte, STO e financeiro).
create or replace function public.desligar_funcionario(p_id uuid, p_data date, p_obs text default null) returns void
language plpgsql security definer set search_path = public as $$
declare f funcionarios;
begin
  select * into f from funcionarios where id = p_id;
  if not found then raise exception 'Funcionário não encontrado.'; end if;
  if not (public.gere_pessoas() or (public.meu_perfil() = 'lider' and f.equipe_id is not null and f.equipe_id = public.minha_equipe())) then
    raise exception 'Sem permissão para desligar este funcionário.'; end if;
  if f.status <> 'ativo' then raise exception 'Este funcionário não está ativo.'; end if;
  if p_data is null then raise exception 'Informe a data do desligamento.'; end if;
  update funcionarios set status = 'desligado', desligamento = p_data,
         obs = nullif(concat_ws(E'\n', f.obs, case when nullif(trim(coalesce(p_obs, '')), '') is not null then 'Desligamento: ' || trim(p_obs) end), '')
   where id = p_id;
end $$;
grant execute on function public.desligar_funcionario(uuid, date, text) to authenticated;
