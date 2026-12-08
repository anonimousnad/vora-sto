-- VORA STO · Perfil alto/altíssimo: validação conta a conta (antes era um registro por agente e dia).
--   Os registros antigos viram "data#1", "data#2"… mantendo o que já foi validado ou recusado.

/* atualiza também só o texto do registro quando ele muda */
create or replace function public.promo_upsert(p_promo uuid, p_ag uuid, p_lid uuid, p_ref text, p_mes date, p_valor numeric, p_qtd int,
                                               p_contas jsonb, p_status text, p_libera date, p_detalhe text) returns void
language plpgsql security definer set search_path = public as $$
declare r promo_registros; b text := case when p_ag is not null then 'ag:' || p_ag else 'lid:' || p_lid end;
begin
  select * into r from promo_registros where promocao_id = p_promo and benef = b and referencia = p_ref;
  if not found then
    insert into promo_registros (promocao_id, agente_id, lideranca_id, benef, referencia, mes_pagamento, valor, qtd, contas, status, libera_em, detalhe)
    values (p_promo, p_ag, p_lid, b, p_ref, p_mes, p_valor, p_qtd, p_contas, p_status, p_libera, p_detalhe);
    return;
  end if;
  -- voltou a ser o ganhador da semana (rei ou pote): sai da revisão automática
  if r.status = 'revisao' and r.motivo in ('O resultado da semana mudou', 'O resultado do pote mudou') then
    update promo_registros set status = coalesce(status_antes, p_status), status_antes = null, motivo = null, atualizado_em = now() where id = r.id returning * into r;
  end if;
  if r.status in ('recusada','cancelada','revisao') then return; end if;
  -- mudou para melhor (mais contas, sequência maior): atualiza e, se precisar, volta para carência ou validação
  if p_valor <> r.valor or coalesce(p_qtd, -1) <> coalesce(r.qtd, -1) or p_contas <> r.contas then
    update promo_registros set valor = p_valor, qtd = p_qtd, contas = p_contas, detalhe = p_detalhe, mes_pagamento = p_mes,
      status = case when r.status = 'validada' and p_status = 'validacao' then 'validacao'
                    when r.status = 'validada' and p_status in ('carencia','andamento') then p_status
                    when r.status in ('andamento','carencia') then p_status else r.status end,
      libera_em = case when p_status in ('carencia') then p_libera else r.libera_em end,
      atualizado_em = now()
    where id = r.id;
  elsif r.status = 'andamento' and p_status = 'carencia' then
    update promo_registros set status = 'carencia', libera_em = p_libera, atualizado_em = now() where id = r.id;
  elsif p_detalhe is distinct from r.detalhe then
    update promo_registros set detalhe = p_detalhe, atualizado_em = now() where id = r.id;   -- só o texto (ex.: valor ou hora da conta)
  end if;
end $$;

-- converte os registros antigos (referência só com a data)
do $$
declare g record; k int; un numeric;
begin
  for g in select pr.* from promo_registros pr join promocoes p on p.id = pr.promocao_id
            where p.tipo = 'alto' and pr.referencia ~ '^\d{4}-\d{2}-\d{2}$' loop
    select (parametros->>'valor')::numeric into un from promocoes where id = g.promocao_id;
    -- validadas viram #1..#q validadas; o resto o gerador cria de novo como "a validar"
    for k in 2 .. greatest(coalesce(g.qtd_validada, case when g.status = 'validada' then g.qtd else 0 end), 1) loop
      if g.status in ('validada', 'validacao') and coalesce(g.qtd_validada, case when g.status = 'validada' then g.qtd end, 0) >= k then
        insert into promo_registros (promocao_id, agente_id, benef, referencia, mes_pagamento, valor, qtd, qtd_validada, contas, status, detalhe, motivo, validado_por, validado_em)
        values (g.promocao_id, g.agente_id, g.benef, g.referencia || '#' || k, g.mes_pagamento, un, 1, 1, jsonb_build_object(g.referencia, k), 'validada',
                'conta de perfil alto/altíssimo', g.motivo, g.validado_por, g.validado_em)
        on conflict (promocao_id, benef, referencia) do nothing;
      end if;
    end loop;
    update promo_registros set referencia = g.referencia || '#1', valor = un, qtd = 1, contas = jsonb_build_object(g.referencia, 1),
      status = case when coalesce(g.qtd_validada, 0) >= 1 and g.status in ('validada', 'validacao') then 'validada' else g.status end,
      qtd_validada = case when coalesce(g.qtd_validada, 0) >= 1 or g.status = 'validada' then 1 end
     where id = g.id;
  end loop;
end $$;

create or replace function public.gerar_promocoes(p_mes date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m_ini date := date_trunc('month', p_mes)::date; m_fim date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  p promocoes; r record; w date; n_gerados int := 0;
begin
  if auth.uid() is not null and not (public.ve_promos() or public.meu_perfil() in ('lider','agente')) then raise exception 'Sem permissão.'; end if;

  -- base: contas válidas do período (agente e data conhecidos)
  create temp table if not exists _c (agente_id uuid, equipe_id text, data date, hora time, faturamento numeric, potencial text, linha int) on commit drop;
  delete from _c where true;
  insert into _c select agente_id, equipe_id, data, hora, coalesce(faturamento, 0), norm_nome(potencial), linha
    from resultados_contas where agente_id is not null and data between m_ini - 7 and m_fim + 7;

  for p in select * from promocoes pr where pr.ativo and (pr.inicio is null or pr.inicio <= m_fim) and (pr.fim is null or pr.fim >= m_ini) loop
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
        select data, max(hora) h from _c where data between m_ini and m_fim and data < hoje and hora >= (p.parametros->>'apos')::time
          and (p.equipes is null or equipe_id = any(p.equipes)) group by data
      loop
        declare quem uuid[]; begin
          select array_agg(distinct agente_id) into quem from _c where data = r.data and hora = r.h;
          perform promo_upsert(p.id, quem[1], null, r.data::text, m_ini, (p.parametros->>'valor')::numeric, 1, jsonb_build_object(r.data::text, 1),
            case when array_length(quem, 1) > 1 then 'validacao' else 'carencia' end, mais_dias_uteis(r.data, 3),
            'Última conta do dia às ' || to_char(r.h, 'HH24:MI') || case when array_length(quem, 1) > 1 then ' (empate de horário: confira)' else '' end);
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
              'carencia', mais_dias_uteis(w + 6, 3), (x->>'pontos') || ' pontos, ' || rot || ' na semana de ' || to_char(w, 'DD/MM'));
            ganhadores := ganhadores || ('ag:' || (x->>'id'));
            n_gerados := n_gerados + 1;
          end loop;
          update promo_registros set status_antes = status, status = 'revisao', motivo = 'O resultado do pote mudou', atualizado_em = now()
           where promocao_id = p.id and referencia = w::text and not (benef = any(ganhadores)) and status not in ('recusada','cancelada','revisao');
        end;
      end loop;

    -- PERÍODO (promoções esporádicas): contas no período; entra no mês em que o período termina, após 3 dias úteis
    --   faixas: vale a faixa mais alta de contas · percentual: % sobre o valor das contas · goal: bônus a cada N contas
    elsif p.tipo in ('faixas', 'percentual', 'goal') and p.inicio is not null and p.fim is not null and p.fim between m_ini and m_fim then
      for r in
        select case when p.alvo = 'heads' then null else c.agente_id end ag, case when p.alvo = 'heads' then l.id end lid, count(*) n, coalesce(sum(c.faturamento), 0) f
          from _c c left join liderancas l on l.equipe_id = c.equipe_id and l.ativo
         where c.data between p.inicio and p.fim and (p.equipes is null or c.equipe_id = any(p.equipes)) and (p.alvo <> 'heads' or l.id is not null)
         group by 1, 2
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
          perform promo_upsert(p.id, r.ag, r.lid, p.inicio::text || '..' || p.fim::text, m_ini, v, r.n::int,
            (select jsonb_object_agg(d::text, k) from (select c2.data d, count(*) k from _c c2 left join liderancas l2 on l2.equipe_id = c2.equipe_id and l2.ativo
               where c2.data between p.inicio and p.fim and (p.equipes is null or c2.equipe_id = any(p.equipes)) and (case when p.alvo = 'heads' then l2.id = r.lid else c2.agente_id = r.ag end) group by 1) x),
            case when p.fim >= hoje then 'andamento' else 'carencia' end, mais_dias_uteis(p.fim, 3),
            txt || ' de ' || to_char(p.inicio, 'DD/MM') || ' a ' || to_char(p.fim, 'DD/MM'));
          n_gerados := n_gerados + 1;
        end;
      end loop;
    end if;
  end loop;

  -- contas que saíram da planilha: se hoje há menos contas do que as que sustentaram a promoção, vai para revisão
  update promo_registros g set status_antes = g.status, status = 'revisao', motivo = 'Conta saiu da planilha', atualizado_em = now()
   where g.mes_pagamento = m_ini and g.status in ('andamento','carencia','validacao','validada')
     and exists (select 1 from jsonb_each_text(g.contas) e
                 where (select count(*) from resultados_contas rc
                         where rc.data = e.key::date
                           and (case when g.agente_id is not null then rc.agente_id = g.agente_id
                                     else rc.equipe_id = (select equipe_id from liderancas where id = g.lideranca_id) end)
                           and ((select tipo from promocoes where id = g.promocao_id) <> 'alto' or norm_nome(rc.potencial) in ('alto','altissimo'))
                       ) < e.value::int);

  -- m_fim da carência: libera
  update promo_registros set status = 'validada', validado_em = now(), atualizado_em = now()
   where status = 'carencia' and libera_em <= hoje;

  return jsonb_build_object('ok', true, 'avaliados', n_gerados);
end $$;
revoke all on function public.gerar_promocoes(date) from public, anon;
grant execute on function public.gerar_promocoes(date) to authenticated;
