-- VORA STO · Pote de ouro: distribuição do cofre por quem mais colocou contas.
--   30% → quem mais colocou contas no time vencedor · 10% → quem mais colocou contas no escritório (sem contar o dos 30%)
--   60% → happy hour do time vencedor. Desempate entre agentes: faturamento da semana.
--   A pontuação dos TIMES e o cofre não mudam (dias de meta + altos).

create or replace function public.pote_calc(p_seg date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  w date := date_trunc('week', p_seg)::date; pr promocoes; par jsonb; res jsonb; venc record; top1 record; top2 record; cofre numeric;
begin
  select * into pr from promocoes where tipo = 'pote' order by ativo desc, criado_em limit 1;
  if not found then return null; end if;
  par := pr.parametros;
  drop table if exists _pc;
  create temp table _pc (agente_id uuid, equipe_id text, data date, faturamento numeric, alto int, k int) on commit drop;
  create temp table if not exists _pd (equipe_id text, data date, contas int, meta_dia int, bateu boolean) on commit drop;
  delete from _pc where true; delete from _pd where true;
  -- contas da semana; alto vale 1, a menos que a validação tenha recusado ou reduzido
  -- k = posição da conta alto no dia do agente, na mesma ordem do registro "data#k" da validação (hora, depois a linha)
  insert into _pc
  select rc.agente_id, rc.equipe_id, rc.data, coalesce(rc.faturamento, 0),
         case when norm_nome(rc.potencial) in ('alto','altissimo') then 1 else 0 end,
         case when norm_nome(rc.potencial) in ('alto','altissimo') then
           row_number() over (partition by rc.agente_id, rc.data, norm_nome(rc.potencial) in ('alto','altissimo') order by rc.hora nulls last, rc.linha)::int end
    from resultados_contas rc
   where rc.agente_id is not null and rc.data between w and w + 6 and (pr.equipes is null or rc.equipe_id = any(pr.equipes));
  -- alto recusado ou cancelado na validação sai do pote (validação conta a conta: referência "data#k")
  update _pc c set alto = 0 where c.alto = 1 and exists (
    select 1 from promo_registros g join promocoes a on a.id = g.promocao_id and a.tipo = 'alto'
     where g.agente_id = c.agente_id and g.referencia in (c.data::text || '#' || c.k, c.data::text) and g.status in ('recusada','cancelada'));
  -- meta do dia por equipe
  insert into _pd
  select e.id, d::date, (select count(*) from _pc where equipe_id = e.id and data = d::date),
         ceil(m.meta / greatest(coalesce((select du.dias from dias_uteis_mes du where du.mes = date_trunc('month', d)::date), (par->>'dias_uteis')::numeric, 23), 1))::int, false
    from equipes e cross join generate_series(w, w + 6, '1 day') d
    join lateral (select (r.valor #>> '{}')::numeric meta from resultados_resumo r
                   where r.mes = date_trunc('month', d)::date and r.chave like 'meta_equipe:%'
                     and split_part(norm_nome(substr(r.chave, 13)), ' ', 1) = split_part(norm_nome(e.nome), ' ', 1)
                     and jsonb_typeof(r.valor) in ('number','string') limit 1) m on m.meta > 0
   where e.ativo and (pr.equipes is null or e.id = any(pr.equipes))
     and extract(isodow from d) < 7;   -- meta do dia vale de segunda a sábado
  update _pd set bateu = contas >= meta_dia and contas > 0 where true;

  with eq as (
    select e.id, e.nome, e.ordem,
      coalesce((select count(*) from _pd where equipe_id = e.id and bateu), 0) dias_meta,
      coalesce((select sum(alto) from _pc where equipe_id = e.id), 0) altos,
      coalesce((select sum(faturamento) from _pc where equipe_id = e.id), 0) fat,
      (select max(meta_dia) from _pd where equipe_id = e.id) meta_dia
    from equipes e where e.ativo and (pr.equipes is null or e.id = any(pr.equipes))),
  eqp as (select *, dias_meta * (par->>'ponto_meta')::numeric + altos * (par->>'ponto_alto')::numeric pontos from eq),
  ag as (
    select c.agente_id id, a.nome, c.equipe_id,
      count(*)::numeric pontos,   -- contas colocadas na semana
      sum(c.faturamento) fat, sum(c.alto) altos
    from _pc c join agentes a on a.id = c.agente_id group by c.agente_id, a.nome, c.equipe_id)
  select jsonb_build_object(
    'semana', w, 'fim', w + 6, 'parametros', par, 'nome', pr.nome,
    'cofre', (select coalesce(sum(dias_meta), 0) * (par->>'cofre_meta')::numeric + coalesce(sum(altos), 0) * (par->>'cofre_alto')::numeric from eq),
    'equipes', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'pontos', pontos, 'dias_meta', dias_meta, 'altos', altos, 'meta_dia', meta_dia, 'fat', fat,
                  'dias', (select coalesce(jsonb_agg(jsonb_build_object('data', d.data, 'contas', d.contas, 'bateu', d.bateu,
                                 'altos', (select coalesce(sum(alto), 0) from _pc where equipe_id = eqp.id and data = d.data)) order by d.data), '[]') from _pd d where d.equipe_id = eqp.id)
                ) order by pontos desc, fat desc, ordem), '[]') from eqp),
    'agentes', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'equipe_id', equipe_id, 'pontos', pontos, 'altos', altos) order by pontos desc, fat desc), '[]')
                  from (select * from ag where pontos > 0 order by pontos desc, fat desc limit 10) t)
  ) into res;

  cofre := (res->>'cofre')::numeric;
  select * into venc from jsonb_to_recordset(res->'equipes') as x(id text, nome text, pontos numeric, fat numeric)
   where pontos >= coalesce((par->>'minimo')::numeric, 50) order by pontos desc, fat desc limit 1;
  if venc.id is not null then
    select c.agente_id id, a.nome, count(*)::numeric pontos,   -- contas colocadas na semana
        sum(c.faturamento) fat
      into top1 from _pc c join agentes a on a.id = c.agente_id where c.equipe_id = venc.id
     group by c.agente_id, a.nome order by 3 desc, 4 desc limit 1;
    select c.agente_id id, a.nome, count(*)::numeric pontos,   -- contas colocadas na semana
        sum(c.faturamento) fat
      into top2 from _pc c join agentes a on a.id = c.agente_id where c.agente_id is distinct from top1.id
     group by c.agente_id, a.nome, c.equipe_id order by 3 desc, 4 desc limit 1;
    res := res || jsonb_build_object(
      'vencedor', jsonb_build_object('id', venc.id, 'nome', venc.nome, 'pontos', venc.pontos),
      'agente_time', case when top1.id is not null and top1.pontos > 0 then jsonb_build_object('id', top1.id, 'nome', top1.nome, 'pontos', top1.pontos, 'valor', round(cofre * (par->>'pct_agente')::numeric / 100, 2)) end,
      'agente_escritorio', case when top2.id is not null and top2.pontos > 0 then jsonb_build_object('id', top2.id, 'nome', top2.nome, 'pontos', top2.pontos, 'valor', round(cofre * (par->>'pct_escritorio')::numeric / 100, 2)) end,
      'happy_hour', round(cofre * (par->>'pct_time')::numeric / 100, 2));
  end if;
  return res;
end $$;
revoke all on function public.pote_calc(date) from public, anon, authenticated;

-- texto do pote: contas, não pontos
create or replace function public.gerar_promocoes(p_mes date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m_ini date := date_trunc('month', p_mes)::date; m_fim date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  p promocoes; r record; w date; n_gerados int := 0;
begin
  if auth.uid() is not null and not (public.ve_promos() or public.meu_perfil() in ('lider','agente','closer')) then raise exception 'Sem permissão.'; end if;

  -- base: contas válidas do período (agente e data conhecidos)
  drop table if exists _c;
  create temp table _c (agente_id uuid, equipe_id text, data date, hora time, faturamento numeric, potencial text, linha int, auxiliar_id uuid) on commit drop;
  insert into _c select agente_id, equipe_id, data, hora, coalesce(faturamento, 0), norm_nome(potencial), linha, auxiliar_id
    from resultados_contas where agente_id is not null and data between m_ini - 7 and m_fim + 7;

  for p in select * from promocoes pr where pr.ativo and (pr.inicio is null or pr.inicio <= m_fim) and (pr.fim is null or pr.fim >= m_ini) loop
    -- DUPLAS (ou grupos): cada dupla cadastrada soma as contas do período da campanha.
    --   Bate a meta (e o mínimo individual) → o prêmio é dividido entre os membros. A dupla com mais contas
    --   (empate pelo faturamento), a partir do mínimo do bônus, leva o bônus dividido — apurado depois que a campanha termina.
    --   Entra no mês em que a campanha termina.
    if p.tipo = 'duplas' then
      continue when p.inicio is null or p.fim is null or p.fim < m_ini or p.fim > m_fim;
      declare
        g jsonb; gi int := 0; membros uuid[]; nm int; tot int; fat numeric; ok boolean; mi int; ag uuid; cnt int;
        meta int := coalesce((p.parametros->>'meta')::int, 0); minimo int := coalesce((p.parametros->>'minimo')::int, 0);
        modo text := coalesce(p.parametros->>'minimo_modo', 'todos');
        valor numeric := coalesce((p.parametros->>'valor')::numeric, 0);
        b_min int := (p.parametros->>'bonus_minimo')::int; b_val numeric := coalesce((p.parametros->>'bonus_valor')::numeric, 0);
        ref text := p.inicio::text || '..' || p.fim::text;
        st text := case when p.fim >= hoje then 'andamento' else 'carencia' end;
        b_tot int := -1; b_fat numeric := -1; b_membros uuid[]; b_nome text;
      begin
        for g in select x from jsonb_array_elements(coalesce(p.parametros->'grupos', '[]'::jsonb)) x loop
          gi := gi + 1;
          membros := array(select distinct (v)::uuid from jsonb_array_elements_text(coalesce(g->'agentes', '[]'::jsonb)) v);
          nm := coalesce(array_length(membros, 1), 0); continue when nm = 0;
          select count(*), coalesce(sum(faturamento), 0) into tot, fat from resultados_contas
           where agente_id = any(membros) and data between p.inicio and p.fim;
          select min(k), max(k) into mi, cnt from (select m, (select count(*) from resultados_contas c where c.agente_id = m and c.data between p.inicio and p.fim)::int k from unnest(membros) m) z;
          ok := case when modo = 'algum' then cnt >= minimo else mi >= minimo end;
          if ok and tot >= meta and valor > 0 then
            foreach ag in array membros loop
              select count(*) into cnt from resultados_contas where agente_id = ag and data between p.inicio and p.fim;
              perform promo_upsert(p.id, ag, null, ref, m_ini, round(valor / nm, 2), cnt,
                coalesce((select jsonb_object_agg(d::text, k) from (select data d, count(*) k from resultados_contas where agente_id = ag and data between p.inicio and p.fim group by 1) x), '{}'::jsonb),
                st, mais_dias_uteis(p.fim, 3),
                coalesce(g->>'nome', 'Dupla ' || gi) || ': ' || tot || ' contas na dupla (' || cnt || ' suas)');
              n_gerados := n_gerados + 1;
            end loop;
          end if;
          if ok and b_min is not null and tot >= b_min and (tot > b_tot or (tot = b_tot and fat > b_fat)) then
            b_tot := tot; b_fat := fat; b_membros := membros; b_nome := coalesce(g->>'nome', 'Dupla ' || gi);
          end if;
        end loop;
        if b_membros is not null and b_val > 0 and p.fim < hoje then
          nm := array_length(b_membros, 1);
          foreach ag in array b_membros loop
            select count(*) into cnt from resultados_contas where agente_id = ag and data between p.inicio and p.fim;
            perform promo_upsert(p.id, ag, null, ref || '#bonus', m_ini, round(b_val / nm, 2), cnt,
              coalesce((select jsonb_object_agg(d::text, k) from (select data d, count(*) k from resultados_contas where agente_id = ag and data between p.inicio and p.fim group by 1) x), '{}'::jsonb),
              'carencia', mais_dias_uteis(p.fim, 3), 'Bônus da dupla que mais pontuou: ' || b_nome || ' com ' || b_tot || ' contas');
          end loop;
          -- se antes o bônus era de outra dupla, o registro antigo vai para revisão
          update promo_registros set status_antes = status, status = 'revisao', motivo = 'O resultado do bônus mudou', atualizado_em = now()
           where promocao_id = p.id and referencia = ref || '#bonus' and agente_id <> all(b_membros) and status not in ('recusada','cancelada','revisao');
        end if;
      end;
      continue;
    end if;
    -- MANUAL: o sistema não calcula; os ganhadores são lançados à mão em Promoções
    continue when p.tipo = 'manual';

    -- ALTO / ALTÍSSIMO: um registro por conta (referência "data#n"), validado um a um.
    --   n segue a ordem do dia (hora, depois a linha da planilha); o detalhe diz qual conta é (valor e hora)
    if p.tipo = 'alto' then
      for r in select c.agente_id, c.data, c.faturamento f, c.hora h,
                      row_number() over (partition by c.agente_id, c.data order by c.hora nulls last, c.linha) k,
                      count(*) over (partition by c.agente_id, c.data) n
                 from _c c
                where c.data between greatest(m_ini, coalesce(p.inicio, m_ini)) and least(m_fim, coalesce(p.fim, m_fim)) and c.potencial in ('alto','altissimo')
                  and (p.equipes is null or c.equipe_id = any(p.equipes)) loop
        perform promo_upsert(p.id, r.agente_id, null, r.data::text || '#' || r.k, m_ini, (p.parametros->>'valor')::numeric, 1,
                             jsonb_build_object(r.data::text, r.k), 'validacao', null,
                             'conta de perfil alto/altíssimo' || case when r.n > 1 then ' (' || r.k || 'ª de ' || r.n || ' no dia)' else '' end
                             || coalesce(' · R$ ' || replace(to_char(r.f, 'FM9999999990.00'), '.', ','), '') || coalesce(' às ' || to_char(r.h, 'HH24:MI'), ''));
        n_gerados := n_gerados + 1;
      end loop;

    -- REI DA SEMANA: semana de segunda a domingo; entra no mês do domingo; só depois que a semana termina
    elsif p.tipo = 'rei' then
      for w in select generate_series(date_trunc('week', m_ini)::date, m_fim, '7 days')::date loop
        continue when w + 6 < m_ini or w + 6 > m_fim or w + 6 >= hoje;
        select agente_id, count(*) n, sum(faturamento) f into r from _c
          where data between w and w + 6 and (p.equipes is null or equipe_id = any(p.equipes))
          group by agente_id having count(*) >= (p.parametros->>'minimo')::int order by 2 desc, 3 desc limit 1;
        if found then
          perform promo_upsert(p.id, r.agente_id, null, w::text, m_ini, (p.parametros->>'valor')::numeric, r.n::int,
            (select jsonb_object_agg(d::text, k) from (select data d, count(*) k from _c where agente_id = r.agente_id and data between w and w + 6 group by 1) x),
            'carencia', mais_dias_uteis(w + 6, 3), r.n || ' contas na semana de ' || to_char(w, 'DD/MM') || ' a ' || to_char(w + 6, 'DD/MM'));
          n_gerados := n_gerados + 1;
          -- se antes havia outro rei nesta semana, ele vai para revisão
          update promo_registros set status_antes = status, status = 'revisao', motivo = 'O resultado da semana mudou', atualizado_em = now()
           where promocao_id = p.id and referencia = w::text and benef <> 'ag:' || r.agente_id and status not in ('recusada','cancelada','revisao');
        end if;
      end loop;

    -- AGENTE IMPARÁVEL: maior sequência de dias seguidos com conta dentro da semana (seg a dom); 2 dias e 3 ou mais
    elsif p.tipo = 'imparavel' then
      for r in
        with dias as (select distinct agente_id, data, date_trunc('week', data)::date sem from _c
                      where data between date_trunc('week', m_ini)::date and m_fim and data < hoje and (p.equipes is null or equipe_id = any(p.equipes))),
        grp as (select *, data - (row_number() over (partition by agente_id, sem order by data))::int g from dias),
        seq as (select agente_id, sem, min(data) a, max(data) b, count(*) n from grp group by agente_id, sem, g),
        melhor as (select distinct on (agente_id, sem) * from seq order by agente_id, sem, n desc, b)
        select * from melhor where n >= 2 and b between m_ini and m_fim
      loop
        perform promo_upsert(p.id, r.agente_id, null, r.sem::text, m_ini,
          case when r.n >= 3 then (p.parametros->>'tres')::numeric else (p.parametros->>'dois')::numeric end, r.n::int,
          (select jsonb_object_agg(d::text, k) from (select data d, count(*) k from _c where agente_id = r.agente_id and data between r.a and r.b group by 1) x),
          'carencia', mais_dias_uteis(r.b, 3), r.n || ' dias seguidos (' || to_char(r.a, 'DD/MM') || ' a ' || to_char(r.b, 'DD/MM') || ')');
        n_gerados := n_gerados + 1;
      end loop;

    -- ÚLTIMA DO DIA: a última conta do dia depois do horário; um agente só; empate vai para validação
    elsif p.tipo = 'ultima' then
      for r in
        select data, max(hora) h from _c where data between greatest(m_ini, coalesce(p.inicio, m_ini)) and least(m_fim, coalesce(p.fim, m_fim)) and data < hoje
          and hora >= (p.parametros->>'apos')::time and (p.equipes is null or equipe_id = any(p.equipes)) group by data
      loop
        declare quem uuid[]; begin
          select array_agg(distinct agente_id) into quem from _c where data = r.data and hora = r.h;
          perform promo_upsert(p.id, quem[1], null, r.data::text, m_ini, (p.parametros->>'valor')::numeric, 1, jsonb_build_object(r.data::text, 1),
            case when array_length(quem, 1) > 1 then 'validacao' else 'carencia' end, mais_dias_uteis(r.data, 3),
            'Última conta do dia às ' || to_char(r.h, 'HH24:MI') || case when array_length(quem, 1) > 1 then ' (empate de horário: confira)' else '' end);
          n_gerados := n_gerados + 1;
        end;
      end loop;

    -- PRIMEIRA DO DIA: a primeira conta do escritório na janela do dia, que começa no início do expediente (padrão do ponto,
    --   sábado pela escala) e dura: segunda 2h30, terça a sexta 2h, sábado 1h30 (minutos ajustáveis na regra). Domingo não tem.
    elsif p.tipo = 'primeira' then
      for w in select g::date from generate_series(greatest(m_ini, coalesce(p.inicio, m_ini)), least(m_fim, coalesce(p.fim, m_fim), hoje), interval '1 day') g loop
        declare
          dw int := extract(isodow from w); ini time := public.entrada_do_dia(w);
          dur int := coalesce((p.parametros->'minutos'->>(dw::text))::int, case dw when 1 then 150 when 6 then 90 when 7 then 0 else 120 end);
          h time; quem uuid[];
        begin
          continue when dur <= 0;
          continue when w = hoje and (now() at time zone 'America/Sao_Paulo')::time < ini + make_interval(mins => dur);   -- hoje: só depois que a janela fecha
          select min(hora) into h from _c where data = w and hora >= ini and hora <= ini + make_interval(mins => dur) and (p.equipes is null or equipe_id = any(p.equipes));
          continue when h is null;
          select array_agg(distinct agente_id) into quem from _c where data = w and hora = h and (p.equipes is null or equipe_id = any(p.equipes));
          perform promo_upsert(p.id, quem[1], null, w::text, m_ini, (p.parametros->>'valor')::numeric, 1, jsonb_build_object(w::text, 1),
            case when array_length(quem, 1) > 1 then 'validacao' else 'carencia' end, mais_dias_uteis(w, 3),
            'Primeira conta do dia às ' || to_char(h, 'HH24:MI') || ' (janela ' || to_char(ini, 'HH24:MI') || '–' || to_char(ini + make_interval(mins => dur), 'HH24:MI') || ')'
            || case when array_length(quem, 1) > 1 then ' (empate de horário: confira)' else '' end);
          n_gerados := n_gerados + 1;
        end;
      end loop;

    -- POTE DE OURO (equipes): semana de segunda a domingo; paga 30% ao agente que mais pontuou no time vencedor
    -- e 10% a quem mais pontuou no escritório (outra pessoa); os 60% do happy hour aparecem na tela do pote
    elsif p.tipo = 'pote' then
      for w in select generate_series(date_trunc('week', m_ini)::date, m_fim, '7 days')::date loop
        continue when w + 6 < m_ini or w + 6 > m_fim or w + 6 >= hoje;
        declare j jsonb := public.pote_calc(w); ganhadores text[] := '{}'; x jsonb; rot text; begin
          for x, rot in select j->'agente_time', 'maior pontuação do time vencedor (' || (j->'vencedor'->>'nome') || ')' union all select j->'agente_escritorio', 'maior pontuação do escritório' loop
            continue when x is null or jsonb_typeof(x) <> 'object';
            perform promo_upsert(p.id, (x->>'id')::uuid, null, w::text, m_ini, (x->>'valor')::numeric, (x->>'pontos')::int,
              (select coalesce(jsonb_object_agg(d::text, k), '{}'::jsonb) from (select data d, count(*) k from _c where agente_id = (x->>'id')::uuid and data between w and w + 6 group by 1) z),
              'carencia', mais_dias_uteis(w + 6, 3), (x->>'pontos') || ' contas, ' || replace(rot, 'pontuação', 'quantidade de contas') || ' na semana de ' || to_char(w, 'DD/MM'));
            ganhadores := ganhadores || ('ag:' || (x->>'id'));
            n_gerados := n_gerados + 1;
          end loop;
          update promo_registros set status_antes = status, status = 'revisao', motivo = 'O resultado do pote mudou', atualizado_em = now()
           where promocao_id = p.id and referencia = w::text and not (benef = any(ganhadores)) and status not in ('recusada','cancelada','revisao');
        end;
      end loop;

    -- CAMPANHAS (faixas, percentual, goal): para agentes, heads (contas da equipe) ou closers (contas em que o closer entrou como auxílio).
    --   Apuração: no período inteiro, por semana (seg a dom, dentro do período) ou por dia. Cada janela vira um registro
    --   "início..fim"; entra no mês em que a janela termina, depois de 3 dias úteis.
    elsif p.tipo in ('faixas', 'percentual', 'goal') and p.inicio is not null and p.fim is not null and p.inicio <= m_fim and p.fim >= m_ini
          and (coalesce(p.apuracao, 'periodo') <> 'periodo' or p.fim between m_ini and m_fim) then
      for r in
        with base as (
          select c.data, c.faturamento f,
                 case when p.alvo = 'heads' then null when p.alvo = 'closers' then c.auxiliar_id else c.agente_id end ag,
                 case when p.alvo = 'heads' then l.id end lid
            from _c c left join liderancas l on l.equipe_id = c.equipe_id and l.ativo
           where c.data between p.inicio and p.fim and (p.equipes is null or c.equipe_id = any(p.equipes))
             and (p.alvo <> 'heads' or l.id is not null) and (p.alvo <> 'closers' or c.auxiliar_id is not null)
             and (p.pessoas is null or (case when p.alvo = 'heads' then l.id when p.alvo = 'closers' then c.auxiliar_id else c.agente_id end) = any(p.pessoas))
             and (p.contas_de is null or c.agente_id = any(p.contas_de))),
        jan as (
          select b.*,
                 case coalesce(p.apuracao, 'periodo') when 'dia' then b.data when 'semana' then greatest(date_trunc('week', b.data)::date, p.inicio) else p.inicio end wi,
                 case coalesce(p.apuracao, 'periodo') when 'dia' then b.data when 'semana' then least(date_trunc('week', b.data)::date + 6, p.fim) else p.fim end wf
            from base b)
        select j.ag, j.lid, j.wi, j.wf, count(*) n, coalesce(sum(j.f), 0) f,
               (select jsonb_object_agg(d::text, k) from (select j2.data d, count(*) k from jan j2
                  where j2.ag is not distinct from j.ag and j2.lid is not distinct from j.lid and j2.wi = j.wi group by 1) x) contas
          from jan j where j.wf between m_ini and m_fim
         group by j.ag, j.lid, j.wi, j.wf
      loop
        declare v numeric; txt text; begin
          if p.tipo = 'faixas' then
            select max((f->>'valor')::numeric) into v from jsonb_array_elements(p.parametros->'faixas') f where r.n >= (f->>'min')::int;
            txt := r.n || ' contas';
          elsif p.tipo = 'percentual' then
            v := round(r.f * coalesce((p.parametros->>'pct')::numeric, 0) / 100, 2);
            txt := (p.parametros->>'pct') || '% de R$ ' || replace(to_char(r.f, 'FM9999999990.00'), '.', ',');
          else
            v := floor(r.n / greatest(coalesce((p.parametros->>'a_cada')::int, 1), 1)) * coalesce((p.parametros->>'valor')::numeric, 0);
            txt := r.n || ' contas (' || floor(r.n / greatest(coalesce((p.parametros->>'a_cada')::int, 1), 1)) || ' × a cada ' || (p.parametros->>'a_cada') || ')';
          end if;
          continue when v is null or v <= 0;
          perform promo_upsert(p.id, r.ag, r.lid, r.wi::text || '..' || r.wf::text, m_ini, v, r.n::int, r.contas,
            case when r.wf >= hoje then 'andamento' else 'carencia' end, mais_dias_uteis(r.wf, 3),
            txt || case when r.wi = r.wf then ' em ' || to_char(r.wi, 'DD/MM') else ' de ' || to_char(r.wi, 'DD/MM') || ' a ' || to_char(r.wf, 'DD/MM') end
              || case when p.alvo = 'closers' then ' (como auxílio)' else '' end);
          n_gerados := n_gerados + 1;
        end;
      end loop;
    end if;
  end loop;

  -- perfil alto ainda não validado cuja conta deixou de ser alto (ou saiu) na planilha: sai da fila sozinho
  update promo_registros g set status = 'cancelada', motivo = 'Deixou de ser perfil alto na planilha', atualizado_em = now()
   where g.mes_pagamento = m_ini and g.status = 'validacao'
     and (select tipo from promocoes where id = g.promocao_id) = 'alto'
     and exists (select 1 from jsonb_each_text(g.contas) e
                 where (select count(*) from resultados_contas rc where rc.data = e.key::date and rc.agente_id = g.agente_id
                           and norm_nome(rc.potencial) in ('alto','altissimo')) < e.value::int);
  -- voltou a ser alto: o registro cancelado sozinho volta para a fila
  update promo_registros g set status = 'validacao', motivo = null, atualizado_em = now()
   where g.mes_pagamento = m_ini and g.status = 'cancelada' and g.motivo = 'Deixou de ser perfil alto na planilha'
     and not exists (select 1 from jsonb_each_text(g.contas) e
                 where (select count(*) from resultados_contas rc where rc.data = e.key::date and rc.agente_id = g.agente_id
                           and norm_nome(rc.potencial) in ('alto','altissimo')) < e.value::int);

  -- contas que saíram da planilha: se hoje há menos contas do que as que sustentaram a promoção, vai para revisão
  update promo_registros g set status_antes = g.status, status = 'revisao', motivo = 'Conta saiu da planilha', atualizado_em = now()
   where g.mes_pagamento = m_ini and g.status in ('andamento','carencia','validacao','validada')
     and exists (select 1 from jsonb_each_text(g.contas) e
                 where (select count(*) from resultados_contas rc
                         where rc.data = e.key::date
                           and (case when g.agente_id is not null and (select alvo from promocoes where id = g.promocao_id) = 'closers' then rc.auxiliar_id = g.agente_id
                                     when g.agente_id is not null then rc.agente_id = g.agente_id
                                     else rc.equipe_id = (select equipe_id from liderancas where id = g.lideranca_id) end)
                           and ((select tipo from promocoes where id = g.promocao_id) <> 'alto' or norm_nome(rc.potencial) in ('alto','altissimo'))
                       ) < e.value::int);

  -- m_fim da carência: libera
  update promo_registros set status = 'validada', validado_em = now(), atualizado_em = now()
   where status = 'carencia' and libera_em <= hoje;

  return jsonb_build_object('ok', true, 'avaliados', n_gerados);
end $$;
