/* Conexão com o Supabase. URL e chave são PÚBLICAS: quem protege os dados são o login e as regras de acesso (RLS). */
import { createClient } from '@supabase/supabase-js';
import { demoAtivo, demoFetch } from './demo.js';

/* Cadastros que quase não mudam (agentes, equipes, configurações...) ficam guardados no navegador por 2 minutos.
   A mesma consulta (mesma pessoa, mesmo filtro) não vai ao servidor de novo nesse tempo; qualquer gravação
   numa dessas tabelas apaga o que estava guardado dela. Menos pedidos = menos memória no servidor. */
const CACHE_TAB = ['agentes', 'equipes', 'liderancas', 'configuracoes', 'habilidades', 'setores', 'agente_nomes', 'perfil_nomes', 'fin_categorias', 'erros_catalogo', 'dias_uteis_mes', 'promocoes'];
const CACHE_MS = 120e3, GUARDA = new Map();
const tabelaDe = (u) => { const m = /\/rest\/v1\/([a-z_]+)(?:\?|$)/.exec(u); return m ? m[1] : null; };
async function fetchComCache(input, init = {}) {
  const url = typeof input === 'string' ? input : input.url, met = (init.method || (typeof input === 'string' ? 'GET' : input.method) || 'GET').toUpperCase();
  const tab = tabelaDe(url);
  if (!tab || !CACHE_TAB.includes(tab)) return fetch(input, init);
  if (met !== 'GET' && met !== 'HEAD') { for (const k of GUARDA.keys()) if (k.includes('/rest/v1/' + tab)) GUARDA.delete(k); return fetch(input, init); }
  const h = new Headers(init.headers || {}), chave = met + ' ' + url + ' ' + (h.get('Authorization') || '') + ' ' + (h.get('Accept') || '') + ' ' + (h.get('Prefer') || '') + ' ' + (h.get('Range') || '');
  const g = GUARDA.get(chave);
  if (g && Date.now() - g.em < CACHE_MS) return new Response(g.corpo, { status: g.status, headers: g.headers });
  const r = await fetch(input, init);
  if (r.ok) { const corpo = met === 'HEAD' ? null : await r.clone().text(); GUARDA.set(chave, { em: Date.now(), corpo, status: r.status, headers: [...r.headers.entries()] }); }
  return r;
}
export const esquecerCache = () => GUARDA.clear();

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
export const configurado = !!(SUPABASE_URL && SUPABASE_KEY);

// Modo demonstração (só o STO entra): cliente separado, sem guardar sessão e com o banco simulado no navegador
const DEMO = demoAtivo();
export const sb = configurado
  ? DEMO
    ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'sto-demo' }, global: { fetch: demoFetch } })
    : createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true }, global: { fetch: fetchComCache } })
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
  admin: { nome: 'Administradora', rotas: ['resultados', 'ranking', 'head', 'painel', 'produtividade', 'boletos', 'sac', 'importacoes', 'feedbacks', 'habilidades', 'qualidade', 'alertas', 'relatorios', 'configuracoes', 'agente', 'equipes', 'ligacoes', 'tarefas', 'promocoes', 'recrutamento', 'ponto', 'class', 'documentos', 'feed', 'pesquisas', 'folhaequipe'] },
  lider: { nome: 'Head', rotas: ['resultados', 'ranking', 'pote', 'head', 'painel', 'produtividade', 'boletos', 'sac', 'feedbacks', 'habilidades', 'qualidade', 'relatorios', 'agente', 'equipes', 'ligacoes', 'tarefas', 'recrutamento', 'funcionarios', 'pontogestao', 'class', 'documentos', 'chamados', 'feed', 'pesquisas', 'folhaequipe'] },
  diretoria: { nome: 'Diretoria', rotas: ['resultados', 'ranking', 'financeiro', 'caixa', 'folha', 'confirmacao', 'promocoes', 'painel', 'produtividade', 'boletos', 'sac', 'feedbacks', 'habilidades', 'qualidade', 'relatorios', 'agente', 'equipes', 'tarefas', 'recrutamento', 'funcionarios', 'inventario', 'pontogestao', 'class', 'documentos', 'chamados', 'ligacoes', 'seguranca', 'acessosdir', 'feed', 'pesquisas', 'folhaequipe'] },
  agente: { nome: 'Agente', rotas: ['eu', 'ponto', 'minhaequipe', 'minhaprod', 'boletos', 'sac', 'tarefas', 'meusfeedbacks', 'minhasocorrencias', 'ligacoes', 'class', 'chamados', 'feed', 'pesquisas'] },
  financeiro: { nome: 'Financeiro', rotas: ['financeiro', 'caixa', 'folha', 'confirmacao', 'promocoes', 'funcionarios', 'resultados', 'inventario', 'tiacessos', 'tarefas', 'recrutamento', 'documentos', 'chamados', 'feed'] },
  suporte: { nome: 'Suporte', rotas: ['painel', 'ponto', 'pontogestao', 'resultados', 'boletos', 'sac', 'promocoes', 'qualidade', 'tarefas', 'recrutamento', 'funcionarios', 'inventario', 'documentos', 'chamados', 'feed'] },
  candidato: { nome: 'Candidato em treinamento', rotas: ['treinamento'] },
  ti: { nome: 'T.I.', rotas: ['chamados', 'tiacessos', 'inventario', 'ocorti', 'tarefas', 'documentos', 'feed'] },
  closer: { nome: 'Closer', rotas: ['resultados', 'minhaequipe', 'ranking', 'head', 'painel', 'produtividade', 'boletos', 'sac', 'feedbacks', 'habilidades', 'agente', 'equipes', 'tarefas', 'recrutamento', 'minhasocorrencias', 'ponto', 'documentos', 'class', 'chamados', 'feed', 'pesquisas', 'ligacoes'] },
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
