-- Rei da semana com regra diferente numa semana específica (parametros.semanas[<segunda>]):
--   { "minimo": 3, "faixas": [ {"min": 3, "valor": 250}, {"min": 4, "valor": 300} ] }
-- Semana de 21/12/2026: a partir de 3 contas ganha R$ 250; com 4 ou mais, R$ 300. Continua sendo só quem fechar mais.
do $d$
declare def text;
begin
  select pg_get_functiondef('public.gerar_promocoes(date)'::regprocedure) into def;
  def := replace(def, $a$group by agente_id having count(*) >= (p.parametros->>'minimo')::int order by 2 desc, 3 desc limit 1;$a$,
                      $a$group by agente_id having count(*) >= coalesce((p.parametros->'semanas'->(w::text)->>'minimo')::int, (p.parametros->>'minimo')::int) order by 2 desc, 3 desc limit 1;$a$);
  def := replace(def, $a$(p.parametros->>'valor')::numeric, r.n::int,$a$,
                      $a$coalesce((select (f->>'valor')::numeric from jsonb_array_elements(p.parametros->'semanas'->(w::text)->'faixas') f where (f->>'min')::int <= r.n order by (f->>'min')::int desc limit 1), (p.parametros->>'valor')::numeric), r.n::int,$a$);
  if def not like '%semanas%' then raise exception 'gerar_promocoes: trecho do rei não encontrado'; end if;
  execute def;

  select pg_get_functiondef(p.oid) into def from pg_proc p where p.proname = 'lider_semana' and p.pronamespace = 'public'::regnamespace;
  def := replace(def, $a$minimo := coalesce((pr.parametros->>'minimo')::int, 4);$a$,
                      $a$minimo := coalesce((pr.parametros->'semanas'->(w::text)->>'minimo')::int, (pr.parametros->>'minimo')::int, 4);$a$);
  if def not like '%semanas%' then raise exception 'lider_semana: trecho não encontrado'; end if;
  execute def;
end $d$;

update public.promocoes
   set parametros = parametros || jsonb_build_object('semanas', coalesce(parametros->'semanas', '{}'::jsonb) || jsonb_build_object('2026-12-21',
         jsonb_build_object('minimo', 3, 'faixas', jsonb_build_array(jsonb_build_object('min', 3, 'valor', 250), jsonb_build_object('min', 4, 'valor', 300)))))
 where tipo = 'rei';
