-- VORA STO · Chamados com nível de urgência automático
-- · Para a operação: energia, ou qualquer problema que parou toda a operação (ex.: internet caiu para todos).
-- · Para o agente: fone, VM, internet, computador, carregador, telefonia/discador — quando para uma pessoa.
-- · Demais: sistema, acesso e outros, ou quando ninguém está parado.
-- Quem abre diz o assunto e quem está parado; o nível é calculado no servidor. O T.I. pode reclassificar.

alter table public.chamados add column if not exists alcance text not null default 'pessoa';
alter table public.chamados add column if not exists nivel text not null default 'normal';
alter table public.chamados drop constraint if exists chamados_alcance_check;
alter table public.chamados add constraint chamados_alcance_check check (alcance in ('operacao', 'pessoa', 'ninguem'));
alter table public.chamados drop constraint if exists chamados_nivel_check;
alter table public.chamados add constraint chamados_nivel_check check (nivel in ('operacao', 'agente', 'normal'));
alter table public.chamados drop constraint if exists chamados_categoria_check;
alter table public.chamados add constraint chamados_categoria_check check (categoria in (
  'Internet e rede', 'Energia', 'Fone (headset)', 'Headset e áudio', 'Máquina virtual (VM)', 'Computador', 'Carregador',
  'Telefonia e discador', 'Sistema VORA STO', 'Acesso e senha', 'Outro'));

create or replace function public.chamado_nivel(p_cat text, p_alcance text) returns text
language sql immutable as $$
  select case
    when p_cat = 'Energia' and p_alcance <> 'ninguem' then 'operacao'
    when p_alcance = 'operacao' then 'operacao'
    when p_alcance = 'ninguem' then 'normal'
    when p_cat in ('Internet e rede', 'Energia', 'Fone (headset)', 'Headset e áudio', 'Máquina virtual (VM)', 'Computador', 'Carregador', 'Telefonia e discador') then 'agente'
    else 'normal' end
$$;

create or replace function public.chamado_antes() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.aberto_por := auth.uid(); new.status := 'aberto'; new.atendente := null; new.resposta := null; new.resolvido_em := null;
    select coalesce(nullif(trim(p.avatar), ''), a.nome, l.nome, p.nome) into new.aberto_nome
      from perfis p left join agentes a on a.id = p.agente_id left join liderancas l on l.id = p.lideranca_id where p.id = auth.uid();
    new.nivel := public.chamado_nivel(new.categoria, new.alcance);
    new.prioridade := case new.nivel when 'normal' then 'Normal' else 'Urgente' end;
  else
    new.aberto_por := old.aberto_por; new.aberto_nome := old.aberto_nome; new.criado_em := old.criado_em;
    -- quem abriu só pode cancelar o próprio chamado em aberto
    if not public.atende_chamados() then
      if old.aberto_por <> auth.uid() or old.status <> 'aberto' or new.status <> 'cancelado' then raise exception 'Só o T.I. e o financeiro atualizam chamados.'; end if;
      new.titulo := old.titulo; new.descricao := old.descricao; new.categoria := old.categoria; new.prioridade := old.prioridade;
      new.alcance := old.alcance; new.nivel := old.nivel;
    end if;
    new.prioridade := case new.nivel when 'normal' then 'Normal' else 'Urgente' end;
    if new.status in ('andamento', 'resolvido') and (old.atendente is null or new.status <> old.status) then
      new.atendente := auth.uid();
      select coalesce(nullif(trim(avatar), ''), nome) into new.atendente_nome from perfis where id = auth.uid();
    end if;
    new.resolvido_em := case when new.status = 'resolvido' then coalesce(old.resolvido_em, now()) end;
  end if;
  new.atualizado_em := now();
  return new;
end $$;
drop trigger if exists chamado_antes on public.chamados;
create trigger chamado_antes before insert or update on public.chamados for each row execute function public.chamado_antes();

-- chamados que já existem: classifica pelo assunto (os urgentes antigos contam como parados)
update public.chamados set nivel = public.chamado_nivel(categoria, case when prioridade = 'Baixa' then 'ninguem' else 'pessoa' end)
 where nivel = 'normal' and status in ('aberto', 'andamento');
