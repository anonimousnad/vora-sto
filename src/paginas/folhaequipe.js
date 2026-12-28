/* Folha da equipe: num só lugar, o salário de cada agente no mês e as promoções (pagas, a receber e pendentes).
   Head: a própria equipe. STO e diretoria: escolhem a equipe. Só leitura. */
import { sb } from '../sb.js';
import { calcularMes } from '../calculo.js';
import { esc, MES, today, lembrar } from '../ui.js';

const UI = lembrar('folhaequipe', { mes: null, eq: null, aberto: null }, ['mes', 'eq']);
const brl = (v) => 'R$ ' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nomeMes = (m) => `${MES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;
const somaMes = (m, n) => { const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const STATUS = { andamento: 'Em andamento', carencia: 'Em carência', validacao: 'A validar', revisao: 'Em revisão (conta saiu)', pendente: 'Pendente', validada: 'Validada' };
const ref = (r) => { const s = String(r.referencia || ''); const f = (x) => x.slice(8, 10) + '/' + x.slice(5, 7); return s.includes('..') ? `${f(s.split('..')[0])} a ${f(s.split('..')[1])}` : s.length >= 10 ? f(s) : s; };

export async function paginaFolhaEquipe(ctx) {
  const pf = ctx.perfil.perfil;
  UI.mes ||= today().slice(0, 7);
  const { data: EQS } = await sb.from('equipes').select('id, nome').order('nome');
  let eq = pf === 'lider' ? ctx.equipeLider : (UI.eq && (EQS || []).some((e) => e.id === UI.eq) ? UI.eq : (EQS || [])[0]?.id);
  if (!eq) return '<div class="card"><div class="empty">Você não está ligado a uma equipe.</div></div>';
  UI.eq = eq;
  const eqNome = (EQS || []).find((e) => e.id === eq)?.nome || '';

  const [calc, ags, regs] = await Promise.all([
    calcularMes(UI.mes).catch((e) => ({ erro: e.message })),
    sb.from('agentes').select('id, nome, ativo').eq('equipe_id', eq).eq('papel', 'agente').order('nome'),
    sb.from('promo_registros').select('id, agente_id, status, valor, valor_pago, pago_em, referencia, no_salario, obs_financeiro, promocoes(nome, pagamento)').eq('mes_pagamento', `${UI.mes}-01`),
  ]);
  const AG = (ags.data || []);
  const ids = new Set(AG.map((a) => a.id));
  const R = (regs.data || []).filter((r) => ids.has(r.agente_id) && !['recusada', 'cancelada'].includes(r.status));
  const pes = new Map((calc.pessoas || []).filter((x) => x.pessoa?.startsWith('ag:')).map((x) => [x.pessoa.slice(3), x]));

  const linhas = AG.map((a) => {
    const X = pes.get(a.id), rs = R.filter((r) => r.agente_id === a.id);
    const sem = rs.filter((r) => r.promocoes?.pagamento === 'semanal' && !r.no_salario);
    const pagas = sem.filter((r) => r.status === 'validada' && r.pago_em);
    const receber = sem.filter((r) => r.status === 'validada' && !r.pago_em);
    const pend = rs.filter((r) => r.status !== 'validada');
    const desc = X ? X.descontos.reduce((s, d) => s + +d.valor, 0) : 0;
    const promoSal = X ? X.promos.filter((p) => p.status === 'validada').reduce((s, p) => s + +p.valor, 0) : 0;
    return { a, X, rs, pagas, receber, pend, desc, promoSal,
      vPagas: pagas.reduce((s, r) => s + +(r.valor_pago ?? r.valor), 0), vReceber: receber.reduce((s, r) => s + +r.valor, 0), vPend: pend.reduce((s, r) => s + +r.valor, 0) };
  }).filter((l) => l.a.ativo || l.X?.total || l.rs.length);

  const tot = (k) => linhas.reduce((s, l) => s + (typeof k === 'function' ? k(l) : l[k]), 0);
  const kpi = (l, v, n, cls = '') => `<div class="kpi ${cls}"><div class="l">${l}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  const nPend = linhas.filter((l) => l.pend.length).length;

  const topo = `<div class="ph"><div><h1>Folha da equipe</h1><div class="sub">${esc(eqNome)} · salário e promoções de cada agente em ${nomeMes(UI.mes)}.</div></div>
    <div class="row" style="gap:8px;align-items:center;flex-wrap:wrap">
      ${pf !== 'lider' ? `<select id="feeq">${(EQS || []).map((e) => `<option value="${e.id}" ${e.id === eq ? 'selected' : ''}>${esc(e.nome)}</option>`).join('')}</select>` : ''}
      <button class="btn s" data-femes="-1">‹</button><b style="min-width:9em;text-align:center">${nomeMes(UI.mes)}</b><button class="btn s" data-femes="1">›</button></div></div>`;
  if (calc.erro) return topo + `<div class="card">Não foi possível calcular o mês: ${esc(calc.erro)}</div>`;
  if (!linhas.length) return topo + '<div class="card"><div class="empty">Nenhum agente nesta equipe no mês.</div></div>';

  const kpis = `<div class="kpis">
    ${kpi('Salários do mês', brl(tot((l) => l.X?.total || 0)), `${linhas.length} agente${linhas.length === 1 ? '' : 's'}`, 'hl')}
    ${kpi('Promoções pagas', brl(tot('vPagas')), 'folha semanal, já pagas')}
    ${kpi('Promoções a receber', brl(tot('vReceber')), 'validadas, ainda não pagas')}
    ${kpi('Promoções pendentes', brl(tot('vPend')), nPend ? `${nPend} agente${nPend === 1 ? '' : 's'} com pendência` : 'nenhuma pendência')}</div>`;

  const tabela = `<div class="card mb"><h2>Por agente</h2><p class="sm mut">Clique no agente para ver o detalhe.</p><div class="scroll"><table class="t fe-t"><thead><tr>
      <th>Agente</th><th class="n">Fixo</th><th class="n">Comissão</th><th class="n">Promoções no salário</th><th class="n">Descontos</th><th class="n">Salário total</th>
      <th class="n">Promo paga</th><th class="n">A receber</th><th class="n">Pendente</th></tr></thead><tbody>
    ${linhas.map((l) => `<tr class="fe-r ${UI.aberto === l.a.id ? 'on' : ''}" data-feag="${l.a.id}"><td><b>${esc(l.a.nome)}</b>${!l.a.ativo ? ' <span class="tag">desligado</span>' : ''}</td>
      <td class="n">${l.X?.fixo != null ? brl(l.X.fixo) : '—'}</td><td class="n">${l.X ? brl(l.X.comissao) : '—'}</td><td class="n">${l.promoSal ? brl(l.promoSal) : '—'}</td>
      <td class="n">${l.desc ? '− ' + brl(l.desc) : '—'}</td><td class="n"><b>${l.X ? brl(l.X.total) : '—'}</b></td>
      <td class="n">${l.vPagas ? brl(l.vPagas) : '—'}</td><td class="n">${l.vReceber ? `<b>${brl(l.vReceber)}</b>` : '—'}</td>
      <td class="n">${l.pend.length ? `<span class="tag co">${l.pend.length} · ${brl(l.vPend)}</span>` : '—'}</td></tr>
      ${UI.aberto === l.a.id ? `<tr class="fe-det"><td colspan="9">${detalhe(l)}</td></tr>` : ''}`).join('')}
    </tbody><tfoot><tr><td><b>Total</b></td><td class="n">${brl(tot((l) => l.X?.fixo || 0))}</td><td class="n">${brl(tot((l) => l.X?.comissao || 0))}</td><td class="n">${brl(tot('promoSal'))}</td>
      <td class="n">− ${brl(tot('desc'))}</td><td class="n"><b>${brl(tot((l) => l.X?.total || 0))}</b></td><td class="n">${brl(tot('vPagas'))}</td><td class="n">${brl(tot('vReceber'))}</td><td class="n">${brl(tot('vPend'))}</td></tr></tfoot></table></div></div>`;

  const pendentes = nPend ? `<div class="card"><h2>Agentes com promoções pendentes</h2><p class="sm mut">Em andamento, em carência, a validar ou em revisão: só entram para pagamento depois de validadas.</p>
    ${linhas.filter((l) => l.pend.length).map((l) => `<div class="fe-pend"><b>${esc(l.a.nome)}</b>${l.pend.map((r) => `<div class="fe-li"><span>${esc(r.promocoes?.nome || 'Promoção')} <span class="sm mut">${esc(ref(r))}</span></span><span class="tag">${STATUS[r.status] || esc(r.status)}</span><b>${brl(r.valor)}</b></div>`).join('')}</div>`).join('')}</div>`
    : '<div class="card"><h2>Agentes com promoções pendentes</h2><div class="empty">Nenhuma promoção pendente na equipe neste mês.</div></div>';

  return topo + kpis + tabela + pendentes;
}

function detalhe(l) {
  const X = l.X, li = (a, b, c = '') => `<div class="fe-li"><span>${a}</span>${c}<b>${b}</b></div>`;
  const sal = X ? [
    li('Salário fixo', X.fixo != null ? brl(X.fixo) : '—'),
    li(`Comissão <span class="sm mut">${esc(X.explica || '')}</span>`, brl(X.comissao)),
    ...X.promos.map((p) => li(`${esc(p.nome)} <span class="sm mut">${esc(p.detalhe || '')}</span>`, brl(p.valor), p.status === 'validada' ? '' : `<span class="tag">${STATUS[p.status] || 'fora do total'}</span>`)),
    ...X.descontos.map((d) => li(`Desconto · ${esc(d.nome)}`, '− ' + brl(d.valor))),
    `<div class="fe-li fe-tot"><span>Salário total</span><b>${brl(X.total)}</b></div>`].join('') : '<div class="empty">Sem cálculo de salário para este agente no mês.</div>';
  const sem = [...l.pagas.map((r) => [r, 'Paga em ' + String(r.pago_em).slice(8, 10) + '/' + String(r.pago_em).slice(5, 7), 'ok']), ...l.receber.map((r) => [r, 'A receber', 'co'])]
    .map(([r, t, c]) => li(`${esc(r.promocoes?.nome || 'Promoção')} <span class="sm mut">${esc(ref(r))}</span>`, brl(r.valor_pago ?? r.valor), `<span class="tag ${c}">${t}</span>`)).join('');
  return `<div class="fe-det-in"><div><h3>Salário</h3>${sal}</div><div><h3>Promoções da folha semanal</h3>${sem || '<div class="sm mut">Nenhuma no mês.</div>'}</div></div>`;
}

export function acoesFolhaEquipe(e, ctx, render) {
  if (ctx.rota !== 'folhaequipe') return;
  if (e.type === 'change' && e.target.id === 'feeq') { UI.eq = e.target.value; UI.aberto = null; return render(); }
  if (e.type !== 'click') return;
  const b = e.target.closest('[data-femes],[data-feag]'); if (!b) return;
  if (b.dataset.femes) { UI.mes = somaMes(UI.mes, +b.dataset.femes); UI.aberto = null; return render(); }
  if (b.dataset.feag) { UI.aberto = UI.aberto === b.dataset.feag ? null : b.dataset.feag; return render(); }
}
