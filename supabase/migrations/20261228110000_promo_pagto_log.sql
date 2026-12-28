-- Folha semanal: registro de quem desfez ou corrigiu um pagamento de promoção (o desfazer apagava sem deixar rastro).
create table if not exists public.promo_pagto_log (
  id bigserial primary key,
  registro_id uuid,
  acao text not null check (acao in ('desfeito', 'corrigido')),
  descricao text,
  valor_antes numeric,
  valor_depois numeric,
  pago_em_antes timestamptz,
  por uuid references public.perfis(id) on delete set null,
  por_nome text,
  em timestamptz not null default now()
);
alter table public.promo_pagto_log enable row level security;
revoke all on public.promo_pagto_log from anon, authenticated;
grant select on public.promo_pagto_log to authenticated;
drop policy if exists ppl_ver on public.promo_pagto_log;
create policy ppl_ver on public.promo_pagto_log for select to authenticated
  using ((select public.meu_perfil()) in ('admin', 'diretoria', 'financeiro'));

create or replace function public.promo_pagto_registrar(p_id uuid, p_acao text, p_depois numeric) returns void
language sql security definer set search_path = public as $$
  insert into promo_pagto_log (registro_id, acao, descricao, valor_antes, valor_depois, pago_em_antes, por, por_nome)
  select r.id, p_acao,
         coalesce(p.nome, 'Promoção') || ' · ' || coalesce(a.nome, l.nome, '') || ' · ' || coalesce(r.referencia, ''),
         r.valor_pago, p_depois, r.pago_em, auth.uid(),
         (select coalesce(nullif(trim(pf.avatar), ''), pf.nome) from perfis pf where pf.id = auth.uid())
    from promo_registros r left join promocoes p on p.id = r.promocao_id
    left join agentes a on a.id = r.agente_id left join liderancas l on l.id = r.lideranca_id
   where r.id = p_id;
$$;
revoke all on function public.promo_pagto_registrar(uuid, text, numeric) from public, anon, authenticated;

do $d$
declare def text;
begin
  select pg_get_functiondef('public.desfazer_pagto_promo(uuid)'::regprocedure) into def;
  def := replace(def, $q$  perform public.pago_mais_conferir(p_id, 0);$q$, $q$  perform public.promo_pagto_registrar(p_id, 'desfeito', 0);
  perform public.pago_mais_conferir(p_id, 0);$q$);
  if def not like '%promo_pagto_registrar%' then raise exception 'desfazer_pagto_promo: trecho não encontrado'; end if;
  execute def;

  select pg_get_functiondef('public.corrigir_pagto_promo(uuid,numeric,date,text)'::regprocedure) into def;
  def := replace(def, $q$  perform public.pago_mais_conferir(p_id, v);$q$, $q$  perform public.promo_pagto_registrar(p_id, 'corrigido', v);
  perform public.pago_mais_conferir(p_id, v);$q$);
  if def not like '%promo_pagto_registrar%' then raise exception 'corrigir_pagto_promo: trecho não encontrado'; end if;
  execute def;
end $d$;
