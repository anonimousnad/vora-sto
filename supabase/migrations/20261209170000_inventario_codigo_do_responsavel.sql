-- VORA STO · Item do inventário com o número de quem está com ele.
-- Atribuído a alguém: <PREFIXO>-<código da pessoa>, ex.: headset do AG-005 = HS-AG-005 (o segundo item da mesma
-- categoria com a mesma pessoa ganha -2, -3…). Sem responsável (no local ou em estoque): <PREFIXO>-0000, numeração
-- própria da categoria. O código muda quando o responsável muda, e a troca fica no histórico.
create or replace function public.inv_codigo() returns trigger language plpgsql security definer set search_path = public as $$
declare base text; n int; k int := 1;
begin
  new.atualizado_em := now();
  if tg_op = 'UPDATE' and new.responsavel is not distinct from old.responsavel and new.prefixo = old.prefixo
     and new.codigo is not distinct from old.codigo then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.codigo is distinct from old.codigo and new.responsavel is not distinct from old.responsavel
     and coalesce(trim(new.codigo), '') <> '' then
    new.codigo := upper(trim(new.codigo));   -- correção manual do código
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('inv_codigo_' || new.prefixo));
  if new.responsavel is not null then
    base := new.prefixo || '-' || upper(new.responsavel);
    new.codigo := base;
    while exists (select 1 from inv_itens where codigo = new.codigo and id <> new.id) loop
      k := k + 1; new.codigo := base || '-' || k;
    end loop;
  elsif tg_op = 'INSERT' or old.responsavel is not null or new.prefixo <> old.prefixo or coalesce(trim(new.codigo), '') = '' then
    select coalesce(max(substring(codigo from '^' || new.prefixo || '-(\d+)$')::int), 0) + 1 into n
      from inv_itens where codigo ~ ('^' || new.prefixo || '-\d+$');
    new.codigo := new.prefixo || '-' || lpad(n::text, 4, '0');
  end if;
  return new;
end $$;

create or replace function public.inv_registra() returns trigger language plpgsql security definer set search_path = public as $$
declare quem text; partes text[] := '{}';
begin
  select nome into quem from perfis where id = auth.uid();
  if tg_op = 'INSERT' then
    partes := array['Cadastrado · ' || new.situacao || coalesce(' · ' || new.responsavel, '') || coalesce(' · ' || new.local, '')];
  else
    if new.codigo is distinct from old.codigo then partes := partes || ('Código: ' || coalesce(old.codigo, '—') || ' → ' || new.codigo); end if;
    if new.situacao is distinct from old.situacao then partes := partes || ('Situação: ' || coalesce(old.situacao, '—') || ' → ' || new.situacao); end if;
    if new.responsavel is distinct from old.responsavel then partes := partes || ('Responsável: ' || coalesce(old.responsavel, '—') || ' → ' || coalesce(new.responsavel, '—')); end if;
    if new.local is distinct from old.local then partes := partes || ('Local: ' || coalesce(old.local, '—') || ' → ' || coalesce(new.local, '—')); end if;
  end if;
  if array_length(partes, 1) > 0 then
    insert into inv_historico (item_id, por, o_que) values (new.id, quem, array_to_string(partes, ' · '));
  end if;
  return null;
end $$;

-- itens que já estão com alguém passam a usar o número da pessoa
update public.inv_itens set codigo = null where responsavel is not null and codigo is distinct from prefixo || '-' || upper(responsavel)
  and codigo !~ ('^' || prefixo || '-' || upper(responsavel) || '-\d+$');
