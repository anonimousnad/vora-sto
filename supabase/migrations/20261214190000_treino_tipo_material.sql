-- Vora Class: tipo "material" (vídeo, PDF, imagem, áudio e outros arquivos de um treinamento).
alter table public.treino_materiais drop constraint if exists treino_materiais_tipo_check;
alter table public.treino_materiais add constraint treino_materiais_tipo_check check (tipo in ('apresentacao', 'atividade', 'ferramenta', 'material'));
