-- Ocorrências: suporte e diretoria excluem; o head exclui as que ele mesmo registrou (o STO já tem tudo).
drop policy if exists oc_apagar on public.ocorrencias;
create policy oc_apagar on public.ocorrencias for delete to authenticated
  using (public.meu_perfil() in ('suporte', 'diretoria') or (public.meu_perfil() = 'lider' and criado_por = auth.uid()));
grant delete on public.ocorrencias to authenticated;
