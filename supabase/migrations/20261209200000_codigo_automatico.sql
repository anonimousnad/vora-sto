-- VORA STO · Numeração automática dos códigos de colaborador ligada.
-- Quem ainda não tem código recebe o próximo da sua sigla: agentes por equipe e ordem, depois closers,
-- depois as contas (STO, diretoria, financeiro, suporte, heads, TI) e as fichas de Funcionários.
-- Quem já tem código (definido à mão ou antes) continua com ele. Dá para corrigir em Inventário → Códigos.
update public.configuracoes set valor = 'true'::jsonb where chave = 'codigo_automatico';
insert into public.configuracoes (chave, valor) values ('codigo_automatico', 'true'::jsonb) on conflict (chave) do nothing;

do $$
declare r record;
begin
  for r in select a.id, a.papel from public.agentes a left join public.equipes e on e.id = a.equipe_id
            where a.codigo is null and a.ativo
            order by (a.papel = 'closer'), e.ordem nulls last, a.ordem, a.nome loop
    update public.agentes set codigo = public.novo_codigo_colaborador(case when r.papel = 'closer' then 'CLO' else 'AG' end) where id = r.id;
  end loop;
  update public.funcionarios f set codigo = a.codigo from public.agentes a where f.agente_id = a.id and a.codigo is not null and f.codigo is distinct from a.codigo;
  for r in select id from public.perfis where codigo is null and ativo and public.sigla_perfil(perfil) is not null order by criado_em, nome loop
    update public.perfis set codigo = null where id = r.id;   -- o gatilho atribui
  end loop;
  for r in select id from public.funcionarios where codigo is null and agente_id is null and status <> 'desligado'
            and (status = 'ativo' or nullif(trim(avatar), '') is not null) order by admissao nulls last, nome loop
    update public.funcionarios set codigo = null where id = r.id;   -- o gatilho atribui
  end loop;
end $$;
