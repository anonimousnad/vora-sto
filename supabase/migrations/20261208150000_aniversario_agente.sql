-- VORA STO · Aniversário do agente: balões na tela no primeiro acesso do dia.
--   O funcionário passa a poder ser ligado ao agente do sistema (o suporte escolhe na ficha; quem veio do
--   Recrutamento já chega ligado). O agente só descobre SE hoje é o aniversário dele: nenhum dado pessoal sai.

alter table public.funcionarios add column if not exists agente_id uuid references public.agentes(id) on delete set null;
create unique index if not exists funcionarios_agente on public.funcionarios (agente_id) where agente_id is not null;

-- quem veio do Recrutamento: liga pelo candidato contratado
update public.funcionarios f set agente_id = c.agente_id
from public.admissao_links l join public.candidatos c on c.id = l.candidato_id
where l.funcionario_id = f.id and f.agente_id is null and c.agente_id is not null
  and not exists (select 1 from public.funcionarios x where x.agente_id = c.agente_id);

create or replace function public.ligar_agente_admissao() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.funcionario_id is not null and new.candidato_id is not null then
    update funcionarios f set agente_id = c.agente_id from candidatos c
    where f.id = new.funcionario_id and c.id = new.candidato_id and f.agente_id is null and c.agente_id is not null
      and not exists (select 1 from funcionarios x where x.agente_id = c.agente_id);
  end if;
  return new;
end $$;
drop trigger if exists adm_link_agente on public.admissao_links;
create trigger adm_link_agente after update of funcionario_id on public.admissao_links for each row execute function public.ligar_agente_admissao();

-- "é meu aniversário hoje?" (horário de Brasília). Liga pelo agente; sem ligação, pelo nome igual.
create or replace function public.meu_aniversario() returns jsonb
language sql stable security definer set search_path = public as $$
  with eu as (select p.agente_id, a.nome from perfis p join agentes a on a.id = p.agente_id where p.id = auth.uid() and p.ativo),
       hoje as (select (now() at time zone 'America/Sao_Paulo')::date d),
       f as (select fu.nome, fu.nascimento from funcionarios fu, eu
             where fu.status = 'ativo' and fu.nascimento is not null
               and (fu.agente_id = eu.agente_id or (fu.agente_id is null and lower(trim(fu.nome)) = lower(trim(eu.nome))))
             order by (fu.agente_id = eu.agente_id) desc nulls last limit 1)
  select jsonb_build_object('aniversario', coalesce((select to_char(f.nascimento, 'MM-DD') = to_char(hoje.d, 'MM-DD') from f, hoje), false),
                            'nome', (select split_part(nome, ' ', 1) from eu))
$$;
revoke all on function public.meu_aniversario() from public, anon;
grant execute on function public.meu_aniversario() to authenticated;
