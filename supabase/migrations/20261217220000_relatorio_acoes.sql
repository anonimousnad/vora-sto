-- Relatórios: ações marcadas como feitas (head do time ou STO). Somem da lista e só voltam se o motivo continuar depois de 14 dias.
create table if not exists public.relatorio_acoes (
  id bigint generated always as identity primary key,
  chave text not null,
  equipe_id text,
  feito_em timestamptz not null default now(),
  por uuid not null default auth.uid() references auth.users(id) on delete set null
);
create index if not exists relatorio_acoes_chave on public.relatorio_acoes (chave, feito_em desc);
alter table public.relatorio_acoes enable row level security;
drop policy if exists ra_ler on public.relatorio_acoes;
create policy ra_ler on public.relatorio_acoes for select to authenticated using (public.tem_acesso());
drop policy if exists ra_marcar on public.relatorio_acoes;
create policy ra_marcar on public.relatorio_acoes for insert to authenticated
  with check (por = auth.uid() and (public.is_admin() or (public.meu_perfil() = 'lider' and equipe_id = public.minha_equipe())));
drop policy if exists ra_desfazer on public.relatorio_acoes;
create policy ra_desfazer on public.relatorio_acoes for delete to authenticated
  using (public.is_admin() or (public.meu_perfil() = 'lider' and equipe_id = public.minha_equipe()));
