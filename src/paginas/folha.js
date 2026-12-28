/* Folha do mês (setor financeiro e administração): prévia com o cálculo de cada pessoa, ajustes (descontos e acréscimos
   por motivo), disparo da confirmação e acompanhamento das respostas (confirmou, contestou, sem resposta).
   O que vai para cada pessoa é uma foto do cálculo no momento do disparo. */
import { tituloPromo } from '../titulo.js';
import { atualizarPromocoes } from '../promogera.js';
import { sb } from '../sb.js';
import { $, esc, MES, today, toast, modal, closeM, fdt, lembrar } from '../ui.js';
import { calcularMes } from '../calculo.js';
import { curta, lerData } from '../datas.js';
const DTA = 'inputmode="numeric" data-mask="data" placeholder="dd/mm/aa" maxlength="10" autocomplete="off"';

const UI = lembrar('folha', { mes: null, vis: 'empresa', sem: null, fsf: 'apagar' }, ['mes', 'vis', 'sem', 'fsf']);
const brl = (v) => 'R$ ' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nomeMes = (m) => `${MES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;
const MOTIVOS = { desconto: ['Multa', 'Falta', 'Adiantamento', 'Outro'], acrescimo: ['Valor faltante', 'Bônus', 'Outro'] };
const ORDEM = { STO: 0, Head: 1, Closer: 2, Agente: 3, 'Equipe interna': 4 };
let F = null, ITENS = [];

const fdyC = (iso) => `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}`;
const descDe = (c) => (c.descontos || []).reduce((s, d) => s + (+d.valor || 0), 0);
const somaAj = (aj) => (aj || []).reduce((s, a) => s + (a.tipo === 'desconto' ? -a.valor : a.valor), 0);
const totalDe = (calc, aj) => Math.round(((calc.total || 0) + somaAj(aj)) * 100) / 100;
const situacao = (i) => i.status === 'previa' ? (i.perfil_id ? ['prévia', 'ln'] : ['sem conta no sistema', 'ln'])
  : i.status === 'confirmada' ? ['confirmou', 'ok'] : i.status === 'contestada' ? ['contestou', 'co']
  : new Date(i.prazo) < new Date() ? ['sem resposta', 'yl'] : ['aguardando', 'ln'];

function fotoDe(x) {
  return { fixo: x.fixo, comissao: Math.round((x.comissao || 0) * 100) / 100, explica: x.explica, contas: x.contas, faturamento: Math.round(x.fat * 100) / 100,
    promos: x.promos.map((p) => ({ nome: p.nome, valor: p.valor, status: p.status, detalhe: p.detalhe })), promoValidada: x.promoValidada, promoParcial: x.promoParcial, descontos: x.descontos || [], extras: x.extras || [],
    total: Math.round(x.total * 100) / 100, regraOk: x.regraOk };
}

/* ---------- folha semanal: promoções pagas na semana (fora do salário) ---------- */
const segDe = (iso) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toLocaleDateString('sv'); };
const somaD = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
const dm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
// data do fato de cada registro: "a..b" → b; "aaaa-mm-dd" ou "aaaa-mm-dd#k" → a data
const dataRef = (r) => { const s = String(r.referencia || ''); return s.includes('..') ? s.split('..')[1].slice(0, 10) : s.slice(0, 10); };
// data em que a promoção foi atingida: o último dia com conta que entrou nela (ou a data da referência)
export const atingida = (r) => { const ks = Object.keys(r.contas || {}).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort(); return ks.length ? ks[ks.length - 1] : dataRef(r); };
const falta = (r) => Math.max(0, Math.round((+r.valor - (+r.valor_pago || 0)) * 100) / 100);
const STATP = { andamento: ['em andamento', 'ln'], carencia: ['em carência', 'yl'], validacao: ['em validação', 'yl'], revisao: ['em revisão', 'co'], validada: ['validada', 'ok'], recusada: ['recusada', 'ln'], cancelada: ['cancelada', 'ln'] };
const CANC = (r) => ['recusada', 'cancelada'].includes(r.status);
let SEM = [], PM = {};   // PM: pago a mais em aberto por agente (sai da próxima promoção; o resto, do salário)

async function folhaSemanal(ctx, abas) {
  // 'pend' = tudo o que foi validado e ainda não foi pago, de qualquer semana (padrão)
  const hoje = today(); UI.sem ||= 'mes'; const pend = UI.sem === 'pend', mesTodo = UI.sem === 'mes';
  await Promise.all([0, -1].map((k) => { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1 + k, 1); return atualizarPromocoes(d.toLocaleDateString('sv')); }));
  const semanas = [...Array(10)].map((_, i) => somaD(segDe(hoje), -7 * i));
  const pagar = ['financeiro', 'diretoria'].includes(ctx.perfil.perfil);
  const base = pend || mesTodo ? hoje : UI.sem;
  const meses = [-1, 0, 1].map((k) => { const d = new Date(+base.slice(0, 4), +base.slice(5, 7) - 1 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; });
  const [pr, ag, ld, po] = await Promise.all([
    pend ? sb.from('promo_registros').select('*, promocoes(nome, tipo, pagamento)').gte('mes_pagamento', (() => { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 4, 1); return d.toLocaleDateString('sv'); })()) : sb.from('promo_registros').select('*, promocoes(nome, tipo, pagamento)').in('mes_pagamento', meses),
    sb.from('agentes').select('id, nome, papel, equipe_id'), sb.from('liderancas').select('id, nome, equipe_id'),
    !pend && !mesTodo && UI.sem <= somaD(hoje, -7) ? sb.rpc('pote_semana', { p_seg: UI.sem }) : Promise.resolve({ data: null }),
  ]);
  if (pr.error) return `<div class="card">Não foi possível carregar: ${esc(pr.error.message)}</div>`;
  const { data: PMA } = await sb.rpc('pago_mais_aberto', { p_mes: null }).then((r) => r, () => ({ data: [] }));
  PM = {}; for (const x of PMA || []) PM[x.agente_id] = Math.round(((PM[x.agente_id] || 0) + +x.saldo) * 100) / 100;
  // resumo do mês vigente: saída de cada semana (seg a dom) que cai no mês
  const mesV = hoje.slice(0, 7), iniV = `${mesV}-01`, fimV = new Date(+mesV.slice(0, 4), +mesV.slice(5, 7), 0).toLocaleDateString('sv');
  const mesesV = [-1, 0, 1].map((k) => { const d = new Date(+mesV.slice(0, 4), +mesV.slice(5, 7) - 1 + k, 1); return d.toLocaleDateString('sv'); });
  const { data: RV } = await sb.from('promo_registros').select('valor, status, pago_em, referencia, no_salario, promocoes(pagamento)').in('mes_pagamento', mesesV);
  const semV = []; for (let s = segDe(iniV); s <= fimV; s = somaD(s, 7)) semV.push(s);
  const doV = (RV || []).filter((r) => r.promocoes?.pagamento === 'semanal' && !r.no_salario && !['recusada', 'cancelada'].includes(r.status));
  const sm = (L) => L.reduce((s, r) => s + +r.valor, 0);
  const linhaV = semV.map((s) => { const L = doV.filter((r) => segDe(dataRef(r)) === s);
    return { s, val: sm(L.filter((r) => r.status === 'validada')), pago: sm(L.filter((r) => r.pago_em)), apagar: sm(L.filter((r) => r.status === 'validada' && !r.pago_em)), emval: sm(L.filter((r) => r.status !== 'validada')) }; });
  const totV = (k) => linhaV.reduce((s, x) => s + x[k], 0);
  const resumoMes = `<div class="card mb"><div class="row"><h2 style="margin:0">Saídas da folha semanal · ${MES[+mesV.slice(5) - 1]}</h2><span class="sp"></span><span class="sm mut">semanas de segunda a domingo</span></div>
    <div class="scroll"><table class="t" style="margin-top:8px"><thead><tr><th>Semana</th><th class="n">Validado</th><th class="n">Pago</th><th class="n">A pagar</th><th class="n">Em validação</th></tr></thead><tbody>
    ${linhaV.map((x) => `<tr class="clk" data-fsver="${x.s}"><td>${dm(x.s)} a ${dm(somaD(x.s, 6))}${x.s === segDe(hoje) ? ' <span class="tag ln">esta semana</span>' : ''}</td><td class="n">${brl(x.val)}</td><td class="n">${brl(x.pago)}</td><td class="n">${x.apagar ? `<b>${brl(x.apagar)}</b>` : brl(0)}</td><td class="n mut">${brl(x.emval)}</td></tr>`).join('')}
    <tr style="border-top:2px solid var(--ln)"><td><b>Total do mês</b></td><td class="n"><b>${brl(totV('val'))}</b></td><td class="n"><b>${brl(totV('pago'))}</b></td><td class="n"><b>${brl(totV('apagar'))}</b></td><td class="n mut">${brl(totV('emval'))}</td></tr></tbody></table></div></div>`;
  const TODAS = (pr.data || []).filter((r) => r.promocoes?.pagamento === 'semanal' && (pend || (mesTodo ? atingida(r) >= iniV : segDe(dataRef(r)) === UI.sem)));
  // abas: pagas, a pagar, canceladas/recusadas e todas
  const ehPaga = (r) => +r.valor_pago > 0, ehApagar = (r) => !CANC(r) && !r.no_salario && falta(r) > 0;
  const FILT = { pagas: ehPaga, apagar: ehApagar, canc: CANC, todas: () => true };
  UI.fsf = FILT[UI.fsf] ? UI.fsf : 'apagar';
  SEM = TODAS.filter((r) => !CANC(r));
  const VIS = TODAS.filter(FILT[UI.fsf]);
  const abaF = (k, nome, L, v) => `<button class="${UI.fsf === k ? 'on' : ''}" data-fsf="${k}">${nome} <span class="fsn">${L.length}${v != null ? ' · ' + brl(v) : ''}</span></button>`;
  const libs = TODAS.filter((r) => ehApagar(r) && ['validada', 'carencia'].includes(r.status)), emVal = TODAS.filter((r) => ehApagar(r) && !['validada', 'carencia'].includes(r.status)).length;
  const abasF = `<div class="seg mb fsabas"><button class="${UI.fsf === 'apagar' ? 'on' : ''}" data-fsf="apagar">A pagar <span class="fsn">${libs.length} · ${brl(libs.reduce((x, r) => x + falta(r), 0))}${emVal ? ` + ${emVal} em validação` : ''}</span></button>${abaF('pagas', 'Pagas', TODAS.filter(ehPaga), TODAS.filter(ehPaga).reduce((x, r) => x + +r.valor_pago, 0))}${abaF('canc', 'Canceladas e recusadas', TODAS.filter(CANC))}${abaF('todas', 'Todas', TODAS)}</div>`;
  const quem = (r) => (r.agente_id ? (ag.data || []).find((a) => a.id === r.agente_id) : null) || (r.lideranca_id ? { ...(ld.data || []).find((l) => l.id === r.lideranca_id), papel: 'head' } : null) || { nome: '—' };
  const grupos = {}; for (const r of VIS) { const q = quem(r), k = r.benef; (grupos[k] ??= { q, itens: [] }).itens.push(r); }
  const G = Object.values(grupos).sort((a, b) => a.q.nome.localeCompare(b.q.nome));
  const soma = (L, f) => L.filter(f).reduce((s, r) => s + +r.valor, 0);
  const val = (r) => r.status === 'validada', pago = (r) => !!r.pago_em, liberada = (r) => ['validada', 'carencia'].includes(r.status) && !r.no_salario;
  const kpi = (l, v, n, cls = '') => `<div class="kpi ${cls}"><div class="l">${l}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  const P = po.data, venc = P?.vencedor, happy = venc && P.happy_hour != null ? +P.happy_hour : null;
  const top = `<div class="top"><div><h1>Folha</h1><div class="sub">Promoções semanais: pagas na semana, fora da folha de salário.</div></div>
    <div class="ctrls">${abas}<select id="fosem" aria-label="Semana"><option value="mes" ${mesTodo ? 'selected' : ''}>${MES[+mesV.slice(5) - 1]} inteiro</option><option value="pend" ${pend ? 'selected' : ''}>Todas as semanas (últimos meses)</option>${semanas.map((s) => `<option value="${s}" ${s === UI.sem ? 'selected' : ''}>${dm(s)} a ${dm(somaD(s, 6))}${s === segDe(hoje) ? ' (esta semana)' : ''}</option>`).join('')}</select></div></div>`;
  const lista = G.length ? G.map(({ q, itens }) => { const aPagar = itens.filter((r) => liberada(r) && falta(r) > 0), pagoV = itens.reduce((s, r) => s + (+r.valor_pago || 0), 0);
    return `<div class="card mb"><div class="row" style="gap:8px;flex-wrap:wrap"><h2 style="margin:0">${esc(q.nome)}</h2><span class="sm mut">${q.papel === 'closer' ? 'Closer' : q.papel === 'head' ? 'Head' : 'Agente'}</span><span class="sp"></span>
      <span class="sm">a pagar <b>${brl(aPagar.reduce((s, r) => s + falta(r), 0))}</b>${pagoV ? ` · pago ${brl(pagoV)}` : ''}${PM[itens[0]?.agente_id] ? ` · <b class="neg">pago a mais ${brl(PM[itens[0].agente_id])}</b> <span class="mut">(sai da próxima promoção; se não houver, do salário)</span>` : ''}</span></div>
      ${itens.sort((a, b) => atingida(a).localeCompare(atingida(b))).map((r) => { const f = falta(r), parcial = +r.valor_pago > 0 && f > 0;
        return `<div class="prow"><div class="prt"><b>${esc(tituloPromo(r.promocoes?.nome, r.agente_id))}</b><span class="sm">atingida em ${dm(atingida(r))}${r.status === 'carencia' && r.libera_em ? ` · carência até ${dm(r.libera_em)}` : ''}</span><span class="sm mut">${esc(r.detalhe || '')}</span>${r.obs_financeiro ? `<span class="sm fsobs">${r.no_salario ? '' : 'Financeiro: '}${esc(r.obs_financeiro)}</span>` : ''}
          ${parcial ? `<span class="sm"><b>pago ${brl(r.valor_pago)}</b> · falta <b>${brl(f)}</b></span>` : ''}${+r.valor_pago > +r.valor ? `<span class="sm"><b>pago ${brl(r.valor_pago)}</b> · <b class="neg">${brl(r.valor_pago - r.valor)} a mais</b></span>` : ''}</div>
        <div class="prv"><b>${brl(r.valor)}</b>${r.no_salario ? '<span class="tag ln">vai no salário</span>' : pago(r) ? `<span class="tag ok">pago ${dm(new Date(r.pago_em).toLocaleDateString('sv'))}</span>` : parcial ? '<span class="tag yl">pago em parte</span>' : `<span class="tag ${STATP[r.status]?.[1] || 'ln'}">${STATP[r.status]?.[0] || r.status}</span>`}
          ${pagar && liberada(r) && f > 0 ? `<button class="btn s p" data-fspaga1="${r.id}">Pagar</button>` : ''}${pagar && !r.no_salario && !(+r.valor_pago > 0) && !CANC(r) ? `<button class="btn s" data-fssal="${r.id}" title="Pagar junto com o salário do mês">No salário</button>` : ''}${pagar && r.no_salario ? `<button class="btn s" data-fssalv="${r.id}" title="Voltar a pagar na folha semanal">Voltar para a semanal</button>` : ''}${pagar && !pago(r) && !r.no_salario && !CANC(r) ? `<button class="btn s" data-fsjus="${r.id}" title="Escrever por que ainda não foi paga">${r.obs_financeiro ? 'Editar motivo' : 'Justificar'}</button>` : ''}${pagar && +r.valor_pago > 0 ? `<button class="btn s" data-fscorr1="${r.id}" title="Corrigir o valor que foi pago">Corrigir</button><button class="btn s" data-fsdesf1="${r.id}" title="Desfazer o pagamento">Desfazer</button>` : ''}</div></div>`; }).join('')}</div>`; }).join('')
    : `<div class="card mb"><div class="empty">${UI.fsf === 'apagar' ? 'Nada a pagar neste período.' : UI.fsf === 'pagas' ? 'Nenhuma promoção paga neste período.' : UI.fsf === 'canc' ? 'Nenhuma promoção cancelada ou recusada neste período.' : 'Nenhuma promoção semanal neste período.'}</div></div>`;
  return `${top}${resumoMes}<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">
      ${kpi('A pagar', brl(SEM.filter(liberada).reduce((s, r) => s + falta(r), 0)), 'validadas e em carência, ainda não pagas', 'hl')}${kpi('Já pago', brl(SEM.reduce((s, r) => s + (+r.valor_pago || 0), 0)))}${kpi('Em validação', brl(soma(SEM, (r) => !liberada(r) && !r.no_salario)), 'entram quando forem validadas')}
      ${happy != null ? kpi('Happy hour do pote', brl(happy), `${esc(venc.nome)} · fora das pessoas`) : ''}</div>${abasF}${lista}
    <p class="sm mut">Entram aqui as promoções marcadas como "folha semanal" (agente imparável, perfil alto/altíssimo, pote de ouro, rei da semana e campanhas diárias de closers). A semana é a do fato (a conta, o dia ou a semana da promoção).</p>${await historicoDesfeitos()}`;
}

/* quem desfez ou corrigiu pagamentos (fica registrado) */
async function historicoDesfeitos() {
  const { data } = await sb.from('promo_pagto_log').select('*').order('em', { ascending: false }).limit(50).then((r) => r, () => ({ data: null }));
  if (!data?.length) return '';
  return `<details class="card mb"><summary style="cursor:pointer"><b>Histórico: pagamentos desfeitos, corrigidos, enviados para o salário e justificados</b> <span class="sm mut">(${data.length}${data.length === 50 ? '+' : ''})</span></summary>
    <div class="scroll" style="margin-top:10px"><table class="t"><thead><tr><th>Quando</th><th>Quem</th><th>O quê</th><th>Promoção</th><th class="n">Antes</th><th class="n">Depois</th></tr></thead><tbody>
    ${data.map((x) => `<tr><td>${fdt(new Date(x.em).toLocaleString('sv'))}</td><td>${esc(x.por_nome || '—')}</td><td>${({ desfeito: '<span class="tag co">desfez</span>', corrigido: '<span class="tag yl">corrigiu</span>', para_salario: '<span class="tag ln">mandou para o salário</span>', volta_semanal: '<span class="tag ln">voltou para a semanal</span>', justificado: '<span class="tag ln">justificou</span>' })[x.acao] || esc(x.acao)}</td><td>${esc(x.descricao || '')}${x.motivo ? `<div class="sm mut">${esc(x.motivo)}</div>` : ''}</td><td class="n">${brl(x.valor_antes)}</td><td class="n">${brl(x.valor_depois)}</td></tr>`).join('')}</tbody></table></div></details>`;
}

/* Folha: Empresa (resultado do mês) · Salários (cálculo, ajustes e pagamento) · Semanal. A Confirmação salarial é outra tela (modo 'confirmacao'). */
let MODO = 'folha';
export async function paginaFolha(ctx, modo = 'folha') {
  MODO = modo; const conf = modo === 'confirmacao';
  const abas = conf ? '' : `<div class="seg">${[['empresa', 'Empresa'], ['mes', 'Salários'], ['semana', 'Semanal']].map(([k, n]) => `<button class="${UI.vis === k ? 'on' : ''}" data-fovis="${k}">${n}</button>`).join('')}</div>`;
  if (!conf && UI.vis === 'semana') return folhaSemanal(ctx, abas);
  if (!conf && UI.vis === 'empresa') return folhaEmpresa(ctx, abas);
  const hoje = today();
  if (!UI.mes) { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 2, 1); UI.mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
  const meses = [...Array(7)].map((_, i) => { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const [fm, fi] = await Promise.all([sb.from('folha_meses').select('*').eq('mes', `${UI.mes}-01`).maybeSingle(), sb.from('folha_itens').select('*').eq('mes', `${UI.mes}-01`)]);
  F = fm.data; ITENS = (fi.data || []).sort((a, b) => (ORDEM[a.papel] ?? 9) - (ORDEM[b.papel] ?? 9) || (a.equipe || '').localeCompare(b.equipe || '') || a.nome.localeCompare(b.nome));
  const top = `<div class="top"><div><h1>${conf ? 'Confirmação salarial' : 'Folha'}</h1><div class="sub">${conf ? 'Envio do demonstrativo para cada pessoa confirmar e acompanhamento das respostas.' : 'Salários: cálculo de cada pessoa, ajustes e pagamento.'}</div></div>
    <div class="ctrls">${abas}<select id="fomes" aria-label="Mês">${meses.map((m) => `<option value="${m}" ${m === UI.mes ? 'selected' : ''}>${nomeMes(m)}</option>`).join('')}</select></div></div>`;
  if (!F) return `${top}<div class="card"><div class="empty" style="padding:30px 0">A folha de ${nomeMes(UI.mes)} ainda não foi preparada.<br><br>${conf ? 'Prepare em Folha → Salários.' : '<button class="btn p" id="foprep">Preparar a folha</button>'}</div><p class="sm mut">O sistema monta a prévia com o cálculo de cada pessoa (fixo, comissão e promoções validadas). Depois você ajusta e dispara a confirmação.</p></div>`;

  const previa = F.status === 'aberta', n = (f) => ITENS.filter(f).length;
  const tot = ITENS.reduce((s, i) => s + +i.total, 0);
  const kpi = (l, v, nn, cls = '') => `<div class="kpi ${cls}"><div class="l">${l}</div><div class="v">${v}</div>${nn ? `<div class="n">${nn}</div>` : ''}</div>`;
  const pagoT = ITENS.filter((i) => i.pago_em).reduce((s2, i) => s2 + +i.total, 0);
  const resumo = !conf ? `${kpi('Pessoas', ITENS.length)}${kpi('Total da folha', brl(tot), '', 'hl')}${kpi('Pago', brl(pagoT), `${n((i) => i.pago_em)} de ${ITENS.length} pessoas`)}${kpi('A pagar', brl(tot - pagoT))}`
    : previa
    ? `${kpi('Pessoas', ITENS.length, `${n((i) => !i.perfil_id)} sem conta no sistema`)}${kpi('Ajustes', n((i) => (i.ajustes || []).length), 'pessoas com desconto ou acréscimo')}${kpi('Em validação', brl(ITENS.reduce((s, i) => s + (i.calculo.promoParcial || 0), 0)), 'promoções fora do total')}${kpi('Total da folha', brl(tot), nomeMes(UI.mes), 'hl')}`
    : `${kpi('Confirmaram', n((i) => i.status === 'confirmada'))}${kpi('Contestaram', n((i) => i.status === 'contestada'))}${kpi('Aguardando', n((i) => i.status === 'enviada'), `${n((i) => i.status === 'enviada' && new Date(i.prazo) < new Date())} sem resposta no prazo`)}${kpi('Total da folha', brl(tot), F.status === 'fechada' ? 'fechada' : 'disparada em ' + fdt(new Date(F.disparada_em).toLocaleString('sv').replace(' ', 'T')), 'hl')}`;
  const linhas = ITENS.map((i) => { const s = situacao(i), aj = somaAj(i.ajustes);
    return `<button class="folr" data-foit="${i.id}"><span class="fot"><b>${esc(i.nome)}</b><small>${i.papel}${i.equipe ? ' · ' + esc(i.equipe) : ''}</small></span>
      <span class="fon">${i.calculo.fixo != null ? brl(i.calculo.fixo) : '—'}</span><span class="fon">${brl(i.calculo.comissao || 0)}</span><span class="fon">${i.calculo.promoValidada ? brl(i.calculo.promoValidada) : '—'}</span>
      <span class="fon ${descDe(i.calculo) ? 'neg' : ''}">${descDe(i.calculo) ? '− ' + brl(descDe(i.calculo)) : '—'}</span><span class="fon ${aj < 0 ? 'neg' : aj > 0 ? 'pos' : ''}">${aj ? (aj > 0 ? '+ ' : '− ') + brl(Math.abs(aj)) : '—'}</span><span class="fon"><b>${brl(i.total)}</b></span><span class="fos">${conf ? `<span class="tag ${s[1]}">${s[0]}</span>` : i.pago_em ? `<span class="tag ok">pago ${fdyC(i.pago_em)}</span>` : '<span class="tag ln">a pagar</span>'}</span></button>`; }).join('');
  const temPrevia = ITENS.some((i) => i.status === 'previa' && i.perfil_id);
  const apagar = ITENS.filter((i) => !i.pago_em).length, pagos = ITENS.filter((i) => i.pago_em).length;
  const acoes = !conf ? `${previa ? '<button class="btn s" id="forecalc">Atualizar a prévia</button>' : F.status !== 'fechada' ? '<button class="btn s" id="fonovos" title="Inclui quem ainda não está na folha (ex.: salário definido depois)">Incluir quem falta</button>' : ''}${apagar ? '<button class="btn p" id="fopagar">Marcar como pagos</button>' : ''}${pagos ? '<button class="btn s" id="fodespagar">Desfazer pagamento</button>' : ''}`
    : previa ? `<button class="btn p" id="fodisp">Disparar confirmação</button>`
    : F.status !== 'fechada' ? `<button class="btn s" id="fonovos" title="Inclui quem ainda não está na folha (ex.: salário definido depois)">Incluir quem falta</button>${temPrevia ? '<button class="btn p" id="fodisp">Disparar para quem ainda não recebeu</button>' : ''}` : '';
  return `${top}<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">${resumo}</div>
    <div class="card"><div class="row mb" style="gap:8px;flex-wrap:wrap"><h2 style="margin:0">${conf ? (previa ? 'Ainda não enviada' : 'Respostas') : `${previa ? 'Prévia · ' : ''}Folha de ${nomeMes(UI.mes)} · ${ITENS.length} pessoas`}</h2><span class="sp"></span>${acoes}</div>
    <div class="folh"><span>Pessoa</span><span>Fixo</span><span>Comissão</span><span>Promoções</span><span>Ocorrências</span><span>Ajustes</span><span>Total</span><span>${conf ? 'Situação' : 'Pagamento'}</span></div>${linhas}</div>
    ${previa ? `<p class="sm mut">Clique numa pessoa para ver o cálculo e lançar descontos ou acréscimos. "Atualizar a prévia" refaz o cálculo com os resultados e promoções de agora e mantém os ajustes.</p>` : `<p class="sm mut">Prazo de resposta: ${F.prazo_dias} dias. Quem contestou aparece com o motivo; corrija e reenvie só para essa pessoa.</p>`}`;
}

/* salários pagos: escolhe quem (todos marcados) e a data; cada um vira uma saída no Caixa */
function formPagarSalarios(render, pagar) {
  const L = ITENS.filter((i) => (pagar ? !i.pago_em : i.pago_em));
  modal(`<h2>${pagar ? 'Marcar salários como pagos' : 'Desfazer pagamento'}</h2><p class="sm mut" style="margin-top:0">${nomeMes(UI.mes)} · ${pagar ? 'cada salário pago entra como saída no Caixa, na data do pagamento.' : 'a saída correspondente sai do Caixa.'}</p>
    <form class="form" id="fpgs"><div class="row" style="gap:8px"><button type="button" class="lgh" id="pgsall">Marcar todos</button><button type="button" class="lgh" id="pgsnone">Desmarcar todos</button><span class="sp"></span><b id="pgstot"></b></div>
    <div class="list" style="max-height:340px;overflow:auto">${L.map((i) => `<label class="li" style="cursor:pointer"><input type="checkbox" name="pgs" value="${i.id}" data-v="${i.total}" checked style="width:auto"><div class="tx"><b class="sm">${esc(i.nome)}</b><div class="sm mut">${i.papel}${i.equipe ? ' · ' + esc(i.equipe) : ''}${i.pago_em ? ' · pago ' + fdyC(i.pago_em) : ''}</div></div><b>${brl(i.total)}</b></label>`).join('')}</div>
    ${pagar ? `<label class="f">Data do pagamento<input type="date" id="pgsd" value="${today()}"></label>` : ''}<div class="err" id="pgserr"></div>
    <div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">${pagar ? 'Confirmar pagamento' : 'Desfazer'}</button></div></form>`, true);
  const tot = () => { $('#pgstot').textContent = brl([...document.querySelectorAll('[name=pgs]:checked')].reduce((s, c) => s + +c.dataset.v, 0)); };
  document.querySelectorAll('[name=pgs]').forEach((c) => c.addEventListener('change', tot)); tot();
  $('#pgsall').onclick = () => { document.querySelectorAll('[name=pgs]').forEach((c) => { c.checked = true; }); tot(); };
  $('#pgsnone').onclick = () => { document.querySelectorAll('[name=pgs]').forEach((c) => { c.checked = false; }); tot(); };
  $('#fpgs').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const ids = [...document.querySelectorAll('[name=pgs]:checked')].map((c) => c.value), err = $('#pgserr');
    if (!ids.length) return (err.textContent = 'Escolha ao menos uma pessoa.');
    const d = pagar ? $('#pgsd').value : null; if (pagar && (!d || d > today())) return (err.textContent = 'Confira a data (não pode ser no futuro).');
    const { error } = await sb.rpc('marcar_salarios_pagos', { p_ids: ids, p_pago: pagar, p_data: d }); if (error) return (err.textContent = error.message);
    closeM(); toast(pagar ? `${ids.length} salário${ids.length > 1 ? 's' : ''} marcado${ids.length > 1 ? 's' : ''} como pago${ids.length > 1 ? 's' : ''}.` : 'Pagamento desfeito.'); render();
  });
}

/* ---------- Folha da empresa: resultado do mês pelo caixa (data do pagamento), por grupo e categoria, com o mês anterior ---------- */
const GRUPO = { faturamento: 'Faturamento', salario: 'Salários', semanal: 'Folha semanal', fixo: 'Gastos fixos', manual: 'Avulsos' };
async function folhaEmpresa(ctx, abas) {
  const hoje = today(); UI.mesE ||= hoje.slice(0, 7);
  const sm = (m, k) => { const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const meses = [...Array(12)].map((_, i) => sm(hoje.slice(0, 7), -i)), ant = sm(UI.mesE, -1);
  const fim = (m) => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).toLocaleDateString('sv');
  await sb.rpc('fin_gerar_mes', { p_mes: `${UI.mesE}-01` }).then(() => {}, () => {});
  const [cat, L, A] = await Promise.all([sb.from('fin_categorias').select('id, nome, tipo'),
    sb.from('fin_lancamentos').select('tipo, categoria_id, valor, origem').eq('status', 'pago').gte('data_pagamento', `${UI.mesE}-01`).lte('data_pagamento', fim(UI.mesE)),
    sb.from('fin_lancamentos').select('tipo, categoria_id, valor, origem').eq('status', 'pago').gte('data_pagamento', `${ant}-01`).lte('data_pagamento', fim(ant))]);
  const top = `<div class="top"><div><h1>Folha</h1><div class="sub">Empresa: o que entrou e o que saiu no mês (pela data do pagamento).</div></div>
    <div class="ctrls">${abas}<select id="fomesE" aria-label="Mês">${meses.map((m) => `<option value="${m}" ${m === UI.mesE ? 'selected' : ''}>${nomeMes(m)}</option>`).join('')}</select></div></div>`;
  if (L.error) return `${top}<div class="card">Não foi possível carregar: ${esc(L.error.message)}. Rode a atualização do banco do Caixa.</div>`;
  const nomeC = (id) => (cat.data || []).find((c) => c.id === id)?.nome || '—';
  const soma = (X, f) => (X || []).filter(f).reduce((s, l) => s + +l.valor, 0);
  const ent = soma(L.data, (l) => l.tipo === 'entrada'), sai = soma(L.data, (l) => l.tipo === 'saida'), res = ent - sai;
  const fat = soma(L.data, (l) => l.origem === 'faturamento'), entA = soma(A.data, (l) => l.tipo === 'entrada'), saiA = soma(A.data, (l) => l.tipo === 'saida');
  const pctF = (v) => (fat ? `${(v / fat * 100).toFixed(1).replace('.', ',')}%` : '—');
  const seta = (v, a) => { if (!a || a < 0) return '<span class="mut">—</span>'; const d = (v - a) / a * 100; return Math.abs(d) < 1 ? '<span class="mut">=</span>' : d > 0 ? `<span class="neg">↑ ${Math.round(d)}%</span>` : `<span class="pos">↓ ${Math.round(-d)}%</span>`; };
  const setaE = (v, a) => { if (!a || a < 0) return '<span class="mut">—</span>'; const d = (v - a) / a * 100; return Math.abs(d) < 1 ? '<span class="mut">=</span>' : d > 0 ? `<span class="pos">↑ ${Math.round(d)}%</span>` : `<span class="neg">↓ ${Math.round(-d)}%</span>`; };
  // saídas por grupo e, dentro, por categoria
  const grupos = ['salario', 'semanal', 'fixo', 'manual'].map((g) => {
    const cats = [...new Set((L.data || []).filter((l) => l.tipo === 'saida' && l.origem === g).map((l) => l.categoria_id).concat((A.data || []).filter((l) => l.tipo === 'saida' && l.origem === g).map((l) => l.categoria_id)))];
    return { g, v: soma(L.data, (l) => l.tipo === 'saida' && l.origem === g), a: soma(A.data, (l) => l.tipo === 'saida' && l.origem === g),
      cats: cats.map((c) => ({ c, v: soma(L.data, (l) => l.tipo === 'saida' && l.origem === g && l.categoria_id === c), a: soma(A.data, (l) => l.tipo === 'saida' && l.origem === g && l.categoria_id === c) })).sort((x, y) => y.v - x.v) };
  });
  const entradas = [...new Set((L.data || []).filter((l) => l.tipo === 'entrada').map((l) => l.categoria_id))].map((c) => ({ c, v: soma(L.data, (l) => l.tipo === 'entrada' && l.categoria_id === c), a: soma(A.data, (l) => l.tipo === 'entrada' && l.categoria_id === c) }));
  const kpi = (l, v, n, cls = '') => `<div class="kpi ${cls}"><div class="l">${l}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  const linhaT = (nome, v, a, sub, cls = '') => `<tr class="${cls}"><td style="${sub ? 'padding-left:22px' : ''}">${sub ? esc(nome) : `<b>${esc(nome)}</b>`}</td><td class="n">${sub ? brl(v) : `<b>${brl(v)}</b>`}</td><td class="n mut">${pctF(v)}</td><td class="n mut">${brl(a)}</td><td class="n">${cls === 'e' ? setaE(v, a) : seta(v, a)}</td></tr>`;
  return `${top}<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">
      ${kpi('Entradas', brl(ent), `${setaE(ent, entA)} vs ${nomeMes(ant).split(' ')[0]}`, 'hl')}${kpi('Saídas', brl(sai), `${seta(sai, saiA)} vs ${nomeMes(ant).split(' ')[0]}`)}${kpi('Resultado do mês', `<span class="${res < 0 ? 'neg' : ''}">${brl(res)}</span>`, fat ? `${pctF(res)} do faturamento` : '')}
      ${kpi('Folha de pessoas', brl(grupos[0].v + grupos[1].v), `${pctF(grupos[0].v + grupos[1].v)} do faturamento`)}</div>
    <div class="card"><div class="scroll"><table class="t"><thead><tr><th>Grupo / categoria</th><th class="n">${nomeMes(UI.mesE).split(' ')[0]}</th><th class="n">% do faturamento</th><th class="n">${nomeMes(ant).split(' ')[0]}</th><th class="n">Variação</th></tr></thead><tbody>
      <tr><td colspan="5" class="lbl" style="padding-top:12px">Entradas</td></tr>${entradas.map((x) => linhaT(nomeC(x.c), x.v, x.a, true, 'e')).join('') || '<tr><td colspan="5" class="mut">Nenhuma entrada no mês.</td></tr>'}
      ${linhaT('Total de entradas', ent, entA, false, 'e')}
      <tr><td colspan="5" class="lbl" style="padding-top:14px">Saídas</td></tr>
      ${grupos.map((g) => linhaT(GRUPO[g.g], g.v, g.a) + g.cats.map((c) => linhaT(nomeC(c.c), c.v, c.a, true)).join('')).join('')}
      ${linhaT('Total de saídas', sai, saiA)}
      <tr style="border-top:2px solid var(--ln)"><td><b>Resultado</b></td><td class="n"><b class="${res < 0 ? 'neg' : ''}">${brl(res)}</b></td><td class="n mut">${pctF(res)}</td><td class="n mut">${brl(entA - saiA)}</td><td class="n">${setaE(res, entA - saiA)}</td></tr>
    </tbody></table></div><p class="sm mut" style="margin:8px 0 0">Tudo pela data do pagamento. Salários e folha semanal entram quando são marcados como pagos; gastos fixos e avulsos vêm do Caixa. Seta vermelha: o custo subiu ou a entrada caiu.</p></div>`;
}

async function preparar(render, atualizar, soNovos = false) {
  let C; try { C = await calcularMes(UI.mes, { sto: true, closers: true, contas: true, internos: true }); } catch (e) { return toast('Não foi possível calcular: ' + e.message); }
  const mes = `${UI.mes}-01`;
  if (!atualizar) { const { error } = await sb.from('folha_meses').insert({ mes, status: 'aberta', prazo_dias: 3 }); if (error) return toast(error.message); }
  const fora = C.pessoas.filter((x) => !x.regraOk && !x.desligado);
  const gente = C.pessoas.filter((x) => x.regraOk && (!soNovos || !ITENS.some((i) => i.pessoa === x.pessoa)));
  if (soNovos && !gente.length) return toast(fora.length ? `Ninguém novo para incluir. ${fora.length} pessoa${fora.length > 1 ? 's' : ''} sem salário definido (veja no Financeiro).` : 'Todo mundo já está na folha.');
  const linhas = gente.map((x) => { const velho = ITENS.find((i) => i.pessoa === x.pessoa); const calc = fotoDe(x); const aj = velho?.ajustes || [];
    return { mes, pessoa: x.pessoa, perfil_id: x.perfil_id, nome: x.nome, papel: x.papel, equipe: x.equipe, calculo: calc, ajustes: aj, total: totalDe(calc, aj), status: 'previa', atualizado_em: new Date().toISOString() }; });
  const { error } = await sb.from('folha_itens').upsert(linhas, { onConflict: 'mes,pessoa' });
  if (error) return toast(error.message);
  if (soNovos) { toast(`${linhas.length} pessoa${linhas.length > 1 ? 's' : ''} incluída${linhas.length > 1 ? 's' : ''} na folha, em prévia. Dispare a confirmação para elas.${fora.length ? ` ${fora.length} sem salário definido ficaram de fora.` : ''}`); return render(); }
  toast(atualizar ? `Prévia atualizada.${fora.length ? ` ${fora.length} pessoa${fora.length > 1 ? 's' : ''} sem salário definido ficaram de fora (veja no Financeiro).` : ''}` : `Folha preparada com ${linhas.length} pessoas.${C.regraOk ? '' : ' Os agentes ficaram de fora: a regra salarial ainda não foi cadastrada.'}`); render();
}

function abrirItem(id, render) {
  const i = ITENS.find((x) => x.id === id); if (!i) return;
  const c = i.calculo, edit = i.status === 'previa' || i.status === 'contestada';
  const aj = [...(i.ajustes || [])];
  const desenhar = () => {
    $('#foaj').innerHTML = aj.length ? aj.map((a, k) => `<div class="row" style="gap:8px;padding:6px 0;border-bottom:1px solid var(--ln)"><span class="tag ${a.tipo === 'desconto' ? 'co' : 'ok'}">${a.tipo === 'desconto' ? 'Desconto' : 'Acréscimo'}</span><span class="sm" style="flex:1"><b>${esc(a.motivo)}</b>${a.descricao ? ' · ' + esc(a.descricao) : ''}</span><b>${a.tipo === 'desconto' ? '− ' : '+ '}${brl(a.valor)}</b>${edit ? `<button type="button" class="lgh" data-ajx="${k}">remover</button>` : ''}</div>`).join('') : '<p class="sm mut" style="margin:4px 0">Nenhum ajuste.</p>';
    $('#fotot').textContent = brl(totalDe(c, aj));
  };
  modal(`<h2>${esc(i.nome)}</h2><p class="sm mut" style="margin-top:0">${i.papel}${i.equipe ? ' · ' + esc(i.equipe) : ''} · ${nomeMes(UI.mes)}${i.versao > 1 ? ` · versão ${i.versao}` : ''}</p>
    <div class="hcal"><div><span>Salário fixo</span><b>${c.fixo != null ? brl(c.fixo) : '—'}</b></div><div><span>Comissão <small class="mut">(${esc(String(c.explica || '').replace(/^fixo [^+]*\+ /, ''))})</small></span><b>${brl(c.comissao - (c.extras || []).reduce((s, e) => s + e.valor, 0))}</b></div>${(c.extras || []).map((e) => `<div><span>${esc(e.nome)} <small class="mut">${esc(e.como)}</small></span><b>${brl(e.valor)}</b></div>`).join('')}
    ${(c.promos || []).map((p) => `<div><span>${esc(p.nome)} <small class="mut">${esc(p.detalhe || '')}${p.status === 'validada' ? '' : ' · em validação, fora do total'}</small></span><b>${p.status === 'validada' ? brl(p.valor) : `<span class="mut">${brl(p.valor)}</span>`}</b></div>`).join('')}
    ${(c.descontos || []).map((d) => `<div><span>Ocorrência · ${esc(d.nome)} <small class="mut">${d.data.slice(8, 10)}/${d.data.slice(5, 7)}</small></span><b>− ${brl(d.valor)}</b></div>`).join('')}
    <div><span>Cálculo</span><b>${brl(c.total)}</b></div></div>
    <div class="lbl" style="margin:14px 0 4px">Ajustes</div><div id="foaj"></div>
    ${edit ? `<form class="form" id="foajf" style="margin-top:10px"><div class="fr"><label class="f">Tipo<select id="ajt"><option value="desconto">Desconto</option><option value="acrescimo">Acréscimo</option></select></label><label class="f">Motivo<select id="ajm">${MOTIVOS.desconto.map((m) => `<option>${m}</option>`).join('')}</select></label><label class="f">Valor (R$)<input id="ajv" inputmode="decimal"></label></div>
      <label class="f">Descrição<input id="ajd" placeholder="Ex.: falta em 12/12"></label><button class="btn s">Adicionar ajuste</button></form>` : ''}
    <div class="hcal" style="margin-top:12px"><div class="tot"><span>Total a receber</span><b id="fotot"></b></div></div>
    ${i.contestacao ? `<div class="note" style="margin-top:12px"><b>Contestação:</b> ${esc(i.contestacao)}</div>` : ''}
    ${i.respondida_em && i.status === 'confirmada' ? `<p class="sm mut">Confirmado em ${fdt(new Date(i.respondida_em).toLocaleString('sv').replace(' ', 'T'))}.</p>` : ''}
    <div class="foot"><button type="button" class="btn" data-close>Fechar</button>${edit ? `<button class="btn p" id="fosalva">${i.status === 'contestada' ? 'Salvar e reenviar' : 'Salvar ajustes'}</button>` : ''}</div>`, true);
  desenhar();
  if (!edit) return;
  $('#ajt').onchange = (ev) => { $('#ajm').innerHTML = MOTIVOS[ev.target.value].map((m) => `<option>${m}</option>`).join(''); };
  $('#foaj').onclick = (ev) => { const k = ev.target.closest('[data-ajx]')?.dataset.ajx; if (k != null) { aj.splice(+k, 1); desenhar(); } };
  $('#foajf').addEventListener('submit', (ev) => {
    ev.preventDefault(); const v = +String($('#ajv').value).trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
    if (!v || v <= 0) return toast('Informe o valor.');
    aj.push({ tipo: $('#ajt').value, motivo: $('#ajm').value, descricao: $('#ajd').value.trim(), valor: Math.round(v * 100) / 100 });
    $('#ajv').value = ''; $('#ajd').value = ''; desenhar();
  });
  $('#fosalva').onclick = async () => {
    const dados = { ajustes: aj, total: totalDe(c, aj), atualizado_em: new Date().toISOString() };
    if (i.status === 'contestada') {
      const hist = [...(c.historico || []), { versao: i.versao, contestacao: i.contestacao, total: +i.total, em: i.respondida_em }];
      Object.assign(dados, { status: 'enviada', versao: i.versao + 1, enviada_em: new Date().toISOString(), prazo: new Date(Date.now() + F.prazo_dias * 864e5).toISOString(), respondida_em: null, contestacao: null, calculo: { ...c, historico: hist } });
      await sb.from('folha_meses').update({ status: 'disparada' }).eq('mes', `${UI.mes}-01`);
    }
    const { error } = await sb.from('folha_itens').update(dados).eq('id', i.id); if (error) return toast(error.message);
    closeM(); toast(i.status === 'contestada' ? `Reenviado para ${i.nome}.` : 'Ajustes salvos.'); render();
  };
}

async function disparar(render) {
  const com = ITENS.filter((i) => i.perfil_id), sem = ITENS.filter((i) => !i.perfil_id);
  if (!com.length) return toast('Ninguém da folha tem conta no sistema para receber a confirmação.');
  if (!confirm(`Disparar a confirmação de ${nomeMes(UI.mes)} para ${com.length} pessoa${com.length > 1 ? 's' : ''}?${sem.length ? `\n${sem.length} sem conta no sistema não recebem.` : ''}\nDepois disso os valores ficam congelados; só dá para corrigir quem contestar.`)) return;
  const agora = new Date(), prazo = new Date(agora.getTime() + (F.prazo_dias || 3) * 864e5).toISOString();
  const { error } = await sb.from('folha_itens').update({ status: 'enviada', enviada_em: agora.toISOString(), prazo }).eq('mes', `${UI.mes}-01`).eq('status', 'previa').not('perfil_id', 'is', null);
  if (error) return toast(error.message);
  await sb.from('folha_meses').update({ status: 'disparada', disparada_em: agora.toISOString() }).eq('mes', `${UI.mes}-01`);
  toast('Confirmação disparada.'); render();
}

export async function acoesFolha(e, ctx, render) {
  if (ctx.rota !== 'folha' && ctx.rota !== 'confirmacao') return;
  if (e.type === 'change' && e.target.id === 'fomes') { UI.mes = e.target.value; return render(); }
  if (e.type === 'change' && e.target.id === 'fosem') { UI.sem = e.target.value; return render(); }
  if (e.type === 'click' && e.target.closest('[data-fsf]')) { UI.fsf = e.target.closest('[data-fsf]').dataset.fsf; return render(); }
  if (e.type === 'change' && e.target.id === 'fomesE') { UI.mesE = e.target.value; return render(); }
  if (e.type === 'click' && e.target.closest('[data-fsver]')) { UI.sem = e.target.closest('[data-fsver]').dataset.fsver; return render(); }
  if (e.type === 'click' && e.target.closest('[data-fovis]')) { UI.vis = e.target.closest('[data-fovis]').dataset.fovis; return render(); }
  if (e.type === 'click' && e.target.closest('[data-fsdesf1]')) {
    const id = e.target.closest('[data-fsdesf1]').dataset.fsdesf1;
    if (!confirm('Desfazer o pagamento desta promoção? Todos os valores pagos dela voltam para "a pagar".')) return;
    const { error } = await sb.rpc('desfazer_pagto_promo', { p_id: id }); if (error) return toast(error.message);
    toast('Pagamento desfeito.'); return render();
  }
  if (e.type === 'click' && e.target.closest('[data-fscorr1]')) {
    const r = SEM.find((x) => x.id === e.target.closest('[data-fscorr1]').dataset.fscorr1); if (!r) return;
    modal(`<h2>Corrigir valor pago</h2><p class="sm" style="margin-top:0"><b>${esc(tituloPromo(r.promocoes?.nome, r.agente_id))}</b> · atingida em ${dm(atingida(r))}<br><span class="mut">${esc(r.detalhe || '')}</span></p>
      <p class="sm">Valor da promoção ${brl(r.valor)} · consta como pago <b>${brl(r.valor_pago)}</b></p>
      <form class="form" id="fsc1"><label class="f">Valor que foi pago de fato (R$)<input id="fsc1v" inputmode="decimal" required value="${String(+r.valor_pago).replace('.', ',')}"></label>
        <label class="f">Data do pagamento<input id="fsc1d" required value="${curta(r.pago_em ? new Date(r.pago_em).toLocaleDateString('sv') : today())}" ${DTA}></label>
        <label class="f">Observação (opcional)<input id="fsc1o" maxlength="200"></label>
        <p class="sm mut" style="margin:0">Se o valor pago for maior que o da promoção, a diferença é descontada da próxima promoção desta pessoa; se não houver nenhuma até a folha do mês, sai do salário.</p>
        <div class="err" id="fsc1e"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
    $('#fsc1').addEventListener('submit', async (ev) => {
      ev.preventDefault(); const d = lerData($('#fsc1d').value); if (!d) return ($('#fsc1e').textContent = 'Confira a data (dd/mm/aa).');
      if (d > today()) return ($('#fsc1e').textContent = 'A data não pode ser no futuro.');
      const v = +String($('#fsc1v').value).replace(/\./g, '').replace(',', '.'); if (!(v > 0)) return ($('#fsc1e').textContent = 'Informe o valor pago. Para tirar o pagamento, use Desfazer.');
      const b = ev.submitter; if (b) b.disabled = true;
      const { error } = await sb.rpc('corrigir_pagto_promo', { p_id: r.id, p_total: v, p_data: d, p_obs: $('#fsc1o').value.trim() || null });
      if (error) { if (b) b.disabled = false; return ($('#fsc1e').textContent = error.message); }
      closeM(); toast(v > +r.valor ? `Corrigido: ${brl(v - r.valor)} a mais, descontado da próxima promoção (ou do salário).` : 'Valor pago corrigido.'); render();
    });
    return;
  }
  if (e.type === 'click' && e.target.closest('[data-fssal],[data-fssalv],[data-fsjus]')) {
    const b = e.target.closest('[data-fssal],[data-fssalv],[data-fsjus]'), id = b.dataset.fssal || b.dataset.fssalv || b.dataset.fsjus, r = SEM.find((x) => x.id === id); if (!r) return;
    const nomeP = `<b>${esc(tituloPromo(r.promocoes?.nome, r.agente_id))}</b> · atingida em ${dm(atingida(r))} · ${brl(r.valor)}`;
    if (b.dataset.fssalv) {
      sb.rpc('promo_mover_salario', { p_id: id, p_salario: false, p_motivo: null }).then(({ error }) => { if (error) return toast(error.message); toast('Voltou para a folha semanal.'); render(); });
      return;
    }
    const sal = !!b.dataset.fssal;
    modal(`<h2>${sal ? 'Pagar no salário' : 'Por que não foi paga?'}</h2><p class="sm" style="margin-top:0">${nomeP}</p>
      <form class="form" id="fsjf"><label class="f">${sal ? 'Motivo (aparece na folha)' : 'Justificativa'}<textarea id="fsjt" rows="3" ${sal ? '' : 'required'} placeholder="${sal ? 'Ex.: o agente pediu para receber no salário' : 'Ex.: aguardando o agente enviar a chave Pix'}">${sal ? '' : esc(r.obs_financeiro || '')}</textarea></label>
      ${sal ? '<p class="sm mut">Sai da folha semanal e entra no salário do mês. Dá para voltar depois.</p>' : ''}<p class="err" id="fsje"></p>
      <div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">${sal ? 'Mandar para o salário' : 'Salvar'}</button></div></form>`);
    $('#fsjf').onsubmit = async (ev) => {
      ev.preventDefault(); const t = $('#fsjt').value.trim();
      const { error } = sal ? await sb.rpc('promo_mover_salario', { p_id: id, p_salario: true, p_motivo: t || null }) : await sb.rpc('promo_justificar', { p_id: id, p_texto: t });
      if (error) return ($('#fsje').textContent = error.message);
      closeM(); toast(sal ? 'Vai no salário do mês.' : 'Justificativa salva.'); render();
    };
    return;
  }
  if (e.type === 'click' && e.target.closest('[data-fspaga1]')) {
    const r = SEM.find((x) => x.id === e.target.closest('[data-fspaga1]').dataset.fspaga1); if (!r) return;
    const f0 = falta(r), comp = Math.min(PM[r.agente_id] || 0, f0), f = Math.round((f0 - comp) * 100) / 100;
    modal(`<h2>Pagar promoção</h2><p class="sm" style="margin-top:0"><b>${esc(tituloPromo(r.promocoes?.nome, r.agente_id))}</b> · atingida em ${dm(atingida(r))}<br><span class="mut">${esc(r.detalhe || '')}</span></p>
      <p class="sm">Valor da promoção ${brl(r.valor)}${+r.valor_pago ? ` · já pago ${brl(r.valor_pago)}` : ''} · <b>falta ${brl(f0)}</b></p>
      ${comp ? `<p class="sm" style="background:var(--yl-bg,#fff6db);padding:8px 10px;border-radius:8px">Desconto de pagamento a mais em promoção anterior: <b>− ${brl(comp)}</b>. ${f > 0 ? `Pagar agora <b>${brl(f)}</b>.` : 'Nada a pagar em dinheiro: o desconto cobre esta promoção.'}</p>` : ''}
      <form class="form" id="fsp1"><div class="segm" id="fsp1m"><button type="button" class="on" data-fspm="int">Integral (${brl(f)})</button><button type="button" data-fspm="par">Parcial</button></div>
        <label class="f" id="fsp1vl" hidden>Valor pago agora (R$)<input id="fsp1v" inputmode="decimal" placeholder="0,00"></label>
        <label class="f">Data do pagamento<input id="fsp1d" required value="${curta(today())}" ${DTA}></label>
        <label class="f">Observação (opcional)<input id="fsp1o" maxlength="200"></label>
        <div class="err" id="fsp1e"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Confirmar pagamento</button></div></form>`);
    let modo = 'int';
    document.querySelectorAll('[data-fspm]').forEach((b) => b.addEventListener('click', () => { modo = b.dataset.fspm; document.querySelectorAll('[data-fspm]').forEach((x) => x.classList.toggle('on', x === b)); $('#fsp1vl').hidden = modo !== 'par'; if (modo === 'par') $('#fsp1v').focus(); }));
    $('#fsp1').addEventListener('submit', async (ev) => {
      ev.preventDefault(); const d = lerData($('#fsp1d').value); if (!d) return ($('#fsp1e').textContent = 'Confira a data (dd/mm/aa).');
      if (d > today()) return ($('#fsp1e').textContent = 'A data não pode ser no futuro.');
      let v = null;
      if (modo === 'par') { v = +String($('#fsp1v').value).replace(/\./g, '').replace(',', '.'); if (!(v > 0)) return ($('#fsp1e').textContent = 'Informe o valor pago agora.'); if (v >= f) return ($('#fsp1e').textContent = 'Para pagar tudo, use Integral.'); }
      if (modo === 'int' && f <= 0) v = 0;
      const b = ev.submitter; if (b) b.disabled = true;
      const { error } = await sb.rpc('pagar_promo', { p_id: r.id, p_valor: v, p_data: d, p_obs: $('#fsp1o').value.trim() || null });
      if (error) { if (b) b.disabled = false; return ($('#fsp1e').textContent = error.message); }
      closeM(); toast(v ? `Pago ${brl(v)} · falta ${brl(f - v)}.` : comp ? `Promoção quitada${f > 0 ? ` · ${brl(comp)} descontados do pago a mais` : ' com o desconto do pago a mais'}.` : 'Promoção paga.'); render();
    });
    return;
  }
  if (e.type === 'click' && e.target.closest('[data-fspaga],[data-fsdesf]')) {
    const b = e.target.closest('[data-fspaga],[data-fsdesf]'), paga = !!b.dataset.fspaga, ids = (b.dataset.fspaga || b.dataset.fsdesf).split(',');
    if (!paga) {
      if (!confirm('Desfazer o pagamento destas promoções?')) return;
      const { error } = await sb.rpc('marcar_promos_pagas', { p_ids: ids, p_pago: false }); if (error) return toast(error.message);
      toast('Pagamento desfeito.'); return render();
    }
    // data em que o financeiro pagou (padrão: hoje)
    const tot = SEM.filter((r) => ids.includes(r.id)).reduce((s, r) => s + +r.valor, 0);
    modal(`<h2>Marcar como pago</h2><p class="sm mut" style="margin-top:0">${ids.length} promoç${ids.length > 1 ? 'ões' : 'ão'} · ${brl(tot)}</p>
      <form class="form" id="fspg"><label class="f">Data do pagamento<input id="fspgd" required value="${curta(today())}" ${DTA}></label><div class="err" id="fspge"></div>
      <div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Confirmar pagamento</button></div></form>`);
    $('#fspg').addEventListener('submit', async (ev) => {
      ev.preventDefault(); const d = lerData($('#fspgd').value); if (!d) return ($('#fspge').textContent = 'Confira a data (dd/mm/aa).');
      if (d > today()) return ($('#fspge').textContent = 'A data não pode ser no futuro.');
      const { error } = await sb.rpc('marcar_promos_pagas', { p_ids: ids, p_pago: true, p_data: d }); if (error) return ($('#fspge').textContent = error.message);
      closeM(); toast('Marcado como pago em ' + curta(d) + '.'); render();
    });
    return;
  }
  if (e.type !== 'click') return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'foprep') return preparar(render, false);
  if (b.id === 'forecalc') return preparar(render, true);
  if (b.id === 'fonovos') return preparar(render, true, true);
  if (b.id === 'fopagar') return formPagarSalarios(render, true);
  if (b.id === 'fodespagar') return formPagarSalarios(render, false);
  if (b.id === 'fodisp') return disparar(render);
  if (b.dataset.foit) return abrirItem(b.dataset.foit, render);
}
