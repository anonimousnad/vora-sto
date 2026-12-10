/* Datas de ouro: dias em que os leads entraram no CRM (coluna CRIAÇÃO da planilha) e que mais viraram contas.
   contas: linhas de resultados_contas com criacao e faturamento. */
import { esc, fdy } from './ui.js';

const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const brl0 = (v) => 'R$ ' + Math.round(+v || 0).toLocaleString('pt-BR');

export function datasDeOuro(contas, n = 5) {
  const g = {};
  for (const r of contas || []) { if (!r.criacao) continue; const d = String(r.criacao).slice(0, 10); g[d] ??= { d, n: 0, f: 0 }; g[d].n++; g[d].f += +r.faturamento || 0; }
  const todas = Object.values(g), comData = todas.reduce((s, x) => s + x.n, 0);
  return { top: todas.sort((a, b) => b.n - a.n || b.f - a.f || (a.d < b.d ? 1 : -1)).slice(0, n), comData, total: (contas || []).length };
}

export function cardDatasOuro(contas, { sub = '', classe = 'mb' } = {}) {
  const { top, comData, total } = datasDeOuro(contas), mx = Math.max(1, ...top.map((x) => x.n));
  const corpo = !comData
    ? '<div class="empty" style="padding:12px 0">Assim que a coluna CRIAÇÃO for preenchida na planilha, as datas aparecem aqui.</div>'
    : `<div class="dour">${top.map((x, i) => `<div class="dourl${i === 0 ? ' top' : ''}"><span class="dourp">${i + 1}º</span>
        <div class="dourt"><b>${fdy(x.d)} <span class="mut">(${WD[new Date(x.d + 'T12:00:00').getDay()]})</span></b><i style="width:${Math.round(x.n / mx * 100)}%"></i></div>
        <span class="dourv"><b>${x.n} conta${x.n === 1 ? '' : 's'}</b><span class="sm mut">${brl0(x.f)}</span></span></div>`).join('')}</div>
      <p class="sm mut" style="margin:8px 0 0">Data em que o lead entrou no CRM · ${comData} de ${total} contas com a data de criação preenchida.</p>`;
  return `<div class="card ${classe} dourc"><div class="row" style="gap:8px"><h2 style="margin:0">★ Datas de ouro</h2><span class="sp"></span><span class="sm mut">${esc(sub)}</span></div>
    <p class="sm" style="margin:4px 0 10px">Os dias de entrada no CRM cujos leads mais viraram contas. Use para ver quais campanhas funcionaram.</p>${corpo}</div>`;
}
