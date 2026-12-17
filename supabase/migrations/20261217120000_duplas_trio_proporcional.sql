-- Duplas: grupo com mais (ou menos) de 2 pessoas fica proporcional ao tamanho.
--   meta = meta × membros / 2 (arredonda para cima), prêmio = prêmio × membros / 2 (cada um recebe o mesmo que numa dupla);
--   bônus: compara as contas por pessoa (como se fosse dupla), o mínimo vale proporcional e cada membro recebe metade do bônus.
--   Um grupo pode ter meta/valor próprios no cadastro (g.meta / g.valor), que têm prioridade.
do $$
declare src text; n int := 0;
begin
  select pg_get_functiondef('public.gerar_promocoes(date)'::regprocedure) into src;
  src := replace(src, 'b_tot int := -1;', 'b_tot numeric := -1;');
  src := replace(src, 'if ok and tot >= meta and valor > 0 then',
                      'if ok and tot >= coalesce((g->>''meta'')::int, ceil(meta * nm / 2.0)::int) and coalesce((g->>''valor'')::numeric, valor * nm / 2.0) > 0 then');
  src := replace(src, 'round(valor / nm, 2)', 'round(coalesce((g->>''valor'')::numeric, valor * nm / 2.0) / nm, 2)');
  src := replace(src, 'if ok and b_min is not null and tot >= b_min and (tot > b_tot or (tot = b_tot and fat > b_fat)) then',
                      'if ok and b_min is not null and tot * 2.0 / nm >= b_min and (tot * 2.0 / nm > b_tot or (tot * 2.0 / nm = b_tot and fat / nm > b_fat)) then');
  src := replace(src, 'b_tot := tot; b_fat := fat; b_membros := membros; b_nome := coalesce(g->>''nome'', ''Dupla '' || gi);',
                      'b_tot := tot * 2.0 / nm; b_fat := fat / nm; b_membros := membros; b_nome := coalesce(g->>''nome'', ''Dupla '' || gi) || '' com '' || tot || '' contas'';');
  src := replace(src, 'round(b_val / nm, 2)', 'round(b_val / 2.0, 2)');
  src := replace(src, '''Bônus da dupla que mais pontuou: '' || b_nome || '' com '' || b_tot || '' contas''', '''Bônus da dupla que mais pontuou: '' || b_nome');
  if position('valor * nm / 2.0' in src) = 0 or position('round(b_val / 2.0, 2)' in src) = 0 or position('tot * 2.0 / nm >= b_min' in src) = 0
     or position('b_tot numeric' in src) = 0 or position('Bônus da dupla que mais pontuou: '' || b_nome)' in src) = 0 then
    raise exception 'gerar_promocoes mudou; troca não aplicada';
  end if;
  execute src;
end $$;
