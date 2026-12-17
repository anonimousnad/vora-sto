-- A pausa de head e STO é corrigida pelo pedido de correção, como as outras batidas.
drop function if exists public.corrigir_minha_pausa(date, time, time);
