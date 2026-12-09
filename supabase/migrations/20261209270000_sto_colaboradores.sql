-- VORA STO · O STO também cadastra e atualiza Colaboradores (Funcionários), sem acesso a salários.
-- · gere_pessoas() passa a incluir o STO (fichas, férias, setores e links de admissão).
-- · Salário continua só com suporte, diretoria e head da equipe: o STO não altera o salário (o banco mantém o valor)
--   e a tela não mostra salário para o STO.
create or replace function public.gere_pessoas() returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(public.meu_perfil() in ('suporte', 'admin'), false) $$;

create or replace function public.ve_funcionario(p_equipe text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('suporte', 'diretoria', 'admin')
         or (public.meu_perfil() = 'lider' and p_equipe is not null and p_equipe = public.minha_equipe()), false) $$;

drop policy if exists setores_ver on public.setores;
create policy setores_ver on public.setores for select to authenticated using (coalesce(public.meu_perfil() in ('suporte', 'diretoria', 'lider', 'admin'), false));

create or replace function public.salario_sem_sto() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.meu_perfil() = 'admin' then
    new.salario := case when tg_op = 'UPDATE' then old.salario else null end;
  end if;
  return new;
end $$;
drop trigger if exists salario_sem_sto on public.funcionarios;
create trigger salario_sem_sto before insert or update on public.funcionarios for each row execute function public.salario_sem_sto();
