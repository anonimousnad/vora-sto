-- Ocorrências: mais de uma ligação ou evidência por ocorrência (audio_path continua valendo para as antigas).
alter table public.ocorrencias add column if not exists audios text[] not null default '{}';
