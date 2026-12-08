-- VORA STO · Recrutamento: feedbacks do treinamento por candidato.
--   A turma marca qual etapa é o treinamento; cada dia tem o feedback geral da turma e o feedback
--   individual de quem está sendo treinado (com uma avaliação rápida: bom, regular, atenção).

alter table public.turmas add column if not exists etapa_treino int;          -- índice em etapas; null = detectar pelo nome
alter table public.candidato_eventos add column if not exists data date;      -- dia do treinamento a que o feedback se refere
alter table public.candidato_eventos add column if not exists avaliacao text;
alter table public.candidato_eventos drop constraint if exists candidato_eventos_avaliacao_check;
alter table public.candidato_eventos add constraint candidato_eventos_avaliacao_check check (avaliacao is null or avaliacao in ('bom', 'regular', 'atencao'));
create index if not exists cand_ev_data on public.candidato_eventos (data) where data is not null;
