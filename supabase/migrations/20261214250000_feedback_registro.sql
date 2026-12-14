-- Feedbacks: o head e o closer registram o feedback no formato simples (título, tópicos, já aplicado ou data
-- a aplicar, e a quem fica atribuído). O card completo (ideia central, pontos positivos…) continua só do STO.
drop policy if exists lider_registra on public.feedbacks;
drop policy if exists closer_registra on public.feedbacks;
drop policy if exists lider_closer_registra on public.feedbacks;
create policy lider_closer_registra on public.feedbacks for insert to authenticated
  with check (
    public.meu_perfil() in ('lider', 'closer')
    and public.pode_ver_agente(agente_id)
    and conteudo->>'modelo' = 'registro'
    and status in ('aplicado', 'pendente')
    and (atribuido_a = 'sto' or atribuido_a like 'lid:%' or atribuido_a like 'clo:%')
    and criado_por = auth.uid());
