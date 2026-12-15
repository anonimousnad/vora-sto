-- VORA STO · Turmas de treinamento: responsáveis de qualquer área (heads, diretoria, STO e closers) e turma sem equipe.
-- · turmas.responsaveis guarda as contas (perfis) responsáveis. Heads e closers responsáveis veem a turma.
-- · Turma pode não ter equipe: na contratação, o suporte escolhe a equipe do novo agente.

alter table public.turmas add column if not exists responsaveis uuid[] not null default '{}';
-- quem já era head responsável continua (pela liderança → conta do head)
update public.turmas t set responsaveis = (select coalesce(array_agg(p.id), '{}') from public.perfis p where p.lideranca_id = any(t.heads) and p.ativo)
 where coalesce(array_length(t.responsaveis, 1), 0) = 0 and coalesce(array_length(t.heads, 1), 0) > 0;

create or replace function public.rs_ve(p_turma uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.rs_gerencia() or public.meu_perfil() = 'diretoria'
      or (public.meu_perfil() in ('lider', 'closer') and exists (select 1 from turmas t where t.id = p_turma and auth.uid() = any(t.responsaveis)))
      or (public.meu_perfil() = 'lider' and exists (select 1 from turmas t join perfis p on p.id = auth.uid() where t.id = p_turma and p.lideranca_id = any(t.heads)))
$$;

-- material do treinamento inicial: closers também (podem conduzir turmas)
create or replace function public.ve_treino() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('admin', 'suporte', 'lider', 'diretoria', 'closer'), false) $$;

-- quem pode ser responsável por uma turma (nome no sistema)
create or replace function public.responsaveis_turma() returns table (id uuid, nome text, perfil text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(trim(p.avatar), ''), l.nome, a.nome, p.nome), p.perfil
    from perfis p left join liderancas l on l.id = p.lideranca_id left join agentes a on a.id = p.agente_id
   where p.ativo and p.perfil in ('lider', 'diretoria', 'admin', 'closer') and public.ve_treino()
   order by case p.perfil when 'admin' then 1 when 'diretoria' then 2 when 'lider' then 3 else 4 end, 2
$$;
revoke all on function public.responsaveis_turma() from public, anon;
grant execute on function public.responsaveis_turma() to authenticated;

-- contratar: equipe da turma ou a escolhida na hora (obrigatória quando a turma não tem equipe)
drop function if exists public.contratar_candidato(uuid);
create or replace function public.contratar_candidato(p_id uuid, p_equipe text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare c candidatos; t turmas; novo uuid; eq text;
begin
  if not public.rs_gerencia() then raise exception 'Só o suporte ou o STO cadastram o agente.'; end if;
  select * into c from candidatos where id = p_id;
  if not found then raise exception 'Candidato não encontrado.'; end if;
  if c.agente_id is not null then novo := c.agente_id;
  else
    select * into t from turmas where id = c.turma_id;
    eq := coalesce(nullif(p_equipe, ''), t.equipe_id);
    if eq is null then raise exception 'Escolha a equipe do novo agente.'; end if;
    insert into agentes (nome, papel, equipe_id, ativo, entrada) values (trim(c.nome), 'agente', eq, true, current_date) returning id into novo;
  end if;
  update candidatos set situacao = 'contratado', agente_id = novo, atualizado_em = now() where id = p_id;
  update perfis set perfil = 'agente', agente_id = novo, ativo = true where candidato_id = p_id and perfil = 'candidato';
  insert into candidato_eventos (candidato_id, tipo, texto, autor, autor_nome)
  values (p_id, 'contratado', case when found then 'Cadastrado como agente; o login do treinamento virou login de agente' else 'Cadastrado como agente' end,
          auth.uid(), (select nome from perfis where id = auth.uid()));
  return novo;
end $$;
revoke all on function public.contratar_candidato(uuid, text) from public, anon;
grant execute on function public.contratar_candidato(uuid, text) to authenticated;
