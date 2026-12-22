-- Ponto: o head decide a própria correção de batida (como o suporte); fica registrado quem decidiu.
do $d$ declare f text := pg_get_functiondef('public.decidir_correcao'::regproc); begin
  f := replace(f, $q$if s.perfil_id = auth.uid() and coalesce(public.meu_perfil(), '') <> 'suporte' then$q$, $q$if s.perfil_id = auth.uid() and coalesce(public.meu_perfil(), '') not in ('suporte', 'lider') then$q$);
  f := replace(f, $q$if not (public.gere_ponto() or public.meu_perfil() = 'diretoria' or public.ponto_da_equipe(s.perfil_id)) then$q$, $q$if not (public.gere_ponto() or public.meu_perfil() = 'diretoria' or public.ponto_da_equipe(s.perfil_id) or (s.perfil_id = auth.uid() and public.meu_perfil() = 'lider')) then$q$);
  execute f;
end $d$;
