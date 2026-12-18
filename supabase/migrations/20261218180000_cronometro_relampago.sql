-- Cronômetro relâmpago: o STO ou o suporte solta um cronômetro (define o tempo); a contagem aparece para todos e
-- quem colocar uma conta com horário dentro do cronômetro ganha o prêmio (padrão R$ 50), uma vez por pessoa.
-- Cada cronômetro é uma promoção do tipo 'relampago' (parametros: valor, ini, fim, minutos, por).
-- Os ganhadores entram em "A validar" em Promoções (a conta chega pela planilha, que tem data e hora).

alter table public.promocoes drop constraint if exists promocoes_tipo_check;
alter table public.promocoes add constraint promocoes_tipo_check check (tipo in ('alto','rei','imparavel','ultima','primeira','faixas','pote','percentual','goal','duplas','manual','relampago'));

create or replace function public.solta_relampago() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('admin', 'suporte'), false)
$$;
grant execute on function public.solta_relampago() to authenticated;

-- soltar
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
  values ('Cronômetro relâmpago', 'relampago', 'agentes', nullif(p_equipes, '{}'), hoje, hoje, 'dia',
          jsonb_build_object('valor', p_valor, 'minutos', p_minutos, 'ini', now(), 'fim', now() + make_interval(mins => p_minutos), 'por', quem))
  returning id into v;
  return v;
end $$;

-- encerrar antes da hora (o que entrou até agora vale)
create or replace function public.relampago_encerrar(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.solta_relampago() then raise exception 'Só o STO e o suporte encerram o cronômetro.'; end if;
  update promocoes set parametros = parametros || jsonb_build_object('fim', now(), 'encerrado', true)
   where id = p_id and tipo = 'relampago' and (parametros->>'fim')::timestamptz > now();
  perform public.relampago_apurar();
end $$;

-- o cronômetro que está rodando agora (para a contagem na tela de todos); devolve também a hora do servidor
create or replace function public.relampago_ativo() returns table (id uuid, ini timestamptz, fim timestamptz, valor numeric, equipes text, por text, agora timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, (p.parametros->>'ini')::timestamptz, (p.parametros->>'fim')::timestamptz, (p.parametros->>'valor')::numeric,
         (select string_agg(e.nome, ', ' order by e.ordem) from equipes e where e.id = any(p.equipes)), p.parametros->>'por', now()
    from promocoes p
   where p.tipo = 'relampago' and p.ativo and (p.parametros->>'fim')::timestamptz > now() and (p.parametros->>'ini')::timestamptz <= now()
     and public.meu_perfil() is not null and public.meu_perfil() <> 'candidato'
   order by 2 desc limit 1
$$;

-- apuração: contas com data/hora dentro do cronômetro (refeita por 3 dias, para pegar o que a planilha trouxer depois)
create or replace function public.relampago_apurar() returns int language plpgsql security definer set search_path = public as $$
declare p promocoes; r record; ini timestamp; fim timestamp; n int := 0;
begin
  for p in select * from promocoes where tipo = 'relampago' and ativo
             and (parametros->>'ini')::timestamptz > now() - interval '3 days' and (parametros->>'ini')::timestamptz <= now() loop
    ini := ((p.parametros->>'ini')::timestamptz at time zone 'America/Sao_Paulo');
    fim := (least((p.parametros->>'fim')::timestamptz, now()) at time zone 'America/Sao_Paulo');
    for r in select c.agente_id, count(*)::int q, min(c.data + c.hora) primeira
               from resultados_contas c
              where c.agente_id is not null and c.hora is not null and c.data between ini::date and fim::date
                and (c.data + c.hora) >= date_trunc('minute', ini) and (c.data + c.hora) <= fim
                and (p.equipes is null or c.equipe_id = any(p.equipes))
              group by c.agente_id loop
      perform promo_upsert(p.id, r.agente_id, null, ini::date::text, date_trunc('month', ini)::date, (p.parametros->>'valor')::numeric, r.q,
        jsonb_build_object(ini::date::text, r.q), 'validacao', null,
        'Cronômetro de ' || to_char(ini, 'HH24:MI') || ' a ' || to_char(((p.parametros->>'fim')::timestamptz at time zone 'America/Sao_Paulo'), 'HH24:MI')
        || ' · ' || r.q || case when r.q = 1 then ' conta' else ' contas' end || ' · 1ª às ' || to_char(r.primeira, 'HH24:MI'));
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;

revoke all on function public.relampago_soltar(int, numeric, text[]), public.relampago_encerrar(uuid), public.relampago_ativo(), public.relampago_apurar() from public, anon;
grant execute on function public.relampago_soltar(int, numeric, text[]), public.relampago_encerrar(uuid), public.relampago_ativo(), public.relampago_apurar() to authenticated;

-- apura a cada 5 minutos (só trabalha quando houve cronômetro nos últimos 3 dias)
select cron.unschedule('relampago_apurar') where exists (select 1 from cron.job where jobname = 'relampago_apurar');
select cron.schedule('relampago_apurar', '*/5 * * * *', $c$ select public.relampago_apurar() $c$);
