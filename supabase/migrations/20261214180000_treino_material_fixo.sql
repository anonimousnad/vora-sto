-- Treinamento inicial: material fixo (apresentação, simulador, cronômetro) identificado por chave, e o tipo "ferramenta".
alter table public.treino_materiais add column if not exists chave text;
alter table public.treino_materiais drop constraint if exists treino_materiais_tipo_check;
alter table public.treino_materiais add constraint treino_materiais_tipo_check check (tipo in ('apresentacao', 'atividade', 'ferramenta'));
create unique index if not exists treino_materiais_chave on public.treino_materiais (curso_id, chave);
