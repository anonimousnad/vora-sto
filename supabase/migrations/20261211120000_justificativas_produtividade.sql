-- Justificativa de improdutividade: um motivo por agente e dia (saída no meio do expediente, atestado, problema técnico…),
-- com horário opcional de saída e volta. Não esconde os números do dia: só explica a produtividade baixa.
create table if not exists public.justificativas_prod (
  data date not null,
  agente_id uuid not null references public.agentes(id) on delete cascade,
  motivo text not null,
  de time, ate time,
  obs text,
  por uuid default auth.uid(),
  em timestamptz not null default now(),
  primary key (data, agente_id)
);
alter table public.justificativas_prod enable row level security;
drop policy if exists admin_tudo on public.justificativas_prod;
create policy admin_tudo on public.justificativas_prod for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists escopo on public.justificativas_prod;
create policy escopo on public.justificativas_prod for select to authenticated
  using (public.meu_perfil() in ('lider', 'diretoria') or public.pode_ver_agente(agente_id));
grant select, insert, update, delete on public.justificativas_prod to authenticated;
