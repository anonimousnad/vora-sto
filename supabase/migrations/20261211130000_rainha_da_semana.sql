-- Título no ranking: agente marcada como mulher aparece como "Rainha da semana".
alter table public.agentes add column if not exists feminino boolean not null default false;
