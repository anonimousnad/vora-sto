/* Custos (tela Financeiro): quanto a empresa gasta por equipe e no geral, separado em fixo e variável. */
import { sb } from '../sb.js';
import { esc, MES } from '../ui.js';
import { natureza } from './caixa.js';

const brl = (v) => 'R$ ' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nomeMes = (m) => `${MES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;

/* Custos do mês: quanto a empresa gasta por equipe e no geral, separado em fixo e variável.
   Pessoas (competência do mês): salário fixo = fixo; comissões, promoções do salário e da folha semanal = variável,
   na equipe da pessoa (STO, closers gerais e equipe interna ficam em Empresa).
   Caixa: saídas pagas no mês (menos salários e folha semanal, que já estão acima), em Empresa, pela marcação da categoria. */
async function carregarCustos(mes, calc) {
  const fim = new Date(+mes.slice(0, 4), +mes.slice(5, 7), 0).toLocaleDateString('sv');
  const [sem, cat, pg] = await Promise.all([
    sb.from('promo_registros').select('benef, valor, no_salario, promocoes(pagamento)').eq('mes_pagamento', `${mes}-01`).eq('status', 'validada'),
    sb.from('fin_categorias').select('*'),
    sb.from('fin_lancamentos').select('categoria_id, valor').eq('status', 'pago').eq('tipo', 'saida').gte('data_pagamento', `${mes}-01`).lte('data_pagamento', fim),
  ]);
  const er = [cat, pg].find((r) => r.error)?.error; if (er) throw er;
  return { calc, cat: cat.data || [], pago: pg.data || [], sem: (sem.data || []).filter((r) => r.promocoes?.pagamento === 'semanal' && !r.no_salario) };
}

export async function blocoCustos(mes, calc) {
  let X; try { X = await carregarCustos(mes, calc); } catch (e) { return `<div class="card">Não foi possível calcular os custos: ${esc(e.message)}</div>`; }
  const EQ = X.calc.equipes.map((e) => ({ id: e.id, nome: e.nome })), G = [...EQ, { id: 'emp', nome: 'Empresa' }];
  const grupo = (id) => (id && EQ.some((e) => e.id === id) ? id : 'emp');
  const LIN = [['sal', 'Salários fixos', 'fixo'], ['cxf', 'Custos fixos da empresa', 'fixo'], ['com', 'Comissões', 'variavel'], ['pro', 'Promoções no salário', 'variavel'], ['sem', 'Promoções da folha semanal', 'variavel'], ['cxv', 'Custos variáveis da empresa', 'variavel']];
  const V = Object.fromEntries(LIN.map(([k]) => [k, Object.fromEntries(G.map((g) => [g.id, 0]))]));
  const eqDe = {};
  for (const p of X.calc.pessoas) {
    const g = grupo(p.equipe_id); eqDe[p.pessoa] = g;
    V.sal[g] += +p.fixo || 0; V.com[g] += +p.comissao || 0; V.pro[g] += +p.promoValidada || 0;
  }
  for (const r of X.sem) V.sem[eqDe[r.benef] || eqDe['ag:' + String(r.benef).split(':')[1]] || 'emp'] += +r.valor || 0;
  const cats = {};
  for (const l of X.pago) {
    const c = X.cat.find((y) => y.id === l.categoria_id) || { nome: '—' }; if (c.sistema === 'salario' || c.sistema === 'semanal') continue;
    const n = natureza(c); V[n === 'fixo' ? 'cxf' : 'cxv'].emp += +l.valor;
    (cats[c.nome] ||= { n, v: 0, id: c.id }).v += +l.valor;
  }
  const soma = (f, g) => LIN.filter(([, , n]) => f(n)).reduce((s, [k]) => s + V[k][g], 0);
  const fx = (g) => soma((n) => n === 'fixo', g), vr = (g) => soma((n) => n === 'variavel', g), tot = (g) => fx(g) + vr(g);
  const TT = (f) => G.reduce((s, g) => s + f(g.id), 0);
  const fat = Object.fromEntries(EQ.map((e) => [e.id, X.calc.pessoas.find((p) => p.papel === 'Head' && p.equipe_id === e.id)?.fat ?? null]));
  const fatT = X.calc.fatTotal || 0;
  const pctF = (v, f) => (f ? (v / f * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '—');
  const kpi = (l, v, n, cls = '') => `<div class="kpi ${cls}"><div class="l">${l}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  const kpis = `<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">${kpi('Custo total', brl(TT(tot)), fatT ? `${pctF(TT(tot), fatT)} do faturamento` : nomeMes(mes), 'hl')}${kpi('Fixo', brl(TT(fx)), `${pctF(TT(fx), TT(tot))} do custo`)}${kpi('Variável', brl(TT(vr)), `${pctF(TT(vr), TT(tot))} do custo`)}</div>`;
  // gráfico: uma barra por grupo, fixo + variável empilhados (somam o custo do grupo)
  const max = Math.max(1, ...G.map((g) => tot(g.id))), W = 640, ROT = 130, BW = W - ROT - 110, H = G.length * 44 + 8;
  const barras = G.map((g, i) => { const y = 8 + i * 44, a = fx(g.id) / max * BW, b = vr(g.id) / max * BW;
    return `<text x="0" y="${y + 19}" font-size="12.5" fill="var(--ink)">${esc(g.nome)}</text>
      <rect x="${ROT}" y="${y + 4}" width="${a.toFixed(1)}" height="22" rx="3" fill="#6E6E7A"><title>Fixo: ${brl(fx(g.id))}</title></rect>
      <rect x="${(ROT + a).toFixed(1)}" y="${y + 4}" width="${b.toFixed(1)}" height="22" rx="3" fill="#FF5A3C"><title>Variável: ${brl(vr(g.id))}</title></rect>
      <text x="${(ROT + a + b + 8).toFixed(1)}" y="${y + 19}" font-size="12" font-weight="600" fill="var(--ink)">${brl(tot(g.id))}</text>`; }).join('');
  const graf = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;display:block" role="img" aria-label="Custo por equipe, fixo e variável">${barras}</svg>
    <div class="row sm mut" style="gap:14px;margin-top:6px"><span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#6E6E7A"></i> Fixo</span><span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#FF5A3C"></i> Variável</span></div>`;
  const td = (v) => `<td class="n">${v ? brl(v) : '<span class="mut">—</span>'}</td>`;
  const linha = ([k, nome]) => `<tr><td>${nome}</td>${G.map((g) => td(V[k][g.id])).join('')}${td(G.reduce((s, g) => s + V[k][g.id], 0))}</tr>`;
  const sub = (nome, f) => `<tr><td><b>${nome}</b></td>${G.map((g) => `<td class="n"><b>${brl(f(g.id))}</b></td>`).join('')}<td class="n"><b>${brl(TT(f))}</b></td></tr>`;
  const tabela = `<div class="scroll"><table class="t"><thead><tr><th></th>${G.map((g) => `<th class="n">${esc(g.nome)}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>
    ${LIN.filter(([, , n]) => n === 'fixo').map(linha).join('')}${sub('Fixo', fx)}
    ${LIN.filter(([, , n]) => n === 'variavel').map(linha).join('')}${sub('Variável', vr)}
    ${sub('Custo total', tot)}
    <tr><td class="mut">Faturamento</td>${EQ.map((e) => td(fat[e.id])).join('')}<td class="n mut">—</td>${td(fatT)}</tr>
    <tr><td class="mut">Custo sobre o faturamento</td>${EQ.map((e) => `<td class="n mut">${pctF(tot(e.id), fat[e.id])}</td>`).join('')}<td class="n mut">—</td><td class="n mut">${pctF(TT(tot), fatT)}</td></tr>
    </tbody></table></div>`;
  const lc = Object.entries(cats).sort((a, b) => b[1].v - a[1].v);
  const det = lc.length ? `<div class="list">${lc.map(([n, c]) => `<div class="li"><div class="tx"><b class="sm">${esc(n)}</b> <span class="seg sm" style="display:inline-flex;margin-left:6px;vertical-align:middle"><button class="${c.n === 'fixo' ? 'on' : ''}" data-cunat="${c.id}" data-v="fixo">Fixo</button><button class="${c.n !== 'fixo' ? 'on' : ''}" data-cunat="${c.id}" data-v="variavel">Variável</button></span></div><b>${brl(c.v)}</b></div>`).join('')}</div>` : '<div class="empty">Nenhuma saída da empresa paga neste mês.</div>';
  return `${kpis}<div class="card mb"><h2>Custo por equipe</h2><p class="sm mut" style="margin-top:0">Pessoas pelo mês trabalhado (salário, comissões e promoções validadas). Em Empresa ficam STO, closers gerais, equipe interna e as saídas do caixa pagas no mês.</p>${graf}</div>
    <div class="card mb"><h2>Detalhe</h2>${tabela}</div>
    <div class="card"><h2>Custos da empresa por categoria</h2><p class="sm mut" style="margin-top:0">Saídas pagas no mês, menos salários e folha semanal. Marque cada categoria como fixo ou variável aqui mesmo; vale para todos os lançamentos dela.</p>${det}</div>`;
}

/* troca fixo/variável da categoria direto na aba Custos */
export async function trocarNatureza(id, v) {
  const { error } = await sb.from('fin_categorias').update({ natureza: v }).eq('id', id);
  return error;
}
