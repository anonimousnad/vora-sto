-- Pote de ouro: o resultado da semana que fechou é guardado por 15 min (antes era recalculado a cada pessoa: ~1,3 s cada).
create table if not exists public.pote_cache (semana date primary key, j jsonb not null, em timestamptz not null default now());
alter table public.pote_cache enable row level security;   -- só pelas funções

create or replace function public.pote_calc_cache(p_seg date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  select j into r from pote_cache where semana = p_seg and em > now() - interval '15 minutes';
  if r is not null then return r; end if;
  r := public.pote_calc(p_seg);
  insert into pote_cache (semana, j, em) values (p_seg, r, now()) on conflict (semana) do update set j = excluded.j, em = excluded.em;
  return r;
end $$;
revoke all on function public.pote_calc_cache(date) from public, anon, authenticated;

do $d$
declare def text;
begin
  select pg_get_functiondef('public.pote_ganho()'::regprocedure) into def;
  def := replace(def, 'j := public.pote_calc(w);', 'j := public.pote_calc_cache(w);');
  if def not like '%pote_calc_cache%' then raise exception 'pote_ganho: trecho não encontrado'; end if;
  execute def;
end $d$;
