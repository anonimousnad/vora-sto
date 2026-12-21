-- Áudios de ligações: a regra do arquivo consultava a tabela de ligações com as permissões de quem pede,
-- e o head/diretoria não enxerga as linhas da biblioteca compartilhada do STO → não conseguia ouvir nem baixar.
-- Agora a conferência é feita por uma função do servidor, com as mesmas regras de antes.
create or replace function public.ligacao_arquivo_ve(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from ligacoes l where l.arquivo = p_name and (
      (l.para = auth.uid() and public.ligacao_visivel(l.para, l.criado_em))
   or (l.de = auth.uid() and l.para is null)
   or (l.para is null and l.pasta_id is not null and public.ve_pasta_compartilhada(l.pasta_id)))) $$;
revoke all on function public.ligacao_arquivo_ve(text) from public, anon;
grant execute on function public.ligacao_arquivo_ve(text) to authenticated;

drop policy if exists ligacoes_arq_ver on storage.objects;
create policy ligacoes_arq_ver on storage.objects for select to authenticated
  using (bucket_id = 'ligacoes' and ((storage.foldername(name))[1] = auth.uid()::text or public.ligacao_arquivo_ve(name)));
