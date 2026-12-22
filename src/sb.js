/* Conexão com o Supabase. URL e chave são PÚBLICAS: quem protege os dados são o login e as regras de acesso (RLS). */
import { createClient } from '@supabase/supabase-js';
import { demoAtivo, demoFetch } from './demo.js';

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
export const configurado = !!(SUPABASE_URL && SUPABASE_KEY);

// Modo demonstração (só o STO entra): cliente separado, sem guardar sessão e com o banco simulado no navegador
const DEMO = demoAtivo();
export const sb = configurado
  ? DEMO
    ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'sto-demo' }, global: { fetch: demoFetch } })
    : createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

/* Login derivado do nome (mesma regra da função aceitar-convite) */
export const loginDe = (nome) =>
  String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
export const emailDe = (login) => `${login}@usuarios.vora-sto.app`;

/* Regras de senha (iguais às do servidor) */
export const REGRAS = [
  ['num', 'Pelo menos 1 número', (p) => /\d/.test(p)],
  ['esp', 'Pelo menos 1 caractere especial (ex.: ! @ # $ %)', (p) => /[^A-Za-z0-9À-ú\s]/.test(p)],
];

export const PERFIS = {
  admin: { nome: 'Administradora', rotas: ['resultados', 'ranking', 'head', 'painel', 'produtividade', 'boletos', 'sac', 'importacoes', 'feedbacks', 'habilidades', 'qualidade', 'alertas', 'relatorios', 'configuracoes', 'agente', 'equipes', 'ligacoes', 'tarefas', 'promocoes', 'recrutamento', 'ponto', 'class', 'documentos', 'feed', 'pesquisas'] },
  lider: { nome: 'Head', rotas: ['resultados', 'ranking', 'pote', 'head', 'painel', 'produtividade', 'boletos', 'sac', 'feedbacks', 'habilidades', 'qualidade', 'relatorios', 'agente', 'equipes', 'ligacoes', 'tarefas', 'recrutamento', 'funcionarios', 'pontogestao', 'class', 'documentos', 'chamados', 'feed', 'pesquisas'] },
  diretoria: { nome: 'Diretoria', rotas: ['resultados', 'ranking', 'financeiro', 'caixa', 'folha', 'confirmacao', 'promocoes', 'painel', 'produtividade', 'boletos', 'sac', 'feedbacks', 'habilidades', 'qualidade', 'relatorios', 'agente', 'equipes', 'tarefas', 'recrutamento', 'funcionarios', 'inventario', 'pontogestao', 'class', 'documentos', 'chamados', 'ligacoes', 'seguranca', 'acessosdir', 'feed', 'pesquisas'] },
  agente: { nome: 'Agente', rotas: ['eu', 'ponto', 'minhaequipe', 'minhaprod', 'boletos', 'sac', 'tarefas', 'meusfeedbacks', 'minhasocorrencias', 'ligacoes', 'class', 'chamados', 'feed', 'pesquisas'] },
  financeiro: { nome: 'Financeiro', rotas: ['financeiro', 'caixa', 'folha', 'confirmacao', 'promocoes', 'funcionarios', 'resultados', 'inventario', 'tiacessos', 'tarefas', 'recrutamento', 'documentos', 'chamados', 'feed'] },
  suporte: { nome: 'Suporte', rotas: ['painel', 'ponto', 'pontogestao', 'resultados', 'boletos', 'sac', 'promocoes', 'qualidade', 'tarefas', 'recrutamento', 'funcionarios', 'inventario', 'documentos', 'chamados', 'feed'] },
  candidato: { nome: 'Candidato em treinamento', rotas: ['treinamento'] },
  ti: { nome: 'T.I.', rotas: ['chamados', 'tiacessos', 'inventario', 'ocorti', 'tarefas', 'documentos', 'feed'] },
  closer: { nome: 'Closer', rotas: ['resultados', 'minhaequipe', 'ranking', 'head', 'painel', 'produtividade', 'boletos', 'sac', 'feedbacks', 'habilidades', 'agente', 'equipes', 'tarefas', 'recrutamento', 'minhasocorrencias', 'ponto', 'documentos', 'class', 'chamados', 'feed', 'pesquisas'] },
};

/* O Supabase devolve no máximo 1000 linhas por consulta: tudo() busca em páginas e junta.
   Passe uma função que monta a consulta (com ordem estável). Devolve { data, error } como uma consulta comum. */
export async function tudo(q) {
  const data = [];
  for (let i = 0; ; i += 1000) {
    const { data: d, error } = await q().range(i, i + 999);
    if (error) return { data: null, error };
    data.push(...(d || []));
    if (!d || d.length < 1000) return { data, error: null };
  }
}
