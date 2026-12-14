-- Treinamento inicial: Dia 1 e Dia 2 usam o mesmo material (uma seção só) e atividades feitas no próprio sistema,
-- com as respostas guardadas para o suporte, heads, STO e diretoria acompanharem.
update public.treino_cursos set secoes = '["Treinamento inicial"]'::jsonb where inicial;
update public.treino_materiais set secao = 0 where curso_id in (select id from public.treino_cursos where inicial);

-- atividade "Lidando com o dinheiro" (banco digital simulado)
insert into public.treino_materiais (curso_id, secao, tipo, chave, titulo, texto, ordem)
select c.id, 0, 'atividade', 'dinheiro', 'Lidando com o dinheiro',
       'Você recebeu um saldo na sua conta. Escolha no que gastar ou investir e explique o porquê.', 10
  from public.treino_cursos c where c.inicial
on conflict (curso_id, chave) do nothing;

create table if not exists public.treino_respostas (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.treino_materiais(id) on delete cascade,
  perfil_id uuid not null default auth.uid() references public.perfis(id) on delete cascade,
  candidato_id uuid references public.candidatos(id) on delete set null,
  nome text,
  dados jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now(),
  unique (material_id, perfil_id)
);
create or replace function public.treino_resposta_dono() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.perfil_id := auth.uid();
  select p.candidato_id, coalesce(c.nome, p.nome) into new.candidato_id, new.nome
    from perfis p left join candidatos c on c.id = p.candidato_id where p.id = auth.uid();
  new.criado_em := now();
  return new;
end $$;
drop trigger if exists treino_resposta_dono on public.treino_respostas;
create trigger treino_resposta_dono before insert on public.treino_respostas for each row execute function public.treino_resposta_dono();

alter table public.treino_respostas enable row level security;
drop policy if exists tr_ver on public.treino_respostas;
create policy tr_ver on public.treino_respostas for select to authenticated using (perfil_id = auth.uid() or public.ve_treino());
drop policy if exists tr_criar on public.treino_respostas;
create policy tr_criar on public.treino_respostas for insert to authenticated with check (true);
drop policy if exists tr_apagar on public.treino_respostas;
create policy tr_apagar on public.treino_respostas for delete to authenticated using (public.rs_gerencia());
grant select, insert, delete on public.treino_respostas to authenticated;
