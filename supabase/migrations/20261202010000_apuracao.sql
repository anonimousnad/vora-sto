-- VORA STO · apuração da produtividade
-- Resultado da conferência por dia (todos os perfis veem os números; nada de cliente aqui)
create table public.apuracao_dia (
  data date primary key,
  conf jsonb not null,              -- {orig, atr, cl, an, sr, js, int}
  apurado_em timestamptz not null default now()
);

-- Pendências da leitura (ramal desconhecido, vínculo de usuário divergente): só a administradora
create table public.apuracao_pendencias (
  data date not null,
  tipo text not null check (tipo in ('ramal','vinculo')),
  chave text not null,
  dados jsonb not null,
  primary key (data, tipo, chave)
);

-- Vínculos usuário × ramal que a administradora justificou (não voltam como pendência)
create table public.vinculos_justificados (
  chave text primary key,           -- "<ramal>|<agente_id ou nome do usuário>"
  motivo text not null,
  por uuid references auth.users(id),
  em timestamptz not null default now()
);

alter table public.apuracao_dia enable row level security;
alter table public.apuracao_pendencias enable row level security;
alter table public.vinculos_justificados enable row level security;

create policy admin_tudo on public.apuracao_dia for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_tudo on public.apuracao_pendencias for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_tudo on public.vinculos_justificados for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy leitura on public.apuracao_dia for select to authenticated using (public.tem_acesso());

-- Cadastro de ramais e nomes alternativos: todos os perfis leem (a tela mostra o ramal do agente)
create policy leitura on public.agente_ramais for select to authenticated using (public.tem_acesso());
create policy leitura on public.agente_nomes for select to authenticated using (public.tem_acesso());

insert into public.configuracoes (chave, valor) values ('min_contato_seg', '0') on conflict (chave) do nothing;
