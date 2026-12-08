-- VORA STO · Remuneração: o STO não altera o próprio salário e comissão (nem os de heads, closers e agentes).
--   Quem altera salários, percentuais e metas de comissão: diretoria, financeiro e suporte.
--   O STO continua vendo o próprio salário e comissão no Meu perfil (só leitura).

create or replace function public.edita_remuneracao() returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(public.meu_perfil() in ('financeiro', 'diretoria', 'suporte'), false) $$;
grant execute on function public.edita_remuneracao() to authenticated;

-- salário e comissão do STO
drop policy if exists rem_conta_propria on public.remuneracao_conta;
drop policy if exists rem_conta_fin on public.remuneracao_conta;
drop policy if exists rem_conta_ver on public.remuneracao_conta;
create policy rem_conta_ver on public.remuneracao_conta for select to authenticated using (perfil_id = auth.uid() and public.is_admin());
drop policy if exists rem_conta_ger on public.remuneracao_conta;
create policy rem_conta_ger on public.remuneracao_conta for all to authenticated using (public.edita_remuneracao()) with check (public.edita_remuneracao());

-- heads, closers, regra dos agentes e metas dos closers: sai a escrita do STO, entram diretoria e suporte
drop policy if exists rem_admin on public.remuneracao_lideranca;
drop policy if exists rem_ger on public.remuneracao_lideranca;
create policy rem_ger on public.remuneracao_lideranca for all to authenticated using (public.edita_remuneracao()) with check (public.edita_remuneracao());
drop policy if exists remc_admin on public.remuneracao_closer;
drop policy if exists remc_ger on public.remuneracao_closer;
create policy remc_ger on public.remuneracao_closer for all to authenticated using (public.edita_remuneracao()) with check (public.edita_remuneracao());
drop policy if exists rar_admin on public.remuneracao_agente_regra;
drop policy if exists rar_ger on public.remuneracao_agente_regra;
create policy rar_ger on public.remuneracao_agente_regra for all to authenticated using (public.edita_remuneracao()) with check (public.edita_remuneracao());
drop policy if exists metas_admin on public.metas_closer;
drop policy if exists metas_ger on public.metas_closer;
create policy metas_ger on public.metas_closer for all to authenticated using (public.edita_remuneracao()) with check (public.edita_remuneracao());

-- percentuais (head_*, closer_*, referência do agente): diretoria e suporte também
drop policy if exists cfg_rem on public.configuracoes;
create policy cfg_rem on public.configuracoes for all to authenticated
  using (public.edita_remuneracao() and (chave like 'head\_%' or chave like 'closer\_%' or chave = 'meta_individual'))
  with check (public.edita_remuneracao() and (chave like 'head\_%' or chave like 'closer\_%' or chave = 'meta_individual'));

-- histórico das mudanças e o nome da conta do STO (para o formulário de regras)
drop policy if exists log_rem_ger on public.log_remuneracao;
create policy log_rem_ger on public.log_remuneracao for select to authenticated using (public.edita_remuneracao());
drop policy if exists perfis_sto_rem on public.perfis;
create policy perfis_sto_rem on public.perfis for select to authenticated using (public.edita_remuneracao() and perfil = 'admin');
