-- Treinamento: apresentação embutida no sistema (o HTML fica no banco e abre numa página do navegador, sem download).
alter table public.treino_materiais add column if not exists html text;
