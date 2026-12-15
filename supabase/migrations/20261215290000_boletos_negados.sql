-- VORA STO · Boletos e negados (carência de clientes)
-- · O agente (ou closer) registra o cliente para quem gerou boleto ou passou um negado: nome, e-mail, tipo e data.
-- · A carência vale até o fim do 7º dia depois da data (ex.: 15/12 → até 22/12, 23:59). Depois, qualquer um pode ativar.
-- · Lista centralizada com busca para a operação. Para agentes e closers, o e-mail dos clientes dos outros aparece parcial.
-- · Se alguém ativar um cliente em carência, o suporte confirma o cliente como ativo e escolhe a conta: ela passa
--   para o agente responsável (produtividade, ranking, metas e promoções) e continua com ele nas próximas importações.

create table if not exists public.boletos_negados (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('boleto', 'negado')),
  cliente_nome text not null,
  cliente_email text not null,
  gerado_em date not null,
  ate date generated always as (gerado_em + 7) stored,
  agente_id uuid not null references public.agentes(id),
  perfil_id uuid references public.perfis(id) on delete set null,
  obs text,
  situacao text not null default 'aberto' check (situacao in ('aberto', 'ativado', 'cancelado')),
  -- confirmação do suporte (cliente ativado por outra pessoa durante a carência)
  ativado_por text,                       -- nome do agente que ativou (como veio da planilha)
  conta_aba text, conta_data date, conta_agente_nome text, conta_fat numeric, conta_hora time,
  confirmado_por uuid references public.perfis(id) on delete set null,
  confirmado_em timestamptz,
  criado_em timestamptz not null default now()
);
create index if not exists bn_email on public.boletos_negados (lower(cliente_email));
create index if not exists bn_conta on public.boletos_negados (conta_aba, conta_data) where situacao = 'ativado';

create or replace function public.ve_boletos() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('agente', 'closer', 'lider', 'admin', 'diretoria', 'suporte'), false) $$;
create or replace function public.gere_boletos() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('admin', 'suporte'), false) $$;
revoke all on function public.ve_boletos() from public, anon;
revoke all on function public.gere_boletos() from public, anon;
grant execute on function public.ve_boletos() to authenticated;
grant execute on function public.gere_boletos() to authenticated;

alter table public.boletos_negados enable row level security;
-- leitura direta (com e-mail completo): o próprio registro, gestores e suporte. Agentes e closers usam boletos_lista().
drop policy if exists bn_ver on public.boletos_negados;
create policy bn_ver on public.boletos_negados for select to authenticated
  using (perfil_id = auth.uid() or public.gere_boletos() or coalesce(public.meu_perfil() in ('lider', 'diretoria'), false));
drop policy if exists bn_ger on public.boletos_negados;
create policy bn_ger on public.boletos_negados for update to authenticated using (public.gere_boletos()) with check (public.gere_boletos());
drop policy if exists bn_apagar on public.boletos_negados;
create policy bn_apagar on public.boletos_negados for delete to authenticated using (public.gere_boletos());
grant select, update, delete on public.boletos_negados to authenticated;

-- e-mail parcial: mari***@gmail.com
create or replace function public.email_parcial(e text) returns text language sql immutable set search_path = public as $$
  select case when position('@' in coalesce(e, '')) > 1 then left(split_part(e, '@', 1), least(4, greatest(1, length(split_part(e, '@', 1)) - 1))) || '***@' || split_part(e, '@', 2) else '***' end $$;

-- lista para toda a operação (com busca)
create or replace function public.boletos_lista(p_busca text default null)
returns table (id uuid, tipo text, cliente_nome text, cliente_email text, gerado_em date, ate date, situacao text, em_carencia boolean,
               responsavel text, equipe text, meu boolean, obs text, ativado_por text, conta_data date, criado_em timestamptz)
language sql stable security definer set search_path = public as $$
  select b.id, b.tipo, b.cliente_nome,
         case when b.perfil_id = auth.uid() or public.gere_boletos() or public.meu_perfil() in ('lider', 'diretoria') then b.cliente_email else public.email_parcial(b.cliente_email) end,
         b.gerado_em, b.ate, b.situacao,
         b.situacao = 'aberto' and (now() at time zone 'America/Sao_Paulo')::date <= b.ate,
         a.nome, e.nome, b.perfil_id = auth.uid(),
         case when b.perfil_id = auth.uid() or public.gere_boletos() or public.meu_perfil() in ('lider', 'diretoria') then b.obs end,
         b.ativado_por, b.conta_data, b.criado_em
    from boletos_negados b join agentes a on a.id = b.agente_id left join equipes e on e.id = a.equipe_id
   where public.ve_boletos() and b.situacao <> 'cancelado'
     and (coalesce(trim(p_busca), '') = ''
          or public.nome_chave(b.cliente_nome) like '%' || public.nome_chave(p_busca) || '%'
          or lower(b.cliente_email) like '%' || lower(trim(p_busca)) || '%')
   order by (b.situacao = 'aberto' and (now() at time zone 'America/Sao_Paulo')::date <= b.ate) desc, b.gerado_em desc, b.criado_em desc
   limit 500
$$;
revoke all on function public.boletos_lista(text) from public, anon;
grant execute on function public.boletos_lista(text) to authenticated;

-- registrar (agente ou closer, sempre em nome próprio)
create or replace function public.registrar_boleto(p_tipo text, p_nome text, p_email text, p_data date, p_obs text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare ag uuid := public.meu_agente(); hoje date := (now() at time zone 'America/Sao_Paulo')::date; em text := lower(trim(coalesce(p_email, ''))); x record; novo uuid;
begin
  if public.meu_perfil() not in ('agente', 'closer') or ag is null then raise exception 'Só agentes e closers registram boletos e negados.'; end if;
  if p_tipo not in ('boleto', 'negado') then raise exception 'Tipo inválido.'; end if;
  if length(trim(coalesce(p_nome, ''))) < 5 or position(' ' in trim(p_nome)) = 0 then raise exception 'Informe o nome completo do cliente.'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail do cliente inválido.'; end if;
  if p_data is null or p_data > hoje or p_data < hoje - 7 then raise exception 'A data precisa ser de hoje ou dos últimos 7 dias.'; end if;
  select b.ate, a.nome into x from boletos_negados b join agentes a on a.id = b.agente_id
   where lower(b.cliente_email) = em and b.situacao = 'aberto' and b.ate >= hoje order by b.ate desc limit 1;
  if found then raise exception 'Este cliente já está em carência com % até %.', x.nome, to_char(x.ate, 'DD/MM'); end if;
  insert into boletos_negados (tipo, cliente_nome, cliente_email, gerado_em, agente_id, perfil_id, obs)
  values (p_tipo, trim(p_nome), em, p_data, ag, auth.uid(), nullif(trim(coalesce(p_obs, '')), '')) returning id into novo;
  return novo;
end $$;
revoke all on function public.registrar_boleto(text, text, text, date, text) from public, anon;
grant execute on function public.registrar_boleto(text, text, text, date, text) to authenticated;

-- o próprio agente cancela um registro feito por engano (enquanto aberto)
create or replace function public.cancelar_boleto(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update boletos_negados set situacao = 'cancelado' where id = p_id and situacao = 'aberto' and (perfil_id = auth.uid() or public.gere_boletos());
  if not found then raise exception 'Registro não encontrado ou já tratado.'; end if;
end $$;
revoke all on function public.cancelar_boleto(uuid) from public, anon;
grant execute on function public.cancelar_boleto(uuid) to authenticated;

-- contas que podem ter sido o cliente (suporte escolhe): de outros agentes, entre a data do boleto e o fim da carência
create or replace function public.boleto_contas_possiveis(p_id uuid)
returns table (conta_id uuid, data date, hora time, agente text, equipe text, faturamento numeric, marca text, potencial text)
language sql stable security definer set search_path = public as $$
  select rc.id, rc.data, rc.hora, rc.agente_nome, rc.equipe_nome, rc.faturamento, rc.marca, rc.potencial
    from boletos_negados b join resultados_contas rc on rc.data between b.gerado_em and b.ate and rc.agente_id is distinct from b.agente_id
   where b.id = p_id and public.gere_boletos()
   order by rc.data, rc.hora nulls last, rc.linha
$$;
revoke all on function public.boleto_contas_possiveis(uuid) from public, anon;
grant execute on function public.boleto_contas_possiveis(uuid) to authenticated;

-- aplica a transferência numa linha de conta (na confirmação e em toda importação da planilha)
create or replace function public.conta_transferida() returns trigger language plpgsql security definer set search_path = public as $$
declare b record;
begin
  select bn.agente_id, a.nome, a.equipe_id, e.nome eq into b
    from boletos_negados bn join agentes a on a.id = bn.agente_id left join equipes e on e.id = a.equipe_id
   where bn.situacao = 'ativado' and bn.conta_aba = new.aba and bn.conta_data = new.data
     and public.nome_chave(bn.conta_agente_nome) = public.nome_chave(new.agente_nome)
     and bn.conta_fat is not distinct from new.faturamento and bn.conta_hora is not distinct from new.hora
   order by bn.confirmado_em limit 1;
  if found then
    new.agente_id := b.agente_id; new.agente_nome := b.nome;
    if b.equipe_id is not null then new.equipe_id := b.equipe_id; new.equipe_nome := b.eq; end if;
  end if;
  return new;
end $$;
drop trigger if exists conta_transferida on public.resultados_contas;
create trigger conta_transferida before insert on public.resultados_contas for each row execute function public.conta_transferida();

-- suporte confirma: o cliente foi ativado por outra pessoa e a conta vai para o responsável
create or replace function public.confirmar_ativacao(p_id uuid, p_conta uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b boletos_negados; c resultados_contas; a agentes; eq text;
begin
  if not public.gere_boletos() then raise exception 'Só o suporte ou o STO confirmam.'; end if;
  select * into b from boletos_negados where id = p_id for update;
  if not found or b.situacao <> 'aberto' then raise exception 'Registro não encontrado ou já tratado.'; end if;
  select * into c from resultados_contas where id = p_conta;
  if not found then raise exception 'Conta não encontrada.'; end if;
  if c.data < b.gerado_em or c.data > b.ate then raise exception 'A conta é de %, fora da carência (% a %).', to_char(c.data, 'DD/MM'), to_char(b.gerado_em, 'DD/MM'), to_char(b.ate, 'DD/MM'); end if;
  if c.agente_id = b.agente_id then raise exception 'Essa conta já é do agente responsável.'; end if;
  update boletos_negados set situacao = 'ativado', ativado_por = c.agente_nome, conta_aba = c.aba, conta_data = c.data,
         conta_agente_nome = c.agente_nome, conta_fat = c.faturamento, conta_hora = c.hora, confirmado_por = auth.uid(), confirmado_em = now()
   where id = p_id;
  select * into a from agentes where id = b.agente_id;
  select nome into eq from equipes where id = a.equipe_id;
  update resultados_contas set agente_id = a.id, agente_nome = a.nome, equipe_id = coalesce(a.equipe_id, equipe_id), equipe_nome = coalesce(eq, equipe_nome)
   where id = p_conta;
  perform public.gerar_promocoes(date_trunc('month', c.data)::date);
end $$;
revoke all on function public.confirmar_ativacao(uuid, uuid) from public, anon;
grant execute on function public.confirmar_ativacao(uuid, uuid) to authenticated;
