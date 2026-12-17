-- Status do T.I. (disponível, em demanda externa, atendendo urgência...): o T.I. define, todos veem em Chamados.
drop policy if exists cfg_ti_status_ler on public.configuracoes;
create policy cfg_ti_status_ler on public.configuracoes for select to authenticated using (chave = 'ti_status');
drop policy if exists cfg_ti_status_gravar on public.configuracoes;
create policy cfg_ti_status_gravar on public.configuracoes for all to authenticated
  using (chave = 'ti_status' and public.meu_perfil() = 'ti') with check (chave = 'ti_status' and public.meu_perfil() = 'ti');
insert into public.configuracoes (chave, valor) values ('ti_status', '{"status": "disponivel"}'::jsonb) on conflict (chave) do nothing;
