/* Placar das promoções em andamento (duplas e faixas). Some quando a promoção termina.
   - Equipe (agentes e closers): placar completo, com a pessoa destacada.
   - Resumo (heads, diretoria, STO): os 3 primeiros; "Ver placar" abre o placar completo. */
import { sb } from './sb.js';
import { esc, modal } from './ui.js';

let P = [];
const hojeISO = () => new Date().toLocaleDateString('sv');
function termina(p) {
  if (p.apuracao === 'dia') return 'vale só hoje';
  const d = Math.round((new Date(p.fim + 'T12:00:00') - new Date(hojeISO() + 'T12:00:00')) / 864e5);
  return d <= 0 ? 'termina hoje' : d === 1 ? 'termina amanhã' : `termina em ${d} dias`;
}
const pos = (lst, val) => { let p = 0, ant = null; return lst.map((x, i) => { const v = val(x); if (v !== ant) { p = i + 1; ant = v; } return v ? p + 'º' : '—'; }); };

function linhasDuplas(p, eu, lim) {
  const L = lim ? p.linhas.slice(0, lim) : p.linhas, ps = pos(p.linhas, (g) => g.total);
  return L.map((g, i) => {
    const mins = (g.membros || []).map((m) => m.contas), minOk = !p.minimo || (p.minimo_modo === 'algum' ? mins.some((c) => c >= p.minimo) : mins.every((c) => c >= p.minimo));
    const meta = g.meta || p.meta || 0, pct = meta ? Math.min(100, Math.round((g.total / meta) * 100)) : 0, minha = (g.membros || []).some((m) => m.id === eu);
    const st = meta && g.total >= meta ? (minOk ? '<span class="tag ok">bateu a meta</span>' : `<span class="tag yl">falta o mínimo de ${p.minimo} por pessoa</span>`) : meta ? `<span class="sm mut">faltam ${meta - g.total}</span>` : '';
    return `<div class="plin ${minha ? 'eu' : ''}"><b class="plp">${ps[i]}</b><div class="pltx"><b class="sm">${esc(g.nome)}</b><div class="sm mut">${(g.membros || []).map((m) => `${esc(m.nome)} ${m.contas}`).join(' · ')}</div>
      ${meta ? `<div class="plbar"><i style="width:${pct}%"></i></div>` : ''}</div><div class="plv"><b>${g.total}</b>${meta ? `<small>/${meta}</small>` : ''}<div>${st}</div></div></div>`;
  }).join('');
}
function linhasFaixas(p, eu, lim) {
  const fx = [...(p.faixas || [])].map((f) => +f.min).filter((n) => n > 0).sort((a, b) => a - b);
  const L = lim ? p.linhas.slice(0, lim) : p.linhas, ps = pos(p.linhas, (x) => x.contas);
  return L.map((x, i) => {
    const prox = fx.find((m) => x.contas < m), bateu = fx.filter((m) => x.contas >= m).length;
    const st = prox ? `<span class="sm mut">faltam ${prox - x.contas} para a faixa de ${prox}</span>` : '<span class="tag ok">faixa máxima</span>';
    return `<div class="plin ${x.id === eu ? 'eu' : ''}"><b class="plp">${ps[i]}</b><div class="pltx"><b class="sm">${esc(x.nome)}</b>${bateu && prox ? ` <span class="tag ok">faixa de ${fx[bateu - 1]}</span>` : ''}</div><div class="plv"><b>${x.contas}</b><div>${st}</div></div></div>`;
  }).join('');
}
function cardPromo(p, eu, lim) {
  const vazio = !p.linhas.length || (p.tipo === 'duplas' ? p.linhas.every((g) => !g.total) : false);
  const regra = p.tipo === 'duplas' ? `meta de ${p.meta} contas por ${p.linhas.some((g) => (g.membros || []).length > 2) ? 'grupo' : 'dupla'}${p.minimo ? `, mínimo de ${p.minimo} por pessoa` : ''}`
    : `faixas de ${(p.faixas || []).map((f) => f.min).join(', ')} contas${p.apuracao === 'semana' ? ' na semana' : p.apuracao === 'dia' ? ' no dia' : ' no período'}${p.alvo === 'closers' ? ' (closers, pelos auxílios)' : ''}`;
  return `<div class="card mb placar"><div class="row" style="gap:8px;align-items:baseline;flex-wrap:wrap"><h2 style="margin:0;flex:1">${esc(p.nome)}</h2><span class="tag co">${termina(p)}</span></div>
    <p class="sm mut" style="margin:4px 0 10px">Placar parcial pela planilha · ${regra}</p>
    ${vazio ? '<div class="empty">Ninguém pontuou ainda.</div>' : (p.tipo === 'duplas' ? linhasDuplas(p, eu, lim) : linhasFaixas(p, eu, lim))}
    ${lim && p.linhas.length > lim ? `<button class="lnk sm" data-placar="${p.id}" style="margin-top:8px">Ver placar completo (${p.linhas.length})</button>` : ''}</div>`;
}

export async function placarPromos(ctx, { lim = 0 } = {}) {
  const { data, error } = await sb.rpc('promo_placar');
  if (error || !Array.isArray(data) || !data.length) return '';
  P = data;
  return P.map((p) => cardPromo(p, ctx.perfil.agente_id, lim)).join('');
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-placar]'); if (!b) return;
  const p = P.find((x) => x.id === b.dataset.placar); if (!p) return;
  modal(`${cardPromo(p, null, 0).replace('<div class="card mb placar">', '<div class="placar">')}<div class="foot"><button class="btn" data-close>Fechar</button></div>`, true);
});
