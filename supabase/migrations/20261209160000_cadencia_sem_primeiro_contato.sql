-- VORA STO · Cadência sem data de primeiro contato.
-- Na planilha, enquanto a data de primeiro contato não é preenchida, a cadência sai como o número da data
-- (ex.: 46365). Esse valor não é cadência: fica vazio até a planilha ser preenchida e sincronizada de novo.
create or replace function public.cadencia_valida() returns trigger language plpgsql as $$
begin
  if new.primeiro_contato is null or new.cadencia < 0 or new.cadencia > 3650 then new.cadencia := null; end if;
  return new;
end $$;
drop trigger if exists cadencia_valida on public.resultados_contas;
create trigger cadencia_valida before insert or update on public.resultados_contas for each row execute function public.cadencia_valida();

update public.resultados_contas set cadencia = null
 where cadencia is not null and (primeiro_contato is null or cadencia < 0 or cadencia > 3650);
