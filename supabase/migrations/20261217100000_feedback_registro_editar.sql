-- Head e closer podem editar o feedback que eles mesmos registraram (título e texto do registro).
drop policy if exists autor_edita_registro on public.feedbacks;
create policy autor_edita_registro on public.feedbacks for update to authenticated
  using (criado_por = auth.uid() and conteudo ->> 'modelo' = 'registro' and public.meu_perfil() in ('lider', 'closer'))
  with check (criado_por = auth.uid() and conteudo ->> 'modelo' = 'registro' and public.pode_ver_agente(agente_id)
              and status in ('aplicado', 'pendente', 'cancelado'));
