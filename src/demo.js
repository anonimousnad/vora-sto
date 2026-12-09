/* Modo demonstração (temporário, só para o STO conferir as telas de cada perfil).
   Tudo roda no navegador com DADOS FICTÍCIOS (src/demo/dados.json): nenhuma chamada vai ao banco real
   e a sessão real do STO fica intacta. Sair do modo recarrega a página com a conta normal. */

export const PERFIS_DEMO = [
  ['lider', 'Head (equipe ALFA)'], ['diretoria', 'Diretoria'], ['closer', 'Closer'], ['agente', 'Agente'],
  ['suporte', 'Suporte'], ['financeiro', 'Financeiro'],
];
export const demoAtivo = () => { try { return sessionStorage.getItem('sto.demo') || ''; } catch { return ''; } };
export function entrarDemo(perfil) { Object.keys(sessionStorage).filter((x) => x.startsWith('sto.ui.') || x === 'sto.ficha').forEach((x) => sessionStorage.removeItem(x)); sessionStorage.setItem('sto.demo', perfil); location.hash = ''; location.reload(); }
export function sairDemo() { Object.keys(sessionStorage).filter((x) => x.startsWith('sto.ui.') || x === 'sto.ficha').forEach((x) => sessionStorage.removeItem(x)); sessionStorage.removeItem('sto.demo'); location.hash = ''; location.reload(); }

let DB = null, POTE = null;
const UID = '00000000-0000-0000-0000-00000000d3e0';
async function base() {
  if (DB) return DB;
  const m = await import('./demo/dados.json');
  const d = JSON.parse(JSON.stringify(m.default || m));
  DB = d.tabelas; POTE = d.pote;
  const p = demoAtivo();
  DB.perfis = [{ id: UID, nome: 'Demonstração', login: 'demo', perfil: p, ativo: true, reserva: false,
    lideranca_id: p === 'lider' ? 'L1' : null, agente_id: p === 'agente' ? 'a0' : p === 'closer' ? 'c1' : null }];
  if (p === 'lider') DB.funcionarios = (DB.funcionarios || []).filter((f) => f.equipe_id === 'tit');
  return DB;
}
const tab = (n) => (DB[n] ??= []);

/* ---- filtros do PostgREST usados pelo sistema ---- */
const valor = (v) => { try { return decodeURIComponent(v); } catch { return v; } };
function casa(row, filtros) {
  for (const [k, op, raw] of filtros) {
    const x = row[k], v = valor(raw), sx = x == null ? null : String(x);
    const ok = {
      eq: () => sx != null && (sx === v || sx.toLowerCase() === v.toLowerCase()),
      neq: () => sx !== v,
      gt: () => sx != null && sx > v, gte: () => sx != null && sx >= v,
      lt: () => sx != null && sx < v, lte: () => sx != null && sx <= v,
      in: () => v.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/^"|"$/g, '')).includes(sx),
      is: () => (v === 'null' ? x == null : String(x) === v),
      'not.is': () => (v === 'null' ? x != null : String(x) !== v),
      'not.eq': () => sx !== v,
      'not.in': () => !v.replace(/^\(|\)$/g, '').split(',').includes(sx),
      like: () => sx != null && new RegExp('^' + v.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/%/g, '.*') + '$').test(sx),
      ilike: () => sx != null && new RegExp('^' + v.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/%/g, '.*') + '$', 'i').test(sx),
      cs: () => { try { const need = v.startsWith('{') ? v.slice(1, -1).split(',').filter(Boolean) : JSON.parse(v); const arr = Array.isArray(x) ? x.map(String) : []; return [].concat(need).every((n) => arr.includes(String(n))); } catch { return true; } },
    }[op];
    if (ok && !ok()) return false;
  }
  return true;
}
const EMB = {
  agente_ramais: () => [], agente_nomes: () => [],
  promocoes: (r) => { const p = tab('promocoes').find((x) => x.id === r.promocao_id); return p ? { nome: p.nome, tipo: p.tipo } : null; },
  erros_catalogo: (r) => { const e = tab('erros_catalogo').find((x) => String(x.id) === String(r.erro_id)); return e ? { curto: e.curto } : null; },
};
function lerQuery(qs) {
  const filtros = []; let order = null, limit = null, offset = 0, sel = '*', onConflict = null;
  for (const [k, v] of qs) {
    if (k === 'select') sel = v; else if (k === 'order') order = v; else if (k === 'limit') limit = +v; else if (k === 'offset') offset = +v;
    else if (k === 'on_conflict') onConflict = v; else if (k === 'columns') continue;
    else if (k === 'or' || k === 'and') continue;
    else { let op, val; if (v.startsWith('not.')) { const r = v.slice(4); op = 'not.' + r.split('.')[0]; val = r.slice(r.indexOf('.') + 1); } else { op = v.split('.')[0]; val = v.slice(v.indexOf('.') + 1); } filtros.push([k, op, val]); }
  }
  return { filtros, order, limit, offset, sel, onConflict };
}
const resp = (corpo, st = 200, extra = {}) => new Response(corpo === undefined ? null : JSON.stringify(corpo), { status: st, headers: { 'Content-Type': 'application/json', ...extra } });

/* ---- funções (rpc) ---- */
function rpc(nome, b) {
  const p = demoAtivo();
  switch (nome) {
    case 'pote_semana': { const j = JSON.parse(JSON.stringify(POTE)); if (p === 'agente') { delete j.agentes; delete j.agente_time; delete j.agente_escritorio; j.minha_equipe = 'tit'; } return j; }
    case 'resumo_equipe': { const m = (b.p_mes || '').slice(0, 7), c = tab('resultados_contas').filter((r) => r.equipe_id === 'tit' && r.data?.startsWith(m)); return { equipe: 'ALFA', mes: b.p_mes, meta: 46, contas: c.length, faturamento: c.reduce((s, r) => s + (+r.faturamento || 0), 0), ticket: c.length ? Math.round(c.reduce((s, r) => s + (+r.faturamento || 0), 0) / c.length) : 0, top: { nome: 'Bianca Prado', contas: 4, faturamento: 2900 } }; }
    case 'meu_aniversario': return { aniversario: p === 'agente', nome: 'Bianca' };
    case 'vendas_hoje': return { total: 0, faturamento: 0, ultimas: [] };
    case 'ligacoes_novas': return 0;
    case 'inv_colaboradores': return tab('agentes').filter((a) => a.ativo && a.codigo).map((a) => ({ codigo: a.codigo, nome: a.nome, equipe: tab('equipes').find((e) => e.id === (a.equipe_id || a.escopo_equipe_id))?.nome || 'Geral', funcao: a.papel === 'closer' ? 'Closer' : 'Agente' })).sort((x, y) => x.codigo.localeCompare(y.codigo)).concat([
      { codigo: 'STO-001', nome: 'Demonstração STO', equipe: '—', funcao: 'STO' }, { codigo: 'DIR-001', nome: 'Demonstração Diretoria', equipe: '—', funcao: 'Diretoria' },
      { codigo: 'FIN-001', nome: 'Demonstração Financeiro', equipe: '—', funcao: 'Financeiro' }, { codigo: 'SUP-001', nome: 'Demonstração Suporte', equipe: '—', funcao: 'Suporte' },
      { codigo: 'HD-001', nome: 'Lara', equipe: 'ALFA', funcao: 'Head' }, { codigo: 'HD-002', nome: 'Ivar', equipe: 'BETA', funcao: 'Head' }]);
    case 'ver_admissao': return [{ valido: true, nome_previsto: 'Pessoa de teste' }];
    case 'criar_link_admissao': case 'criar_convite': case 'criar_redefinicao': case 'gerar_chave_planilha': return 'demonstracao' + Math.random().toString(36).slice(2, 10);
    case 'definir_salario': { const f = tab('funcionarios').find((x) => x.id === b.p_id); if (f) f.salario = b.p_valor; return null; }
    case 'decidir_promocao': { const r = tab('promo_registros').find((x) => x.id === b.p_id); if (r) r.status = { validar: 'validada', recusar: 'recusada', reembolso: 'cancelada', manter: 'validada' }[b.p_acao] || r.status; return null; }
    case 'contratar_candidato': { const c = tab('candidatos').find((x) => x.id === b.p_id); const id = 'novo' + Date.now(); if (c) { c.situacao = 'contratado'; c.agente_id = id; } return id; }
    default: return null;
  }
}

export async function demoFetch(entrada, init = {}) {
  await base();
  const url = new URL(typeof entrada === 'string' ? entrada : entrada.url), path = url.pathname, metodo = (init.method || 'GET').toUpperCase();
  const hd = new Headers(init.headers || {});
  const agora = Math.floor(Date.now() / 1000);
  if (path.startsWith('/auth/v1/token')) {
    const pl = btoa(JSON.stringify({ sub: UID, exp: agora + 86400, role: 'authenticated' })).replace(/=+$/, '');
    return resp({ access_token: 'e30.' + pl + '.demo', token_type: 'bearer', expires_in: 86400, expires_at: agora + 86400, refresh_token: 'demo', user: { id: UID, aud: 'authenticated', role: 'authenticated' } });
  }
  if (path.startsWith('/auth/v1/user')) return resp({ id: UID, aud: 'authenticated', role: 'authenticated' });
  if (path.startsWith('/auth/v1/logout')) return new Response(null, { status: 204 });
  if (path.startsWith('/storage/')) return resp({ signedURL: null, message: 'Arquivos não ficam disponíveis no modo demonstração.' }, 400);
  if (path.startsWith('/functions/')) return resp({ error: 'Indisponível no modo demonstração.' }, 400);
  const m = path.match(/\/rest\/v1\/(rpc\/)?(\w+)/);
  if (!m) return resp({});
  const corpo = init.body ? JSON.parse(init.body) : {};
  if (m[1]) return resp(rpc(m[2], corpo));
  const T = tab(m[2]), q = lerQuery(url.searchParams), unico = (hd.get('accept') || '').includes('vnd.pgrst.object'), pref = hd.get('prefer') || '';
  if (metodo === 'GET' || metodo === 'HEAD') {
    let rows = T.filter((r) => casa(r, q.filtros));
    if (q.order) for (const o of q.order.split(',').reverse()) { const [c, d] = o.split('.'); const desc = d === 'desc'; rows = rows.slice().sort((a, b) => { const x = a[c] ?? '', y = b[c] ?? ''; return (x > y ? 1 : x < y ? -1 : 0) * (desc ? -1 : 1); }); }
    const total = rows.length, rg = hd.get('range');
    if (q.limit != null) rows = rows.slice(q.offset, q.offset + q.limit); else if (rg) { const [a, z] = rg.split('-').map(Number); rows = rows.slice(a, z + 1); }
    rows = rows.map((r) => { const o = { ...r }; for (const [k, fn] of Object.entries(EMB)) if (q.sel.includes(k + '(')) o[k] = fn(r); return o; });
    const cr = { 'Content-Range': `0-${Math.max(rows.length - 1, 0)}/${total}` };
    if (metodo === 'HEAD') return new Response(null, { status: 200, headers: cr });
    if (unico) return rows.length ? resp(rows[0], 200, cr) : resp({ code: 'PGRST116', message: 'Nenhum registro' }, 406);
    return resp(rows, 200, cr);
  }
  if (metodo === 'POST') {
    const lista = Array.isArray(corpo) ? corpo : [corpo], feitos = [];
    for (const r0 of lista) {
      const r = { id: crypto.randomUUID(), criado_em: new Date().toISOString(), ...r0 };
      if (m[2] === 'inv_itens' && !r.codigo) r.codigo = r.responsavel ? `${r.prefixo}-${r.responsavel}` : `${r.prefixo}-${String(T.filter((x) => /^[A-Z]+-\d+$/.test(x.codigo || '') && x.codigo.startsWith(r.prefixo + '-')).length + 1).padStart(4, '0')}`;
      const chave = q.onConflict ? q.onConflict.split(',') : pref.includes('resolution') ? ['id'] : null;
      const ex = chave && T.find((x) => chave.every((k) => String(x[k]) === String(r[k])));
      if (ex) { if (!pref.includes('ignore-duplicates')) Object.assign(ex, r0); feitos.push(ex); continue; }
      T.push(r); feitos.push(r);
    }
    return resp(unico ? feitos[0] : feitos, 201);
  }
  if (metodo === 'PATCH') { const rows = T.filter((r) => casa(r, q.filtros)); rows.forEach((r) => { const antes = r.responsavel; Object.assign(r, corpo); if (m[2] === 'inv_itens' && 'responsavel' in corpo && antes !== r.responsavel) r.codigo = r.responsavel ? `${r.prefixo}-${r.responsavel}` : `${r.prefixo}-${String(T.filter((x) => /^[A-Z]+-\d+$/.test(x.codigo || '') && x.codigo.startsWith(r.prefixo + '-')).length + 1).padStart(4, '0')}`; }); return resp(unico ? rows[0] : rows); }
  if (metodo === 'DELETE') { const fica = T.filter((r) => !casa(r, q.filtros)); T.length = 0; T.push(...fica); return resp([]); }
  return resp({});
}
