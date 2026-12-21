/* Ranking de contas: todos os agentes do maior para o menor, por semana, mês ou período.
   STO e diretoria veem todos (com filtro de equipe); head vê a própria equipe; closer vê o escopo dele. */
import { sb } from '../sb.js';
import { $, esc, fdy, addD, dow, today, MES, nf } from '../ui.js';

const UI = { tp: 'mes', ref: null, de: null, ate: null, eq: '' };
async function todas(q) { const out = []; for (let i = 0; ; i += 1000) { const { data, error } = await q().range(i, i + 999); if (error) throw error; out.push(...(data || [])); if (!data || data.length < 1000) return out; } }
const brl = (v) => (+v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const fimMes = (ref) => { const d = new Date(ref.slice(0, 7) + '-01T12:00:00'); d.setMonth(d.getMonth() + 1); d.setDate(0); return d.toISOString().slice(0, 10); };

function periodo() {
  const ref = UI.ref || today();
  if (UI.tp === 'sem') { const ini = addD(ref, -((dow(ref) + 6) % 7)); return { ini, fim: addD(ini, 6), tit: `Semana de ${fdy(ini)} a ${fdy(addD(ini, 6))}` }; }
  if (UI.tp === 'per') { const ini = UI.de || ref.slice(0, 7) + '-01', fim = UI.ate || ref; return ini <= fim ? { ini, fim, tit: `De ${fdy(ini)} a ${fdy(fim)}` } : { ini: fim, fim: ini, tit: `De ${fdy(fim)} a ${fdy(ini)}` }; }
  const ini = ref.slice(0, 7) + '-01'; return { ini, fim: fimMes(ref), tit: `${MES[+ref.slice(5, 7) - 1]} de ${ref.slice(0, 4)}` };
}

export async function paginaRanking(ctx) {
  const pf = ctx.perfil.perfil;
  // escopo fixo: head = própria equipe; closer = equipe do escopo (ou geral)
  const fixo = pf === 'lider' ? ctx.equipeLider : pf === 'closer' ? ctx.escopo : null;
  if (pf === 'lider' && !fixo) return '<div class="card"><div class="empty">Sua conta de head não está ligada a uma equipe.</div></div>';
  const P = periodo();
  let rc, eqs, ags;
  try {
    [rc, eqs, ags] = await Promise.all([
      todas(() => sb.from('resultados_contas').select('id, agente_id, agente_nome, equipe_id, faturamento, auxiliar_id, data').gte('data', P.ini).lte('data', P.fim).not('agente_id', 'is', null).order('id')),
      sb.from('equipes').select('id, nome').order('ordem').then((r) => r.data || []),
      sb.from('agentes').select('id, nome, papel, equipe_id, ativo').then((r) => r.data || [])]);
  } catch (e) { return `<div class="card">Não foi possível carregar as contas: ${esc(e.message)}</div>`; }
  const eqSel = fixo || UI.eq;
  const AG = new Map(ags.map((a) => [a.id, a])), EQ = new Map(eqs.map((e) => [e.id, e.nome]));
  const linhas = new Map();
  for (const c of rc) {
    if (eqSel && c.equipe_id !== eqSel) continue;
    const l = linhas.get(c.agente_id) || { id: c.agente_id, nome: AG.get(c.agente_id)?.nome || c.agente_nome || '—', eqs: new Map(), contas: 0, fat: 0, aux: 0 };
    l.contas++; l.fat += +c.faturamento || 0; if (c.auxiliar_id) l.aux++;
    l.eqs.set(c.equipe_id, (l.eqs.get(c.equipe_id) || 0) + 1);
    linhas.set(c.agente_id, l);
  }
  const L = [...linhas.values()].sort((a, b) => b.contas - a.contas || b.fat - a.fat || a.nome.localeCompare(b.nome));
  // agentes ativos sem conta no período entram no fim com zero
  ags.filter((a) => a.ativo && a.papel !== 'closer' && !linhas.has(a.id) && (!eqSel || a.equipe_id === eqSel)).sort((a, b) => a.nome.localeCompare(b.nome))
    .forEach((a) => L.push({ id: a.id, nome: a.nome, eqs: new Map([[a.equipe_id, 0]]), contas: 0, fat: 0, aux: 0 }));
  const tot = L.reduce((s, l) => s + l.contas, 0), totF = L.reduce((s, l) => s + l.fat, 0), comConta = L.filter((l) => l.contas).length;
  let pos = 0, ant = null;
  const corpo = L.map((l, i) => {
    if (l.contas !== ant) { pos = i + 1; ant = l.contas; }
    const eqn = [...l.eqs.keys()].map((e) => EQ.get(e) || '').filter(Boolean).join(', ');
    const papel = AG.get(l.id)?.papel === 'closer' ? ' <span class="tag">closer</span>' : '';
    const desl = AG.get(l.id)?.ativo === false;   // desligado: nome em vermelho
    return `<tr class="${l.contas ? '' : 'mut'} ${desl ? 'rkdesl' : ''}"><td class="n"><b>${l.contas ? pos + 'º' : '—'}</b></td><td>${esc(l.nome)}${papel}${desl ? ' <span class="tag co">desligado</span>' : ''}</td>${fixo ? '' : `<td>${esc(eqn)}</td>`}<td class="n"><b>${l.contas}</b></td><td class="n">${l.contas ? brl(l.fat) : '—'}</td><td class="n">${l.contas ? Math.round((l.aux / l.contas) * 100) + '%' : '—'}</td></tr>`;
  }).join('');
  const ref = UI.ref || today();
  const ctrl = `<div class="ctrls"><div class="seg" id="rkseg">${[['sem', 'Semana'], ['mes', 'Mês'], ['per', 'Período']].map(([k, n]) => `<button data-rk="${k}" class="${UI.tp === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    ${UI.tp === 'per' ? `<input type="date" id="rkde" value="${P.ini}" aria-label="De"><span class="sm mut">até</span><input type="date" id="rkate" value="${P.fim}" aria-label="Até">` : `<input type="${UI.tp === 'mes' ? 'month' : 'date'}" id="rkref" value="${UI.tp === 'mes' ? ref.slice(0, 7) : ref}" aria-label="Referência">`}
    ${fixo ? '' : `<select id="rkeq" aria-label="Equipe"><option value="">Todas as equipes</option>${eqs.map((e) => `<option value="${esc(e.id)}" ${UI.eq === e.id ? 'selected' : ''}>${esc(e.nome)}</option>`).join('')}</select>`}</div>`;
  return `<div class="top"><div><h1>Ranking de contas</h1><div class="sub">${esc(P.tit)}${fixo ? ' · ' + esc(EQ.get(fixo) || '') : eqSel ? ' · ' + esc(EQ.get(eqSel) || '') : ''}</div></div>${ctrl}</div>
    <div class="kpis mb"><div class="kpi"><div class="l">Contas no período</div><div class="v">${nf(tot)}</div></div><div class="kpi"><div class="l">Faturamento</div><div class="v">${brl(totF)}</div></div><div class="kpi"><div class="l">Agentes com conta</div><div class="v">${comConta}</div></div></div>
    <div class="card"><div class="scroll"><table class="t"><thead><tr><th class="n">#</th><th>Agente</th>${fixo ? '' : '<th>Equipe</th>'}<th class="n">Contas</th><th class="n">Faturamento</th><th class="n" title="Contas com closer auxiliando">Com closer</th></tr></thead>
    <tbody>${corpo || `<tr><td colspan="${fixo ? 5 : 6}" class="mut">Nenhuma conta no período.</td></tr>`}</tbody></table></div>
    <p class="sm mut" style="margin:10px 0 0">Conta pela data da planilha. Empate na quantidade divide a posição. Agentes ativos sem conta aparecem no fim. Em vermelho: desligados.</p></div>`;
}

export function acoesRanking(e, ctx, render) {
  if (ctx.rota !== 'ranking') return;
  if (e.type === 'click') { const b = e.target.closest('[data-rk]'); if (b) { UI.tp = b.dataset.rk; return render(); } return; }
  if (e.type !== 'change') return;
  const t = e.target;
  if (t.id === 'rkref' && t.value) { UI.ref = UI.tp === 'mes' ? t.value + '-01' : t.value; return render(); }
  if (t.id === 'rkde' && t.value) { UI.de = t.value; UI.ate ||= $('#rkate')?.value; return render(); }
  if (t.id === 'rkate' && t.value) { UI.ate = t.value; UI.de ||= $('#rkde')?.value; return render(); }
  if (t.id === 'rkeq') { UI.eq = t.value; return render(); }
}
