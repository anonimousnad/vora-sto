/* Datas de ouro: dias em que os leads entraram no CRM (coluna CRIAÇÃO da planilha) e que mais viraram contas.
   contas: linhas de resultados_contas com criacao e faturamento. */
import { esc, fdy } from './ui.js';

const MIN = 4;
const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export function datasDeOuro(contas, n = 4) {
  const g = {};
  for (const r of contas || []) { if (!r.criacao) continue; const d = String(r.criacao).slice(0, 10); g[d] ??= { d, n: 0, f: 0 }; g[d].n++; g[d].f += +r.faturamento || 0; }
  const todas = Object.values(g), comData = todas.reduce((s, x) => s + x.n, 0);
  // data de ouro só com pelo menos 4 contas vindas de leads criados naquele dia
  return { top: todas.filter((x) => x.n >= MIN).sort((a, b) => b.n - a.n || b.f - a.f || (a.d < b.d ? 1 : -1)).slice(0, n), comData, total: (contas || []).length };
}

export function cardDatasOuro(contas, { sub = '', classe = 'mb' } = {}) {
  const { top } = datasDeOuro(contas), mx = Math.max(1, ...top.map((x) => x.n));
  const corpo = !top.length
    ? '<div class="empty" style="padding:12px 0">Sem dados</div>'
    : `<div class="dour">${top.map((x, i) => `<div class="dourl${i === 0 ? ' top' : ''}"><span class="dourp">${i + 1}º</span>
        <div class="dourt"><b>${fdy(x.d)} <span class="mut">(${WD[new Date(x.d + 'T12:00:00').getDay()]})</span></b><i style="width:${Math.round(x.n / mx * 100)}%"></i></div>
        <span class="dourv"><b>${x.n} conta${x.n === 1 ? '' : 's'}</b></span></div>`).join('')}</div>`;
  return `<div class="card ${classe} dourc"><div class="row" style="gap:8px"><h2 style="margin:0">★ Datas de ouro</h2><span class="sp"></span><span class="sm mut">${esc(sub)}</span></div><div style="margin-top:10px">${corpo}</div></div>`;
}
