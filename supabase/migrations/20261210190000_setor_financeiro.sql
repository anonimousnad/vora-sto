-- VORA STO · Setores Financeiro e Diretoria (faltavam na lista inicial).
insert into public.setores (nome, ordem, por_equipe) values ('Financeiro', 5, false), ('Diretoria', 6, false)
on conflict (nome) do nothing;
