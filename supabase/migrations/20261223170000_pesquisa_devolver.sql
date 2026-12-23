-- Pesquisas: o STO (ou a diretoria) devolve o questionário para o agente refazer.
-- As respostas antigas saem dos resultados e voltam preenchidas no formulário dele, para corrigir e reenviar.
create table if not exists public.pesquisa_devolvidas (
  pesquisa_id uuid not null references public.pesquisas(id) on delete cascade,
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  respostas jsonb not null,
  por uuid references public.perfis(id) on delete set null,
  em timestamptz not null default now(),
  primary key (pesquisa_id, perfil_id)
);
alter table public.pesquisa_devolvidas enable row level security;   -- só pelas funções
revoke all on public.pesquisa_devolvidas from anon, authenticated;

create or replace function public.pesquisa_devolver(p_id uuid, p_perfil uuid) returns void
language plpgsql security definer set search_path = public as $$
declare q pesquisas; rs jsonb;
begin
  if coalesce(public.meu_perfil(), '') not in ('admin', 'diretoria') then raise exception 'Só o STO e a diretoria devolvem questionários.'; end if;
  select * into q from pesquisas where id = p_id;
  if not found then raise exception 'Pesquisa não encontrada.'; end if;
  if not q.aberta then raise exception 'Abra a pesquisa antes de devolver: com ela fechada o agente não consegue responder.'; end if;
  if not exists (select 1 from pesquisa_respondeu where pesquisa_id = p_id and perfil_id = p_perfil) then raise exception 'Este agente não respondeu a pesquisa.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('k', pergunta, 'c', closer_id, 'i', item, 'n', nota, 't', texto)), '[]') into rs
    from pesquisa_respostas where pesquisa_id = p_id and perfil_id = p_perfil;
  insert into pesquisa_devolvidas (pesquisa_id, perfil_id, respostas, por) values (p_id, p_perfil, rs, auth.uid())
  on conflict (pesquisa_id, perfil_id) do update set respostas = excluded.respostas, por = excluded.por, em = now();
  delete from pesquisa_respostas where pesquisa_id = p_id and perfil_id = p_perfil;
  delete from pesquisa_respondeu where pesquisa_id = p_id and perfil_id = p_perfil;
  insert into notificacoes (perfil_id, titulo, texto, rota)
  values (p_perfil, 'Pesquisa devolvida para você', format('"%s" voltou para você corrigir. Suas respostas já estão preenchidas: ajuste o que precisar e envie de novo pelo Feed.', q.titulo), 'feed');
end $$;

-- o agente busca as próprias respostas devolvidas (para preencher o formulário)
create or replace function public.pesquisa_minha_devolvida(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select respostas from pesquisa_devolvidas where pesquisa_id = p_id and perfil_id = auth.uid() $$;

-- reenviou: apaga a cópia devolvida
create or replace function public.pesquisa_devolvida_limpar() returns trigger
language plpgsql security definer set search_path = public as $$
begin delete from pesquisa_devolvidas where pesquisa_id = new.pesquisa_id and perfil_id = new.perfil_id; return new; end $$;
drop trigger if exists pesquisa_devolvida_limpar on public.pesquisa_respondeu;
create trigger pesquisa_devolvida_limpar after insert on public.pesquisa_respondeu for each row execute function public.pesquisa_devolvida_limpar();

revoke all on function public.pesquisa_devolver(uuid, uuid), public.pesquisa_minha_devolvida(uuid), public.pesquisa_devolvida_limpar() from public, anon;
grant execute on function public.pesquisa_devolver(uuid, uuid), public.pesquisa_minha_devolvida(uuid) to authenticated;

-- quem vê nomes (heads, STO, diretoria) também recebe o id de quem respondeu, para o botão "Devolver"
do $d$
declare def text;
begin
  select pg_get_functiondef('public.pesquisa_bloco(uuid,text[],uuid,boolean,text,boolean)'::regprocedure) into def;
  def := replace(def, $q$jsonb_build_object('quem', coalesce(a.nome, nullif(trim(pp.avatar), ''), pp.nome))$q$,
                      $q$jsonb_build_object('quem', coalesce(a.nome, nullif(trim(pp.avatar), ''), pp.nome), 'pid', r.perfil_id)$q$);
  if def not like '%''pid'', r.perfil_id%' then raise exception 'pesquisa_bloco: trecho não encontrado'; end if;
  execute def;
end $d$;
