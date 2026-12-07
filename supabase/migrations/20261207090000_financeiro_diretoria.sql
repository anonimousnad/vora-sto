/* Diretoria: leitura do perfil financeiro (salário dos heads e regra dos agentes) para a visão por equipe.
   Continua fora: salário do STO e dos closers. */
drop policy if exists rem_diretoria on public.remuneracao_lideranca;
create policy rem_diretoria on public.remuneracao_lideranca for select to authenticated using (public.meu_perfil() = 'diretoria');
drop policy if exists rar_diretoria on public.remuneracao_agente_regra;
create policy rar_diretoria on public.remuneracao_agente_regra for select to authenticated using (public.meu_perfil() = 'diretoria');

/* Tarefas também para o STO e os heads, atribuídas pela diretoria.
   Uma tarefa é de um agente (agente_id) ou de uma conta de STO/head (para_perfil). */
alter table public.tarefas alter column agente_id drop not null;
alter table public.tarefas add column if not exists para_perfil uuid references public.perfis(id) on delete cascade;
alter table public.tarefas drop constraint if exists tarefas_um_destino;
alter table public.tarefas add constraint tarefas_um_destino check ((agente_id is null) <> (para_perfil is null));
create index if not exists tarefas_para on public.tarefas (para_perfil, status);

create or replace function public.e_sto_ou_head(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = p and ativo and perfil in ('admin','lider'));
$$;
revoke all on function public.e_sto_ou_head(uuid) from public, anon;
grant execute on function public.e_sto_ou_head(uuid) to authenticated;

-- diretoria: vê todas; cria, edita e apaga as do STO e dos heads
drop policy if exists tarefas_leitura on public.tarefas;
create policy tarefas_leitura on public.tarefas for select to authenticated using (public.meu_perfil() = 'diretoria');
drop policy if exists tarefas_diretoria on public.tarefas;
create policy tarefas_diretoria on public.tarefas for all to authenticated
  using (public.meu_perfil() = 'diretoria' and para_perfil is not null)
  with check (public.meu_perfil() = 'diretoria' and para_perfil is not null and agente_id is null and public.e_sto_ou_head(para_perfil));
-- head: vê as que são dele (as da equipe já estão cobertas por tarefas_lider, que exige agente_id)
drop policy if exists tarefas_minhas on public.tarefas;
create policy tarefas_minhas on public.tarefas for select to authenticated using (para_perfil = auth.uid());
-- o STO (admin) gerencia as tarefas de agentes; as que a diretoria passou para ele, só move e marca (como o head)
drop policy if exists tarefas_admin on public.tarefas;
create policy tarefas_admin on public.tarefas for all to authenticated
  using (public.is_admin() and agente_id is not null)
  with check (public.is_admin() and agente_id is not null);

/* quem recebeu a tarefa move e marca o checklist (agente, head ou STO) */
create or replace function public.atualiza_minha_tarefa(p_id uuid, p_status text default null, p_item int default null, p_ok boolean default null)
returns void language plpgsql security definer set search_path = public as $$
declare t tarefas;
begin
  select * into t from tarefas where id = p_id;
  if not found or not ((public.sou_agente() and t.agente_id = public.meu_agente()) or t.para_perfil = auth.uid()) then raise exception 'Sem acesso a esta tarefa.'; end if;
  if p_status is not null then
    if p_status not in ('afazer','fazendo','feito') then raise exception 'Status inválido.'; end if;
    update tarefas set status = p_status, atualizado_em = now(), concluida_em = case when p_status = 'feito' then now() else null end where id = p_id;
  end if;
  if p_item is not null then
    if p_item < 0 or p_item >= jsonb_array_length(t.checklist) then raise exception 'Item inválido.'; end if;
    update tarefas set checklist = jsonb_set(checklist, array[p_item::text, 'ok'], to_jsonb(coalesce(p_ok, false))), atualizado_em = now() where id = p_id;
  end if;
end $$;
revoke all on function public.atualiza_minha_tarefa(uuid, text, int, boolean) from public, anon;
grant execute on function public.atualiza_minha_tarefa(uuid, text, int, boolean) to authenticated;

/* nomes de STO e heads para a diretoria escolher a quem atribuir */
create or replace function public.contas_sto_head()
returns table (id uuid, nome text, perfil text, equipe text)
language sql stable security definer set search_path = public as $$
  select p.id, p.nome, p.perfil, e.nome
    from perfis p left join liderancas l on l.id = p.lideranca_id left join equipes e on e.id = l.equipe_id
   where p.ativo and p.perfil in ('admin','lider') and public.meu_perfil() in ('admin','lider','diretoria')
   order by p.perfil, p.nome;
$$;
revoke all on function public.contas_sto_head() from public, anon;
grant execute on function public.contas_sto_head() to authenticated;

/* Ligação enviada para agente some para ele 7 dias corridos depois do envio (quem enviou continua vendo). */
create or replace function public.ligacao_visivel(p_para uuid, p_criado timestamptz) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from perfis where id = p_para and perfil = 'agente') or p_criado > now() - interval '7 days';
$$;
revoke all on function public.ligacao_visivel(uuid, timestamptz) from public, anon;
grant execute on function public.ligacao_visivel(uuid, timestamptz) to authenticated;

drop policy if exists ligacoes_ver on public.ligacoes;
create policy ligacoes_ver on public.ligacoes for select to authenticated
  using (de = auth.uid() or (para = auth.uid() and public.ligacao_visivel(para, criado_em)));

drop policy if exists ligacoes_arq_ver on storage.objects;
create policy ligacoes_arq_ver on storage.objects for select to authenticated
  using (bucket_id = 'ligacoes' and ((storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.ligacoes l where l.arquivo = name and l.para = auth.uid() and public.ligacao_visivel(l.para, l.criado_em))));

create or replace function public.minhas_ligacoes()
returns table (id uuid, envio uuid, de uuid, de_nome text, para uuid, para_nome text, agente_nome text,
               tipo text, observacao text, arquivo text, nome_arquivo text, criado_em timestamptz, lida_em timestamptz,
               resposta text, respondida_em timestamptz, resposta_vista boolean, transcricao text, titulo text, pasta_id uuid, duracao integer)
language sql stable security definer set search_path = public as $$
  select l.id, l.envio, l.de, pd.nome, l.para, coalesce(ap.nome, pp.nome), a.nome, l.tipo, l.observacao, l.arquivo, l.nome_arquivo, l.criado_em, l.lida_em,
         l.resposta, l.respondida_em, l.resposta_vista, l.transcricao, l.titulo, l.pasta_id, l.duracao
    from ligacoes l join perfis pd on pd.id = l.de left join perfis pp on pp.id = l.para
    left join agentes ap on ap.id = pp.agente_id and pp.perfil = 'agente'
    left join agentes a on a.id = l.agente_id
   where l.de = auth.uid() or (l.para = auth.uid() and public.ligacao_visivel(l.para, l.criado_em))
   order by l.criado_em desc
   limit 1000;
$$;

/* para quem enviou saber se o destinatário é agente (e quando a ligação some para ele) */
create or replace function public.destinatarios_agentes(p_ids uuid[]) returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from perfis where id = any(p_ids) and perfil = 'agente' and public.meu_perfil() in ('admin','lider');
$$;
revoke all on function public.destinatarios_agentes(uuid[]) from public, anon;
grant execute on function public.destinatarios_agentes(uuid[]) to authenticated;
