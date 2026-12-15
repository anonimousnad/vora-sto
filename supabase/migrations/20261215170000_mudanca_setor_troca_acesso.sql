-- VORA STO · Mudança de setor troca o acesso da conta automaticamente.
-- · A conta é achada pela ficha ou, se a ficha não tem conta ligada, pelo cadastro de agente (login do agente).
-- · Sem acesso escolhido na mudança, vale o do cargo novo (TI → T.I., Financeiro → Financeiro, Suporte → Suporte,
--   Head → Head, Closer → Closer, Agente → Agente, Diretoria → Diretoria). STO nunca é automático.

create or replace function public.perfil_do_cargo(p_cargo text) returns text
language sql immutable set search_path = public as $$
  select case p_cargo when 'Agente' then 'agente' when 'Closer' then 'closer' when 'Head' then 'lider'
    when 'Suporte' then 'suporte' when 'TI' then 'ti' when 'Financeiro' then 'financeiro' when 'Diretoria' then 'diretoria' end;
$$;

create or replace function public.aplicar_movimentos() returns int
language plpgsql security definer set search_path = public as $$
declare m record; f record; n int := 0; hoje date := (now() at time zone 'America/Sao_Paulo')::date; novo text; conta uuid;
begin
  perform set_config('sto.mudanca_setor', '1', true);
  for m in select * from funcionario_movimentos where status = 'agendada' and data <= hoje order by data, id for update skip locked loop
    select * into f from funcionarios where id = m.funcionario_id;
    novo := coalesce(m.perfil_para, public.perfil_do_cargo(m.cargo_para));
    conta := coalesce(f.perfil_id, (select p.id from perfis p where f.agente_id is not null and p.agente_id = f.agente_id order by p.ativo desc limit 1));
    update funcionarios set setor_id = m.setor_para, equipe_id = m.equipe_para, cargo = coalesce(m.cargo_para, cargo), atualizado_em = now()
     where id = m.funcionario_id;
    -- era agente ou closer e saiu da operação: fecha os ramais na véspera e tira da produtividade e do ranking
    if f.agente_id is not null and (novo is null or novo not in ('agente', 'closer')) then
      update agente_ramais set ate = m.data - 1 where agente_id = f.agente_id and (ate is null or ate >= m.data);
      update agentes set ativo = false where id = f.agente_id;
    elsif f.agente_id is not null and m.equipe_para is not null then
      update agentes set equipe_id = m.equipe_para where id = f.agente_id and papel = 'agente';
    end if;
    -- acesso: troca o perfil da conta (o login continua o mesmo)
    if novo is not null and conta is not null then
      update perfis set perfil = novo,
             agente_id = case when novo in ('agente', 'closer') then agente_id end,
             lideranca_id = case when novo = 'lider' then lideranca_id end
       where id = conta and perfil <> 'admin';
      update funcionarios set perfil_id = conta where id = m.funcionario_id and perfil_id is null;
    end if;
    update funcionario_movimentos set status = 'aplicada', aplicado_em = now(),
           perfil_para = coalesce(perfil_para, case when conta is not null then novo end) where id = m.id;
    n := n + 1;
  end loop;
  perform set_config('sto.mudanca_setor', '', true);
  return n;
end $$;
grant execute on function public.aplicar_movimentos() to authenticated;

-- corrige quem já mudou de setor e ficou com o acesso antigo
do $$
declare r record;
begin
  perform set_config('sto.mudanca_setor', '1', true);
  for r in
    select distinct on (f.id) f.id fid, p.id pid, public.perfil_do_cargo(m.cargo_para) novo
      from funcionario_movimentos m join funcionarios f on f.id = m.funcionario_id
      join perfis p on p.id = coalesce(f.perfil_id, (select x.id from perfis x where f.agente_id is not null and x.agente_id = f.agente_id order by x.ativo desc limit 1))
     where m.status = 'aplicada' and m.perfil_para is null and public.perfil_do_cargo(m.cargo_para) is not null
       and p.perfil in ('agente', 'closer') and public.perfil_do_cargo(m.cargo_para) not in ('agente', 'closer')
     order by f.id, m.data desc, m.id desc
  loop
    update perfis set perfil = r.novo, agente_id = null, lideranca_id = null where id = r.pid;
    update funcionarios set perfil_id = r.pid where id = r.fid and perfil_id is null;
  end loop;
  perform set_config('sto.mudanca_setor', '', true);
end $$;
