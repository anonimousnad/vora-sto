-- VORA STO · feedbacks e solicitações atribuídos a STO, liderança ou closer
-- atribuido_a: 'sto' | 'lid:<id da liderança>' | 'clo:<id do agente closer>'
alter table public.feedbacks add column if not exists atribuido_a text not null default 'sto';
alter table public.solicitacoes add column if not exists prazo date;

create or replace function public.minha_atribuicao() returns text
language sql stable security definer set search_path = public as $$
  select case p.perfil when 'lider' then 'lid:' || p.lideranca_id when 'closer' then 'clo:' || p.agente_id else null end
  from public.perfis p where p.id = auth.uid() and p.ativo
$$;

-- Feedbacks: closer vê os aplicados e os atribuídos a ele; quem está atribuído confirma a aplicação
drop policy if exists escopo on public.feedbacks;
drop policy if exists responsavel_aplica on public.feedbacks;
create policy escopo on public.feedbacks for select to authenticated using (
  public.pode_ver_agente(agente_id) and (
    public.meu_perfil() in ('lider','diretoria')
    or (public.meu_perfil() = 'closer' and (status = 'aplicado' or atribuido_a = public.minha_atribuicao()))
  ));
create policy atribuido_aplica on public.feedbacks for update to authenticated
  using (atribuido_a = public.minha_atribuicao())
  with check (atribuido_a = public.minha_atribuicao());
-- Liderança registra o feedback que ela mesma aplicou
create policy lider_registra on public.feedbacks for insert to authenticated
  with check (public.meu_perfil() = 'lider' and atribuido_a = public.minha_atribuicao()
              and status = 'aplicado' and public.pode_ver_agente(agente_id));

-- Solicitações: 'sto' (administradora) ou 'lid:<id>' (liderança)
drop policy if exists envolvidos on public.solicitacoes;
drop policy if exists responder on public.solicitacoes;
create policy envolvidos on public.solicitacoes for select to authenticated
  using (de = auth.uid() or para = public.minha_atribuicao() or (public.meu_perfil() = 'diretoria'));
create policy responder on public.solicitacoes for update to authenticated
  using (para = public.minha_atribuicao()) with check (para = public.minha_atribuicao());

-- Áudios: closer não ouve; líder ouve da própria equipe (já existente); diretoria ouve todos
create policy audios_diretoria on storage.objects for select to authenticated
  using (bucket_id = 'audios' and public.meu_perfil() = 'diretoria');
