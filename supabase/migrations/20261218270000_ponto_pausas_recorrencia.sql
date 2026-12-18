-- Ponto: até 2 min a mais no almoço ou na pausa não conta como estouro (folga por pausa).
-- Recorrência: quando os estouros do mês passam da tolerância (tolerancia_pausas, padrão 2), sai UMA notificação no mês
-- para a pessoa, para o suporte e para o head da equipe. Confere todo dia às 20:30 (Brasília).

-- folga por pausa (minutos)
update public.configuracoes set valor = valor || jsonb_build_object('tolerancia_pausa_min', 2)
 where chave = 'ponto_horarios' and not (valor ? 'tolerancia_pausa_min');

create table if not exists public.ponto_pausa_avisos (
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  mes date not null,
  qtd int not null,
  avisado_em timestamptz not null default now(),
  primary key (perfil_id, mes)
);
alter table public.ponto_pausa_avisos enable row level security;
revoke all on public.ponto_pausa_avisos from anon, authenticated;

create or replace function public.ponto_pausas_recorrencia() returns int language plpgsql security definer set search_path = public as $$
declare
  cfg jsonb := coalesce((select valor from configuracoes where chave = 'ponto_horarios'), '{}');
  at jsonb := (select valor from configuracoes where chave = 'ponto_ativo');
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  m_ini date := date_trunc('month', hoje)::date;
  alm int := coalesce((cfg->>'almoco_min')::int, 60); pau int := coalesce((cfg->>'pausa_min')::int, 10);
  folga int := coalesce((cfg->>'tolerancia_pausa_min')::int, 2); tol int := coalesce((cfg->>'tolerancia_pausas')::int, 2);
  mes_nome text := (array['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'])[extract(month from hoje)::int];
  r record; quem text; eq text; n int := 0;
begin
  if not coalesce((at->>'ativo')::boolean, false) then return 0; end if;
  for r in
    with d as (
      select b.perfil_id, b.dia,
             max(case when b.tipo = 'almoco_saida' then b.hora end) a_s, max(case when b.tipo = 'almoco_volta' then b.hora end) a_v,
             max(case when b.tipo = 'pausa_saida' then b.hora end) p_s, max(case when b.tipo = 'pausa_volta' then b.hora end) p_v
        from ponto_batidas b
       where b.dia between greatest(m_ini, coalesce((at->>'desde')::date, m_ini)) and hoje
       group by b.perfil_id, b.dia)
    select d.perfil_id,
           sum((case when extract(epoch from d.a_v - d.a_s) / 60 - alm > folga then 1 else 0 end)
             + (case when extract(epoch from d.p_v - d.p_s) / 60 - pau > folga then 1 else 0 end))::int qtd
      from d join perfis p on p.id = d.perfil_id
     where p.ativo and p.perfil in ('agente', 'closer', 'suporte', 'lider', 'admin')
     group by d.perfil_id
  loop
    continue when r.qtd <= tol;
    continue when exists (select 1 from ponto_pausa_avisos where perfil_id = r.perfil_id and mes = m_ini);
    insert into ponto_pausa_avisos (perfil_id, mes, qtd) values (r.perfil_id, m_ini, r.qtd);
    select coalesce(nullif(trim(a.nome), ''), nullif(trim(p.avatar), ''), p.nome) into quem
      from perfis p left join agentes a on a.id = p.agente_id where p.id = r.perfil_id;
    eq := public.ponto_equipe_de(r.perfil_id);
    -- a própria pessoa
    insert into notificacoes (perfil_id, titulo, texto, rota) values (r.perfil_id, 'Pausas estouradas no mês',
      format('Você estourou o almoço ou a pausa %s vezes em %s (tolerância: %s no mês, com %s min de folga por pausa). Confira na sua folha de ponto.', r.qtd, mes_nome, tol, folga), 'ponto');
    -- suporte e o head da equipe
    insert into notificacoes (perfil_id, titulo, texto, rota)
      select g.id, 'Recorrência de pausas estouradas', format('%s estourou o almoço ou a pausa %s vezes em %s.', quem, r.qtd, mes_nome), 'pontogestao'
        from perfis g left join liderancas l on l.id = g.lideranca_id
       where g.ativo and g.id <> r.perfil_id
         and (g.perfil = 'suporte' or (g.perfil = 'lider' and eq is not null and l.equipe_id = eq));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.ponto_pausas_recorrencia() from public, anon, authenticated;

select cron.unschedule('ponto_pausas_recorrencia') where exists (select 1 from cron.job where jobname = 'ponto_pausas_recorrencia');
select cron.schedule('ponto_pausas_recorrencia', '30 23 * * *', $c$ select public.ponto_pausas_recorrencia() $c$);
