-- O nome da promoção é só "Cronômetro".
create or replace function public.relampago_soltar(p_minutos int, p_valor numeric default 50, p_equipes text[] default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; hoje date := (now() at time zone 'America/Sao_Paulo')::date; quem text;
begin
  if not public.solta_relampago() then raise exception 'Só o STO e o suporte soltam o cronômetro.'; end if;
  if p_minutos is null or p_minutos < 1 or p_minutos > 480 then raise exception 'Escolha um tempo entre 1 minuto e 8 horas.'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'Informe o prêmio.'; end if;
  if exists (select 1 from promocoes where tipo = 'relampago' and ativo and (parametros->>'fim')::timestamptz > now()) then
    raise exception 'Já tem um cronômetro rodando. Encerre o atual antes de soltar outro.'; end if;
  select coalesce(nullif(trim(avatar), ''), nome) into quem from perfis where id = auth.uid();
  insert into promocoes (nome, tipo, alvo, equipes, inicio, fim, apuracao, parametros)
  values ('Cronômetro', 'relampago', 'agentes', nullif(p_equipes, '{}'), hoje, hoje, 'dia',
          jsonb_build_object('valor', p_valor, 'minutos', p_minutos, 'ini', now(), 'fim', now() + make_interval(mins => p_minutos), 'por', quem))
  returning id into v;
  return v;
end $$;
update public.promocoes set nome = 'Cronômetro' where tipo = 'relampago';
