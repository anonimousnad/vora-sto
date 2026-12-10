-- VORA STO · Cargo e setor Segurança (código SEG-000 no inventário).
insert into public.setores (nome, ordem, por_equipe) values ('Segurança', 7, false) on conflict (nome) do nothing;
create or replace function public.sigla_cargo(c text) returns text language sql immutable as $$
  select case c when 'Agente' then 'AG' when 'Closer' then 'CLO' when 'Head' then 'HD' when 'Suporte' then 'SUP'
                when 'STO' then 'STO' when 'TI' then 'TI' when 'Diretoria' then 'DIR' when 'Financeiro' then 'FIN'
                when 'Segurança' then 'SEG' end
$$;
create or replace function public.sigla_setor(p_setor uuid) returns text language sql stable security definer set search_path = public as $$
  select case public.nome_chave(coalesce(s.nome, ''))
           when 'SUPORTE' then 'SUP' when 'STO' then 'STO' when 'TI' then 'TI' when 'DIRETORIA' then 'DIR'
           when 'FINANCEIRO' then 'FIN' when 'OPERACIONAL' then 'HD' when 'SEGURANCA' then 'SEG' when '' then 'ADM'
           else left(regexp_replace(public.nome_chave(s.nome), '[^A-Z]', '', 'g'), 3) end
  from (select 1) x left join setores s on s.id = p_setor
$$;
