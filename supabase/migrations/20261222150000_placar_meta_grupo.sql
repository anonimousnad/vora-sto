-- Placar da Dupla de ouro: meta de cada grupo (trio = proporcional, ou a meta própria do grupo), como na apuração.
do $d$ declare f text := pg_get_functiondef('public.promo_placar_interno'::regproc); begin
  f := replace(f, $q$select jsonb_build_object('nome', coalesce(g->>'nome', 'Dupla ' || gi),$q$,
    $q$select jsonb_build_object('nome', coalesce(g->>'nome', 'Dupla ' || gi), 'meta', coalesce((g->>'meta')::int, ceil(coalesce((p.parametros->>'meta')::int, 0) * coalesce(array_length(m.ids, 1), 2) / 2.0)::int),$q$);
  execute f;
end $d$;
