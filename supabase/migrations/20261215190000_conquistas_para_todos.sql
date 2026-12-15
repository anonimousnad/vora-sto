-- VORA STO · Conquistas para a operação: Primeira do dia, Rei/Rainha da semana, Agente imparável e Pote de ouro
-- aparecem como notificação para agentes e closers. Vai só o nome no sistema, a promoção e a equipe (sem valor).

create or replace function public.conquistas_recentes()
returns table (id uuid, tipo text, promocao text, agente_id uuid, agente text, equipe_id text, equipe text, referencia text)
language sql stable security definer set search_path = public as $$
  select r.id, p.tipo, p.nome, r.agente_id, a.nome, a.equipe_id, e.nome, r.referencia
    from promo_registros r
    join promocoes p on p.id = r.promocao_id
    join agentes a on a.id = r.agente_id
    left join equipes e on e.id = a.equipe_id
   where public.meu_perfil() in ('agente', 'closer', 'lider', 'admin', 'diretoria', 'suporte')
     and p.tipo in ('primeira', 'rei', 'imparavel', 'pote')
     and r.status in ('carencia', 'validacao', 'revisao', 'validada')
     and r.mes_pagamento >= (date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '1 month')::date
   order by r.atualizado_em desc
   limit 200
$$;
revoke all on function public.conquistas_recentes() from public, anon;
grant execute on function public.conquistas_recentes() to authenticated;
