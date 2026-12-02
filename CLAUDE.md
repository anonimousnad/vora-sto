# VORA STO — regras do repositório

Repositório **público**. O código pode ser lido por qualquer pessoa; os dados não.

## Nunca commitar
- Dados reais: nomes de agentes, líderes, clientes, ramais, CSVs de telefonia, planilhas, feedbacks, ocorrências, regulamento interno.
- Segredos: service_role key, senha do banco, access token, `.env`.
- Seeds com dados (`seed*.sql`) ficam fora do repo e são executados no SQL Editor do Supabase.

## Arquitetura
- Front: Vite + JavaScript (sem framework), publicado no GitHub Pages pelo workflow `site.yml`.
- Banco: Supabase. Estrutura em `supabase/migrations`; proteção por RLS (perfis: admin, lider, diretoria, closer).
- Login por nome: o e-mail interno é derivado do nome (`loginDe` em `src/sb.js` e na função `aceitar-convite` — manter iguais).
- Contas só nascem por link de primeiro acesso (`criar_convite`), com o perfil gravado no servidor.
- URL e chave anon do Supabase são públicas e entram como variáveis do GitHub Actions.

## Escopo por perfil
- admin: tudo.
- lider: própria equipe em fichas, feedbacks, qualidade e habilidades; produtividade e resultados de todos.
- diretoria: leitura de todos os módulos + Lideranças.
- closer: agentes do escopo (uma equipe ou geral); feedbacks só aplicados ou atribuídos a ele; habilidades sim; qualidade não.
