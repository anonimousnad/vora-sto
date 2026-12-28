-- Folha semanal: o financeiro (ou a diretoria) pode
--   1) mandar uma promoção semanal para ser paga no salário (ex.: o agente pediu), e desfazer isso;
--   2) justificar por que uma promoção ainda não foi paga.
-- Tudo fica no histórico (promo_pagto_log).
alter table public.promo_registros add column if not exists no_salario boolean not null default false;
alter table public.promo_registros add column if not exists obs_financeiro text;

alter table public.promo_pagto_log drop constraint if exists promo_pagto_log_acao_check;
alter table public.promo_pagto_log add constraint promo_pagto_log_acao_check check (acao in ('desfeito', 'corrigido', 'para_salario', 'volta_semanal', 'justificado'));
alter table public.promo_pagto_log add column if not exists motivo text;

create or replace function public.promo_mover_salario(p_id uuid, p_salario boolean, p_motivo text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r promo_registros; sem boolean;
begin
  if not coalesce(public.meu_perfil() in ('financeiro', 'diretoria'), false) then raise exception 'Sem permissão.'; end if;
  select * into r from promo_registros where id = p_id for update;
  if not found then raise exception 'Promoção não encontrada.'; end if;
  select pagamento = 'semanal' into sem from promocoes where id = r.promocao_id;
  if not sem then raise exception 'Esta promoção já é paga no salário.'; end if;
  if r.status in ('recusada', 'cancelada') then raise exception 'Esta promoção foi recusada ou cancelada.'; end if;
  if p_salario and coalesce(r.valor_pago, 0) > 0 then raise exception 'Esta promoção já tem pagamento lançado. Desfaça o pagamento antes de mandar para o salário.'; end if;
  if r.no_salario = p_salario then return; end if;
  perform public.promo_pagto_registrar(p_id, case when p_salario then 'para_salario' else 'volta_semanal' end, null);
  update promo_pagto_log set motivo = nullif(trim(coalesce(p_motivo, '')), '') where id = (select max(id) from promo_pagto_log where registro_id = p_id);
  update promo_registros set no_salario = p_salario,
         obs_financeiro = case when p_salario then coalesce(nullif(trim(coalesce(p_motivo, '')), ''), 'Vai no salário') else null end,
         atualizado_em = now()
   where id = p_id;
end $$;

create or replace function public.promo_justificar(p_id uuid, p_texto text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.meu_perfil() in ('financeiro', 'diretoria'), false) then raise exception 'Sem permissão.'; end if;
  if not exists (select 1 from promo_registros where id = p_id) then raise exception 'Promoção não encontrada.'; end if;
  perform public.promo_pagto_registrar(p_id, 'justificado', null);
  update promo_pagto_log set motivo = nullif(trim(coalesce(p_texto, '')), '') where id = (select max(id) from promo_pagto_log where registro_id = p_id);
  update promo_registros set obs_financeiro = nullif(trim(coalesce(p_texto, '')), ''), atualizado_em = now() where id = p_id;
end $$;

revoke all on function public.promo_mover_salario(uuid, boolean, text), public.promo_justificar(uuid, text) from public, anon;
grant execute on function public.promo_mover_salario(uuid, boolean, text), public.promo_justificar(uuid, text) to authenticated;

-- quem foi para o salário não é paga pela folha semanal
do $d$
declare def text;
begin
  select pg_get_functiondef('public.pagar_promo(uuid,numeric,date,text)'::regprocedure) into def;
  if def not like '%no_salario%' then
    def := regexp_replace(def, '(\n  falta := round\(r\.valor - r\.valor_pago, 2\))',
      E'\n  if r.no_salario then raise exception ''Esta promoção vai no salário. Para pagar na semana, tire do salário antes.''; end if;\\1');
    if def not like '%no_salario%' then raise exception 'pagar_promo: trecho não encontrado'; end if;
    execute def;
  end if;
end $d$;
