-- VORA STO · Item destinado a alguém leva exatamente o código da pessoa.
-- Tudo o que está com o AG-002 (headset, mouse, monitor…) se chama AG-002; a categoria diferencia os itens.
-- Sem responsável (no local ou em estoque): <PREFIXO>-0000, numeração própria da categoria.
-- O código deixa de ser único (vários itens com a mesma pessoa); cada item continua com seu id.
alter table public.inv_itens drop constraint if exists inv_itens_codigo_key;
create index if not exists inv_itens_codigo on public.inv_itens (codigo);

create or replace function public.inv_codigo() returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  new.atualizado_em := now();
  if new.responsavel is not null then
    new.codigo := upper(new.responsavel);
    return new;
  end if;
  -- sem responsável: mantém o código se já era de estoque; senão, próximo número da categoria
  if tg_op = 'UPDATE' and old.responsavel is null and new.prefixo = old.prefixo and coalesce(trim(new.codigo), '') <> '' then
    new.codigo := upper(trim(new.codigo));
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('inv_codigo_' || new.prefixo));
  select coalesce(max(substring(codigo from '^' || new.prefixo || '-(\d+)$')::int), 0) + 1 into n
    from inv_itens where codigo ~ ('^' || new.prefixo || '-\d+$');
  new.codigo := new.prefixo || '-' || lpad(n::text, 4, '0');
  return new;
end $$;

-- os itens que já estão com alguém passam a ter o código da pessoa
update public.inv_itens set codigo = upper(responsavel) where responsavel is not null and codigo is distinct from upper(responsavel);
