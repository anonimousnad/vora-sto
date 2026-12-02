-- VORA STO · avaliações de habilidades com as notas de cada indicador
alter table public.avaliacoes_habilidade add column if not exists indicadores numeric[];
alter table public.avaliacoes_habilidade add column if not exists observacao text;
alter table public.avaliacoes_habilidade add column if not exists feedback_id uuid references public.feedbacks(id) on delete set null;

-- Observações do dia por equipe na produtividade (faltas, desligamentos, justificativas gerais)
create table if not exists public.observacoes_dia (
  data date not null,
  equipe_id text not null references public.equipes(id),
  texto text not null,
  por uuid references auth.users(id),
  em timestamptz not null default now(),
  primary key (data, equipe_id)
);
alter table public.observacoes_dia enable row level security;
create policy admin_tudo on public.observacoes_dia for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy leitura on public.observacoes_dia for select to authenticated using (public.tem_acesso());
create policy lider_escreve on public.observacoes_dia for all to authenticated
  using (public.meu_perfil() = 'lider' and equipe_id = public.minha_equipe())
  with check (public.meu_perfil() = 'lider' and equipe_id = public.minha_equipe());
