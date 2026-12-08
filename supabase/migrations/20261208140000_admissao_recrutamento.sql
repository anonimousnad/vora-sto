-- VORA STO · Recrutamento → admissão: o link de admissão pode sair do candidato contratado.
--   O link guarda o candidato e a equipe da turma; quando a pessoa envia o formulário, o cadastro já chega
--   no setor da equipe (Operacional) com a equipe preenchida, e o histórico do candidato registra o envio.

alter table public.admissao_links add column if not exists candidato_id uuid references public.candidatos(id) on delete set null;
alter table public.admissao_links add column if not exists equipe_id text references public.equipes(id);

drop function if exists public.criar_link_admissao(text);
create or replace function public.criar_link_admissao(p_nome text default null, p_candidato uuid default null) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare tk text; v_nome text := nullif(trim(p_nome), ''); v_eq text;
begin
  if not public.gere_pessoas() then raise exception 'Só o suporte gera links de admissão.'; end if;
  if p_candidato is not null then
    select coalesce(v_nome, c.nome), t.equipe_id into v_nome, v_eq from candidatos c join turmas t on t.id = c.turma_id where c.id = p_candidato;
    if not found then raise exception 'Candidato não encontrado.'; end if;
  end if;
  tk := encode(gen_random_bytes(24), 'hex');
  insert into admissao_links (token_hash, nome_previsto, candidato_id, equipe_id) values (encode(digest(tk, 'sha256'), 'hex'), v_nome, p_candidato, v_eq);
  if p_candidato is not null then
    insert into candidato_eventos (candidato_id, tipo, texto, autor, autor_nome)
    values (p_candidato, 'comentario', 'Link do formulário de admissão gerado', auth.uid(), (select nome from perfis where id = auth.uid()));
  end if;
  return tk;
end $$;
revoke all on function public.criar_link_admissao(text, uuid) from public, anon;
grant execute on function public.criar_link_admissao(text, uuid) to authenticated;

-- envio: herda equipe (e o setor dividido em equipes) do link e avisa no histórico do candidato
create or replace function public.enviar_admissao(p_token text, p jsonb) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare l admissao_links; novo uuid; v_cpf text := regexp_replace(coalesce(p->>'cpf', ''), '\D', '', 'g');
begin
  select * into l from admissao_links where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') for update;
  if not found or l.usado_em is not null or l.expira_em <= now() then raise exception 'Link inválido, expirado ou já usado.'; end if;
  if length(trim(coalesce(p->>'nome', ''))) < 2 then raise exception 'Informe o nome completo.'; end if;
  if not public.cpf_valido(v_cpf) then raise exception 'CPF inválido.'; end if;
  if exists (select 1 from funcionarios f where f.cpf = v_cpf) then raise exception 'Este CPF já está cadastrado. Fale com o suporte.'; end if;
  if (p->>'nascimento') is null or (p->>'nascimento')::date > current_date - interval '14 years' then raise exception 'Confira a data de nascimento.'; end if;
  if coalesce((p->>'consentimento')::boolean, false) is not true then raise exception 'É preciso autorizar o uso dos dados para a admissão.'; end if;
  insert into funcionarios (nome, nascimento, cpf, telefone, email, cep, logradouro, numero, complemento, bairro, cidade, uf, avatar,
                            emergencia_nome, emergencia_telefone, emergencia_parentesco, status, origem, consentimento_em, equipe_id, setor_id)
  values (left(trim(p->>'nome'), 120), (p->>'nascimento')::date, v_cpf, left(p->>'telefone', 30), left(p->>'email', 120),
          left(regexp_replace(coalesce(p->>'cep', ''), '\D', '', 'g'), 8), left(p->>'logradouro', 160), left(p->>'numero', 20), left(p->>'complemento', 80),
          left(p->>'bairro', 80), left(p->>'cidade', 80), left(upper(p->>'uf'), 2), left(p->>'avatar', 60),
          left(p->>'emergencia_nome', 120), left(p->>'emergencia_telefone', 30), left(p->>'emergencia_parentesco', 40), 'pendente', 'formulario', now(),
          l.equipe_id, case when l.equipe_id is not null then (select id from setores where por_equipe and ativo order by ordem limit 1) end)
  returning id into novo;
  update admissao_links set usado_em = now(), funcionario_id = novo where id = l.id;
  if l.candidato_id is not null then
    insert into candidato_eventos (candidato_id, tipo, texto, autor_nome) values (l.candidato_id, 'comentario', 'Formulário de admissão enviado pela pessoa', 'Sistema');
  end if;
  return true;
end $$;
grant execute on function public.enviar_admissao(text, jsonb) to anon, authenticated;
