-- Área de treinamento: login temporário do candidato (perfil "candidato"), ata de presença dos 2 dias com WhatsApp e PIX
-- para a ajuda de custo, pastas por dia com apresentação e atividades (só para ver na tela) e bloco de notas.
-- Ao ser contratado no funil, o login do candidato vira login de agente e a ficha de admissão fica disponível para ele.

-- 1) perfil candidato e vínculo com o funil
alter table public.perfis drop constraint if exists perfis_perfil_check;
alter table public.perfis add constraint perfis_perfil_check check (perfil in ('admin','lider','diretoria','closer','agente','financeiro','suporte','candidato'));
alter table public.convites drop constraint if exists convites_perfil_check;
alter table public.convites add constraint convites_perfil_check check (perfil in ('admin','lider','diretoria','closer','agente','financeiro','suporte','candidato'));
alter table public.perfis add column if not exists candidato_id uuid references public.candidatos(id) on delete set null;
alter table public.convites add column if not exists candidato_id uuid references public.candidatos(id) on delete cascade;
alter table public.turmas add column if not exists ajuda_dia numeric(10,2);

create or replace function public.meu_candidato() returns uuid language sql stable security definer set search_path = public as $$
  select p.candidato_id from perfis p join candidatos c on c.id = p.candidato_id
   where p.id = auth.uid() and p.perfil = 'candidato' and p.ativo and c.situacao = 'ativo' $$;
grant execute on function public.meu_candidato() to authenticated;

-- quem vê o processo seletivo ou paga (financeiro) vê a ata
create or replace function public.ve_ata(p_turma uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.rs_ve(p_turma) or coalesce(public.meu_perfil() = 'financeiro', false) $$;
grant execute on function public.ve_ata(uuid) to authenticated;

-- link de primeiro acesso do candidato (individual, pelo card do funil)
create or replace function public.criar_convite_candidato(p_candidato uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare tk text; c candidatos;
begin
  if not public.rs_gerencia() then raise exception 'Só o suporte ou o STO geram o link do treinamento.'; end if;
  select * into c from candidatos where id = p_candidato; if not found then raise exception 'Candidato não encontrado.'; end if;
  if c.situacao <> 'ativo' then raise exception 'Este candidato não está mais no processo.'; end if;
  if exists (select 1 from perfis where candidato_id = p_candidato) then raise exception 'Este candidato já tem login. Se ele esqueceu a senha, use Acessos → Link de nova senha.'; end if;
  tk := encode(gen_random_bytes(24), 'hex');
  insert into convites (token_hash, perfil, candidato_id, rotulo, criado_por)
  values (encode(digest(tk, 'sha256'), 'hex'), 'candidato', p_candidato, (select 'Treinamento · ' || t.nome from turmas t where t.id = c.turma_id), auth.uid());
  insert into candidato_eventos (candidato_id, tipo, texto, autor, autor_nome)
  values (p_candidato, 'comentario', 'Link de acesso ao treinamento gerado', auth.uid(), (select nome from perfis where id = auth.uid()));
  return tk;
end $$;
revoke all on function public.criar_convite_candidato(uuid) from public, anon;
grant execute on function public.criar_convite_candidato(uuid) to authenticated;

-- a conta criada pelo link fica ligada ao candidato (o link marca "usado_por" logo depois de criar a conta)
create or replace function public.convite_liga_candidato() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.candidato_id is not null and new.usado_por is not null and old.usado_por is distinct from new.usado_por then
    update perfis set candidato_id = new.candidato_id where id = new.usado_por and perfil = 'candidato';
  end if;
  return new;
end $$;
drop trigger if exists convite_liga_candidato on public.convites;
create trigger convite_liga_candidato after update of usado_por on public.convites for each row execute function public.convite_liga_candidato();

-- saiu do processo: o login temporário para de funcionar na hora; se voltar ao processo, volta a funcionar
create or replace function public.candidato_acesso() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.situacao is distinct from old.situacao then
    update perfis set ativo = (new.situacao = 'ativo') where candidato_id = new.id and perfil = 'candidato';
  end if;
  return new;
end $$;
drop trigger if exists candidato_acesso on public.candidatos;
create trigger candidato_acesso after update of situacao on public.candidatos for each row execute function public.candidato_acesso();

-- contratado no funil: cadastra o agente (como antes) e transforma o login do candidato em login de agente
create or replace function public.contratar_candidato(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c candidatos; t turmas; novo uuid;
begin
  if not public.rs_gerencia() then raise exception 'Só o suporte ou o STO cadastram o agente.'; end if;
  select * into c from candidatos where id = p_id; if not found then raise exception 'Candidato não encontrado.'; end if;
  if c.agente_id is not null then novo := c.agente_id;
  else
    select * into t from turmas where id = c.turma_id;
    insert into agentes (nome, papel, equipe_id, ativo, entrada) values (trim(c.nome), 'agente', t.equipe_id, true, current_date) returning id into novo;
  end if;
  update candidatos set situacao = 'contratado', agente_id = novo, atualizado_em = now() where id = p_id;
  update perfis set perfil = 'agente', agente_id = novo, ativo = true where candidato_id = p_id and perfil = 'candidato';
  insert into candidato_eventos (candidato_id, tipo, texto, autor, autor_nome)
  values (p_id, 'contratado', case when found then 'Cadastrado como agente; o login do treinamento virou login de agente' else 'Cadastrado como agente' end,
          auth.uid(), (select nome from perfis where id = auth.uid()));
  return novo;
end $$;
revoke all on function public.contratar_candidato(uuid) from public, anon;
grant execute on function public.contratar_candidato(uuid) to authenticated;

-- o agente que veio do treinamento abre a própria ficha de admissão (enquanto ainda não enviou)
create or replace function public.minha_admissao() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare cid uuid; tk text; v_nome text; v_eq text;
begin
  select p.candidato_id into cid from perfis p join candidatos c on c.id = p.candidato_id where p.id = auth.uid() and c.situacao = 'contratado';
  if cid is null then return null; end if;
  if exists (select 1 from admissao_links where candidato_id = cid and usado_em is not null) then return null; end if;
  select c.nome, t.equipe_id into v_nome, v_eq from candidatos c join turmas t on t.id = c.turma_id where c.id = cid;
  tk := encode(gen_random_bytes(24), 'hex');
  insert into admissao_links (token_hash, nome_previsto, candidato_id, equipe_id) values (encode(digest(tk, 'sha256'), 'hex'), v_nome, cid, v_eq);
  return tk;
end $$;
revoke all on function public.minha_admissao() from public, anon;
grant execute on function public.minha_admissao() to authenticated;
create or replace function public.admissao_pendente() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis p join candidatos c on c.id = p.candidato_id where p.id = auth.uid() and c.situacao = 'contratado')
     and not exists (select 1 from perfis p join admissao_links l on l.candidato_id = p.candidato_id where p.id = auth.uid() and l.usado_em is not null) $$;
grant execute on function public.admissao_pendente() to authenticated;

-- 2) ata de presença: uma assinatura por dia de treinamento (dia 1 e dia 2), um dia por data
create table if not exists public.treino_presencas (
  id uuid primary key default gen_random_uuid(),
  candidato_id uuid not null references public.candidatos(id) on delete cascade,
  turma_id uuid not null references public.turmas(id) on delete cascade,
  dia smallint not null check (dia in (1, 2)),
  data date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  nome_completo text not null,
  whatsapp text not null,
  pix text not null,
  valor numeric(10,2),
  pago_em date,
  pago_por uuid,
  criado_em timestamptz not null default now(),
  unique (candidato_id, dia),
  unique (candidato_id, data)
);
alter table public.treino_presencas enable row level security;
drop policy if exists tp_ver on public.treino_presencas;
create policy tp_ver on public.treino_presencas for select to authenticated using (candidato_id = public.meu_candidato() or public.ve_ata(turma_id));
drop policy if exists tp_pagar on public.treino_presencas;
create policy tp_pagar on public.treino_presencas for update to authenticated
  using (public.rs_gerencia() or public.meu_perfil() in ('financeiro', 'diretoria')) with check (public.rs_gerencia() or public.meu_perfil() in ('financeiro', 'diretoria'));
drop policy if exists tp_apagar on public.treino_presencas;
create policy tp_apagar on public.treino_presencas for delete to authenticated using (public.rs_gerencia());
grant select, update, delete on public.treino_presencas to authenticated;

-- o candidato assina pela função (dia, data e valor saem do servidor)
create or replace function public.assinar_presenca(p_nome text, p_whatsapp text, p_pix text) returns smallint
language plpgsql security definer set search_path = public as $$
declare cid uuid := public.meu_candidato(); c candidatos; hoje date := (now() at time zone 'America/Sao_Paulo')::date; d smallint;
begin
  if cid is null then raise exception 'Acesso ao treinamento encerrado.'; end if;
  if length(trim(coalesce(p_nome, ''))) < 5 or position(' ' in trim(p_nome)) = 0 then raise exception 'Informe o nome completo.'; end if;
  if length(regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g')) < 10 then raise exception 'Informe o WhatsApp com DDD.'; end if;
  if length(trim(coalesce(p_pix, ''))) < 4 then raise exception 'Informe a chave PIX.'; end if;
  if exists (select 1 from treino_presencas where candidato_id = cid and data = hoje) then raise exception 'Você já assinou a presença de hoje.'; end if;
  select coalesce(max(dia), 0) + 1 into d from treino_presencas where candidato_id = cid;
  if d > 2 then raise exception 'As duas presenças do treinamento já foram assinadas.'; end if;
  select * into c from candidatos where id = cid;
  insert into treino_presencas (candidato_id, turma_id, dia, data, nome_completo, whatsapp, pix, valor)
  values (cid, c.turma_id, d, hoje, left(regexp_replace(trim(p_nome), '\s+', ' ', 'g'), 120), left(trim(p_whatsapp), 30), left(trim(p_pix), 120),
          (select ajuda_dia from turmas where id = c.turma_id));
  return d;
end $$;
revoke all on function public.assinar_presenca(text, text, text) from public, anon;
grant execute on function public.assinar_presenca(text, text, text) to authenticated;

-- 3) materiais por dia (apresentação e atividades) e bloco de notas
create table if not exists public.treino_materiais (
  id uuid primary key default gen_random_uuid(),
  dia smallint not null check (dia in (1, 2)),
  tipo text not null default 'atividade' check (tipo in ('apresentacao', 'atividade')),
  titulo text not null,
  arquivo text,
  nome_arquivo text,
  texto text,
  ordem int not null default 0,
  criado_em timestamptz not null default now()
);
alter table public.treino_materiais enable row level security;
drop policy if exists tm_ver on public.treino_materiais;
create policy tm_ver on public.treino_materiais for select to authenticated
  using (public.meu_candidato() is not null or public.rs_gerencia() or public.meu_perfil() in ('diretoria', 'lider'));
drop policy if exists tm_ger on public.treino_materiais;
create policy tm_ger on public.treino_materiais for all to authenticated using (public.rs_gerencia()) with check (public.rs_gerencia());
grant select, insert, update, delete on public.treino_materiais to authenticated;

create table if not exists public.treino_notas (
  perfil_id uuid primary key references public.perfis(id) on delete cascade default auth.uid(),
  texto text not null default '',
  atualizado_em timestamptz not null default now()
);
alter table public.treino_notas enable row level security;
drop policy if exists tn_minhas on public.treino_notas;
create policy tn_minhas on public.treino_notas for all to authenticated using (perfil_id = auth.uid()) with check (perfil_id = auth.uid());
grant select, insert, update on public.treino_notas to authenticated;

insert into storage.buckets (id, name, public, file_size_limit) values ('treinamento', 'treinamento', false, 52428800) on conflict (id) do nothing;
drop policy if exists treino_arq_ver on storage.objects;
create policy treino_arq_ver on storage.objects for select to authenticated
  using (bucket_id = 'treinamento' and (public.meu_candidato() is not null or public.rs_gerencia() or public.meu_perfil() in ('diretoria', 'lider')));
drop policy if exists treino_arq_ger on storage.objects;
create policy treino_arq_ger on storage.objects for all to authenticated
  using (bucket_id = 'treinamento' and public.rs_gerencia()) with check (bucket_id = 'treinamento' and public.rs_gerencia());
