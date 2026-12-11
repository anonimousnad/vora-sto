-- Título no ranking automático pelo nome: feminino vazio = o sistema decide pelo primeiro nome; true/false só quando alguém escolher à mão.
alter table public.agentes alter column feminino drop not null;
alter table public.agentes alter column feminino drop default;
update public.agentes set feminino = null where feminino = false;
