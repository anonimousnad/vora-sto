-- Ranking da semana: avisa o suporte quando muda o pódio (alguém assume o 1º lugar, sobe para 2º ou 3º).
-- Mesma régua da tela de Resultados: semana de segunda a domingo dentro do mês atual, por número de contas
-- (desempate no faturamento). Confere a cada 5 minutos, depois que a planilha já terminou de atualizar.

create table if not exists public.ranking_semana (
  semana date primary key,          -- segunda-feira da semana
  pos uuid[] not null default '{}', -- agentes do 1º ao 3º lugar
  atualizado_em timestamptz not null default now()
);
alter table public.ranking_semana enable row level security;
revoke all on public.ranking_semana from anon, authenticated;

create or replace function public.ranking_semana_conferir() returns int language plpgsql security definer set search_path = public as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  seg date := hoje - ((extract(isodow from hoje)::int + 6) % 7);
  ini date := greatest(seg, date_trunc('month', hoje)::date);
  fim date := least(seg + 6, (date_trunc('month', hoje) + interval '1 month - 1 day')::date);
  novo uuid[]; antes uuid[]; cont jsonb; i int; quem uuid; txt text; tit text; n int := 0;
  nomes text[] := array['1º', '2º', '3º'];
begin
  select coalesce(array_agg(agente_id order by q desc, v desc, agente_id), '{}'), coalesce(jsonb_object_agg(agente_id, q), '{}')
    into novo, cont
    from (select agente_id, count(*) q, sum(coalesce(faturamento, 0)) v from resultados_contas
           where agente_id is not null and data between ini and fim group by agente_id order by 2 desc, 3 desc, 1 limit 3) x;
  select pos into antes from ranking_semana where semana = seg;
  if antes is not null and antes = novo then return 0; end if;
  insert into ranking_semana (semana, pos, atualizado_em) values (seg, novo, now())
    on conflict (semana) do update set pos = excluded.pos, atualizado_em = now();
  for i in 1 .. coalesce(array_length(novo, 1), 0) loop
    quem := novo[i];
    -- avisa quem entrou no pódio ou subiu de posição (descer não gera aviso: já aparece no aviso de quem subiu)
    continue when antes is not null and array_position(antes, quem) is not null and array_position(antes, quem) <= i;
    continue when antes is null and i > 1;   -- semana começando: só o 1º lugar
    select nome into txt from agentes where id = quem;
    tit := case when i = 1 then 'Novo 1º lugar no ranking da semana' else 'Mudança no pódio da semana' end;
    txt := coalesce(txt, 'Um agente') || case when i = 1 then ' assumiu o 1º lugar' else ' subiu para o ' || nomes[i] || ' lugar' end
        || ' com ' || (cont->>quem::text) || case when (cont->>quem::text) = '1' then ' conta' else ' contas' end || ' na semana'
        || case when i = 1 and antes is not null and antes[1] is not null and antes[1] <> quem
                then ' (passou ' || coalesce((select nome from agentes where id = antes[1]), 'o líder anterior') || ')' else '' end || '.';
    insert into notificacoes (perfil_id, titulo, texto, rota)
      select p.id, tit, txt, 'resultados' from perfis p where p.ativo and p.perfil = 'suporte';
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.ranking_semana_conferir() from public, anon, authenticated;

select cron.unschedule('ranking_semana') where exists (select 1 from cron.job where jobname = 'ranking_semana');
select cron.schedule('ranking_semana', '*/5 * * * *', $c$ select public.ranking_semana_conferir() $c$);

-- grava o pódio atual sem avisar (o primeiro aviso é a próxima mudança)
insert into public.ranking_semana (semana, pos)
select hoje - ((extract(isodow from hoje)::int + 6) % 7), coalesce((
  select array_agg(agente_id order by q desc, v desc, agente_id) from (
    select agente_id, count(*) q, sum(coalesce(faturamento, 0)) v from resultados_contas
     where agente_id is not null
       and data between greatest(hoje - ((extract(isodow from hoje)::int + 6) % 7), date_trunc('month', hoje)::date)
                    and least(hoje - ((extract(isodow from hoje)::int + 6) % 7) + 6, (date_trunc('month', hoje) + interval '1 month - 1 day')::date)
     group by agente_id order by 2 desc, 3 desc, 1 limit 3) x), '{}')
from (select (now() at time zone 'America/Sao_Paulo')::date hoje) d
on conflict (semana) do nothing;
