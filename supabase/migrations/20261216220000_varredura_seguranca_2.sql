-- VORA STO · Segunda varredura de segurança (16/12/26).
-- 1) promo_upsert é interna (usada só pelo cálculo das promoções), mas qualquer login podia chamá-la e criar
--    uma promoção validada com qualquer valor para si. Agora só o próprio banco a usa.
-- 2) Funções auxiliares internas deixam de ser chamáveis pelo navegador (não são usadas pela tela nem por regras de acesso).
-- 3) Edições não podem trocar o "dono" do registro (chamados, pedidos de ligação, pastas de documentos, respostas do treinamento).
-- 4) chamado_nivel com search_path fixo.
revoke execute on function public.promo_upsert(uuid, uuid, uuid, text, date, numeric, integer, jsonb, text, date, text) from public, anon, authenticated;
revoke execute on function public.minutos_atraso(uuid, date, timestamptz) from public, anon, authenticated;
revoke execute on function public.achar_agente(text) from public, anon, authenticated;
revoke execute on function public.achar_agente_da_ficha(text, text) from public, anon, authenticated;
revoke execute on function public.achar_conta_da_ficha(text, text) from public, anon, authenticated;
revoke execute on function public.achar_equipe(text) from public, anon, authenticated;
revoke execute on function public.novo_codigo_colaborador(text) from public, anon, authenticated;

alter function public.chamado_nivel(text, text) set search_path = public;

drop policy if exists ch_atualizar on public.chamados;
create policy ch_atualizar on public.chamados for update to authenticated
  using (aberto_por = auth.uid() or public.atende_chamados())
  with check (aberto_por = auth.uid() or public.atende_chamados());

drop policy if exists lpd_responder on public.ligacao_pedidos;
create policy lpd_responder on public.ligacao_pedidos for update to authenticated
  using (public.responde_pedido_ligacao(agente_id)) with check (public.responde_pedido_ligacao(agente_id));

drop policy if exists dp_editar on public.doc_pastas;
create policy dp_editar on public.doc_pastas for update to authenticated
  using (public.doc_edita(id)) with check (public.doc_edita(id));

drop policy if exists tr_criar on public.treino_respostas;
create policy tr_criar on public.treino_respostas for insert to authenticated
  with check (perfil_id = auth.uid() or perfil_id is null);
