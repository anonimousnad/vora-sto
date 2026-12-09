-- VORA STO · CPF: só confere o formato (11 números), sem validar os dígitos verificadores.
create or replace function public.cpf_valido(p text) returns boolean language sql immutable as $$
  select length(regexp_replace(coalesce(p, ''), '\D', '', 'g')) = 11 $$;
