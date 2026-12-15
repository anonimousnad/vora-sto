-- VORA STO · Chamado de CRM (para o agente quando para uma pessoa; para a operação quando para todos).
alter table public.chamados drop constraint if exists chamados_categoria_check;
alter table public.chamados add constraint chamados_categoria_check check (categoria in (
  'Internet e rede', 'Energia', 'Fone (headset)', 'Headset e áudio', 'Máquina virtual (VM)', 'Computador', 'Carregador',
  'Telefonia e discador', 'CRM', 'Sistema VORA STO', 'Acesso e senha', 'Outro'));

create or replace function public.chamado_nivel(p_cat text, p_alcance text) returns text
language sql immutable as $$
  select case
    when p_cat = 'Energia' and p_alcance <> 'ninguem' then 'operacao'
    when p_alcance = 'operacao' then 'operacao'
    when p_alcance = 'ninguem' then 'normal'
    when p_cat in ('Internet e rede', 'Energia', 'Fone (headset)', 'Headset e áudio', 'Máquina virtual (VM)', 'Computador', 'Carregador', 'Telefonia e discador', 'CRM') then 'agente'
    else 'normal' end
$$;
