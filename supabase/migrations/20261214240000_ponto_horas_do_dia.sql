-- Ponto (antes de ativar): horas pagas pelo horário do dia e dia sem produtividade não pago.
-- escala_dias ganha a saída (ex.: sábado das 9h às 14h = 5h pagas); a justificativa "Trabalhado" paga o dia mesmo sem produtividade.
alter table public.escala_dias add column if not exists saida time;
alter table public.ponto_justificativas drop constraint if exists ponto_justificativas_tipo_check;
alter table public.ponto_justificativas add constraint ponto_justificativas_tipo_check
  check (tipo in ('Atestado', 'Férias', 'Folga', 'Feriado', 'Afastamento', 'Falta justificada', 'Falta', 'Trabalhado'));
