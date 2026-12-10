/* Meu perfil: faturamento, contas, ticket médio, salário, comissão, total e calculadora.
   - STO (administração): % sobre o líquido de todas as equipes; vê também os perfis dos heads e dos closers.
   - Head (head): % sobre o líquido da própria equipe.
   - Closer: % sobre o líquido da equipe que atende (ou de todas, se geral), conforme as metas do mês que ele mesmo define:
     meta 1 → % da meta 1; meta 2 → soma o % da meta 2. As metas podem ser em contas ou em faturamento.
   Líquido = bruto − desconto. Percentuais em configurações; salários sigilosos (só a administração e o dono). Diretoria não tem este módulo. */
import { cardEvolucao } from '../evolucao.js';
import { sb } from '../sb.js';
import { vigentes, comissoesExtras } from '../calculo.js';
import { blocoPagamento } from './pagamento.js';
import { $, esc, ini, MES, today, toast, modal, closeM, lembrar, fdy } from '../ui.js';

const UI = lembrar('head', { lid: null, mes: null, calc: '', calcN: '' }, ['lid', 'mes']);
const brl = (v) => (v == null ? '—' : 'R$ ' + (+v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const brl0 = (v) => (v == null ? '—' : 'R$ ' + Math.round(+v).toLocaleString('pt-BR'));
const pct = (v) => (+v).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';
const numBR = (s) => (String(s).trim() === '' ? null : +String(s).trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
const nomeMes = (m) => `${MES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;
let C = null;

/* percentual de comissão do perfil para um mês, dado o faturamento bruto e as contas */
function pctDe(P, fat, n, metas) {
  if (P.tipo === 'head') return metas?.meta1 != null && n >= +metas.meta1 ? { p: P.comMeta, nivel: 'meta' } : { p: P.com, nivel: null };   // 12% · 15% com a meta de contas da equipe
  if (P.tipo !== 'closer') return { p: P.com, nivel: null };
  if (!metas || metas.meta1 == null) return { p: 0, nivel: 'sem' };
  const v = metas.unidade === 'contas' ? n : fat;
  if (metas.meta2 != null && v >= +metas.meta2) return { p: P.p1 + P.p2, nivel: 2 };
  if (v >= +metas.meta1) return { p: P.p1, nivel: 1 };
  return { p: 0, nivel: 0 };
}
function calcular(bruto, desc, p, sal) {
  const liq = bruto * (1 - desc / 100), comissao = liq * p / 100;
  return { liq, comissao, total: (sal || 0) + comissao };
}
const metaDoMes = (ms, m) => ms.some((x) => x.exata) ? (ms.find((x) => String(x.mes).slice(0, 7) === m) || null) : ms.filter((x) => String(x.mes).slice(0, 7) <= m).sort((a, b) => String(b.mes).localeCompare(String(a.mes)))[0] || null;
const fmtMeta = (u, v) => (v == null ? '—' : u === 'contas' ? `${(+v).toLocaleString('pt-BR')} contas` : brl0(v));

export async function paginaHead(ctx) {
  const perfil = ctx.perfil.perfil, admin = perfil === 'admin';
  const hoje = today(); UI.mes ||= hoje.slice(0, 7);
  const meses = [...Array(6)].map((_, i) => { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const [ld, eq, ag, rm, rmc, cf, st] = await Promise.all([
    perfil === 'closer' ? Promise.resolve({ data: [] }) : sb.from('liderancas').select('*').eq('ativo', true).order('nome'),
    sb.from('equipes').select('id, nome'),
    perfil === 'lider' ? Promise.resolve({ data: [] }) : sb.from('agentes').select('id, nome, escopo_equipe_id, rotulo, ativo, meta_agentes, fat_auxilios').eq('papel', 'closer').eq('ativo', true).order('nome'),
    perfil === 'closer' ? Promise.resolve({ data: [] }) : sb.from('remuneracao_lideranca').select('*'),
    perfil === 'lider' ? Promise.resolve({ data: [] }) : sb.from('remuneracao_closer').select('*'),
    sb.from('configuracoes').select('*').in('chave', ['head_comissao_pct', 'head_comissao_meta_pct', 'head_desconto_liquido_pct', 'closer_pct_meta1', 'closer_pct_meta2']),
    admin ? sb.from('remuneracao_conta').select('*').eq('perfil_id', ctx.perfil.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const cfg = Object.fromEntries((cf.data || []).map((x) => [x.chave, +x.valor]));
  const desc = cfg.head_desconto_liquido_pct ?? 10, p1 = cfg.closer_pct_meta1 ?? 2, p2 = cfg.closer_pct_meta2 ?? 2;
  const eqN = (id) => (eq.data || []).find((e) => e.id === id)?.nome || '';
  const heads = (ld.data || []).filter((x) => admin || x.id === ctx.perfil.lideranca_id)
    .map((x) => ({ id: x.id, tipo: 'head', nome: x.nome, equipe_id: x.equipe_id, papel: 'Head', escopo: eqN(x.equipe_id), com: cfg.head_comissao_pct ?? 12, comMeta: cfg.head_comissao_meta_pct ?? 15, sal: (rm.data || []).find((r) => r.lideranca_id === x.id)?.salario ?? null }));
  const closers = (ag.data || []).filter((x) => admin || x.id === ctx.perfil.agente_id)
    .map((x) => ({ id: x.id, tipo: 'closer', nome: x.nome, equipe_id: x.escopo_equipe_id, papel: 'Closer', escopo: x.escopo_equipe_id ? eqN(x.escopo_equipe_id) : (x.rotulo || 'todas as equipes'), metaAg: x.meta_agentes?.length ? x.meta_agentes : null, fatAux: !!x.fat_auxilios, p1, p2, sal: (rmc.data || []).find((r) => r.closer_id === x.id)?.salario ?? null }));
  const sto = admin ? [{ id: 'sto', tipo: 'sto', nome: ctx.perfil.nome, equipe_id: null, papel: 'STO', escopo: 'todas as equipes', com: st.data?.comissao_pct != null ? +st.data.comissao_pct : 0, sal: st.data?.salario ?? null }] : [];
  const opcoes = admin ? sto : [...heads, ...closers];
  if (!opcoes.length) return `<div class="card"><div class="empty">Sua conta não está vinculada a ${perfil === 'closer' ? 'um closer' : 'um head'}.</div></div>`;
  const P = opcoes.find((x) => x.id === UI.lid) || opcoes[0]; UI.lid = P.id;
  let metas = P.tipo === 'closer' ? ((await sb.from('metas_closer').select('*').eq('closer_id', P.id).order('mes')).data || []) : [];
  if (P.tipo === 'head') {   // meta de contas da equipe (planilha), no mesmo formato das metas do closer
    const Nn = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim().split(' ')[0];
    const { data: rr } = await sb.from('resultados_resumo').select('mes, chave, valor').like('chave', 'meta_equipe:%');
    metas = (rr || []).filter((r) => Nn(r.chave.slice(12)) === Nn(P.escopo)).map((r) => ({ mes: r.mes, unidade: 'contas', meta1: +r.valor, exata: true }));
  }

  // faturamento do escopo nos últimos 6 meses
  const desde = `${meses[meses.length - 1]}-01`;
  let rc = []; for (let i = 0; ; i += 1000) { let q = sb.from('resultados_contas').select('mes, faturamento, agente_id, auxiliar_id').gte('mes', desde); if (P.equipe_id && !P.fatAux) q = q.eq('equipe_id', P.equipe_id); const { data } = await q.order('id').range(i, i + 999); rc = rc.concat(data || []); if (!data || data.length < 1000) break; }
  const porMes = Object.fromEntries(meses.map((m) => [m, { fat: 0, n: 0 }]));
  // closer com regra: meta de contas só com os agentes escolhidos (contas em que ele foi auxílio); faturamento só dos auxílios, se marcado
  const contaN = (r) => (P.metaAg ? r.auxiliar_id === P.id && P.metaAg.includes(r.agente_id) : true);
  const contaF = (r) => (P.fatAux ? r.auxiliar_id === P.id : true);
  for (const r of rc) { const m = String(r.mes).slice(0, 7); if (porMes[m]) { if (contaF(r)) porMes[m].fat += +r.faturamento || 0; if (contaN(r)) porMes[m].n++; } }
  const M = porMes[UI.mes] || { fat: 0, n: 0 };
  const mt = metaDoMes(metas, UI.mes), herdada = mt && String(mt.mes).slice(0, 7) !== UI.mes;
  const pc = pctDe(P, M.fat, M.n, mt), R = calcular(M.fat, desc, pc.p, P.sal);
  // promoções: as do próprio head entram no total quando validadas; as da equipe aparecem para acompanhamento
  let PRm = [], PReq = [];
  if (P.tipo === 'head') {
    await sb.rpc('gerar_promocoes', { p_mes: `${UI.mes}-01` });
    const [pr, ags] = await Promise.all([sb.from('promo_registros').select('*, promocoes(nome)').eq('mes_pagamento', `${UI.mes}-01`).order('referencia'), sb.from('agentes').select('id, nome, equipe_id').eq('equipe_id', P.equipe_id)]);
    const vivos = (pr.data || []).filter((x) => !['recusada', 'cancelada'].includes(x.status));
    PRm = vivos.filter((x) => x.lideranca_id === P.id);
    PReq = vivos.filter((x) => x.agente_id && (ags.data || []).some((a) => a.id === x.agente_id)).map((x) => ({ ...x, nome: (ags.data || []).find((a) => a.id === x.agente_id)?.nome || '' }));
  } else if (P.tipo === 'closer') {
    // closer: campanhas de closers (contas em que entrou como auxílio) somam ao salário quando validadas
    await sb.rpc('gerar_promocoes', { p_mes: `${UI.mes}-01` });
    const { data: pr } = await sb.from('promo_registros').select('*, promocoes(nome)').eq('mes_pagamento', `${UI.mes}-01`).eq('agente_id', P.id).order('referencia');
    PRm = (pr || []).filter((x) => !['recusada', 'cancelada'].includes(x.status));
  }
  const promoOk = PRm.filter((x) => x.status === 'validada').reduce((s2, x) => s2 + +x.valor, 0), promoParc = PRm.filter((x) => x.status !== 'validada').reduce((s2, x) => s2 + +x.valor, 0);
  R.total += promoOk;
  const { data: CRG } = await sb.from('comissoes_regras').select('*');
  const EXT = P.tipo === 'sto' ? [] : comissoesExtras(vigentes(CRG, UI.mes, P.tipo === 'head' ? 'heads' : 'closers', P.equipe_id), M.n, M.fat);
  const extT = EXT.reduce((s2, x) => s2 + x.valor, 0); R.comissao += extT; R.total += extT;
  const kpi = (l2, v, n, cls = '') => `<div class="kpi ${cls}"><div class="l">${l2}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  // closer: auxílios, impacto na equipe e efetividade no mês
  let prodCl = '';
  if (P.tipo === 'closer') {
    const ini = `${UI.mes}-01`, fim = new Date(+UI.mes.slice(0, 4), +UI.mes.slice(5, 7), 0).toLocaleDateString('sv');
    let qa = sb.from('resultados_contas').select('auxiliar_id, faturamento').eq('mes', ini); if (P.equipe_id) qa = qa.eq('equipe_id', P.equipe_id);
    const [ra, cp] = await Promise.all([qa, sb.from('closers_produtividade').select('assumidas, espelhadas').eq('closer_id', P.id).gte('data', ini).lte('data', fim)]);
    const todas = ra.data || [], minhas = todas.filter((r) => r.auxiliar_id === P.id);
    const fatAux = minhas.reduce((s2, r) => s2 + (+r.faturamento || 0), 0), fatEq = todas.reduce((s2, r) => s2 + (+r.faturamento || 0), 0);
    const ass = (cp.data || []).reduce((s2, r) => s2 + (+r.assumidas || 0), 0), esp = (cp.data || []).reduce((s2, r) => s2 + (+r.espelhadas || 0), 0);
    const pc1 = (a2, b2) => (b2 ? Math.round(a2 / b2 * 1000) / 10 : null), f1 = (v) => (v == null ? '—' : String(v).replace('.', ',') + '%');
    prodCl = `<div class="card mb"><h2>Minha produtividade</h2><div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">
      ${kpi('Auxílios', minhas.length, `${brl0(fatAux)} em faturamento`, 'hl')}
      ${kpi('Impacto na equipe', f1(pc1(minhas.length, todas.length)), `das contas · ${f1(pc1(fatAux, fatEq))} do faturamento`)}
      ${kpi('Ligações assumidas', ass, esp ? `${esp} espelhada${esp > 1 ? 's' : ''}` : 'no mês')}
      ${kpi('Efetividade', f1(pc1(minhas.length, ass + esp)), ass + esp ? 'auxílios ÷ ligações assumidas e espelhadas' : 'sem ligações assumidas no mês')}</div></div>`;
  }
  // closer só vê o líquido: a calculadora recebe o líquido e o bruto fica só no cálculo (para a meta em faturamento)
  const soLiq = P.tipo === 'closer';
  C = { P, desc, mt, perfil: ctx.perfil.id, soLiq };
  if (UI.calc === '') UI.calc = M.fat ? String(Math.round(soLiq ? M.fat * (1 - desc / 100) : M.fat)) : '';
  if (UI.calcN === '') UI.calcN = String(M.n || '');

  const rotulo = (x) => (x.tipo === 'sto' ? 'Meu perfil (STO)' : `${x.papel} · ${x.nome}`);
  const regra = P.tipo === 'closer' ? `${pct(P.p1)} ao bater a meta 1 e mais ${pct(P.p2)} na meta 2` : P.tipo === 'head' ? `${pct(P.com)} (${pct(P.comMeta)} quando a equipe bate a meta de contas)` : `${pct(P.com)}`;
  const top = `<div class="top"><div><h1>${P.tipo === 'sto' || !admin ? 'Meu perfil' : 'Perfil · ' + esc(P.nome)}</h1><div class="sub">Faturamento ${P.equipe_id ? 'da equipe ' + esc(P.escopo) : 'de todas as equipes'}; comissão de ${regra} sobre o líquido${soLiq ? '' : ` (bruto − ${pct(desc)})`}.</div></div>
    <div class="ctrls">${opcoes.length > 1 ? `<select id="hlid" aria-label="Perfil">${opcoes.map((x) => `<option value="${x.id}" ${x.id === P.id ? 'selected' : ''}>${esc(rotulo(x))}</option>`).join('')}</select>` : ''}<select id="hmes" aria-label="Mês">${meses.map((m) => `<option value="${m}" ${m === UI.mes ? 'selected' : ''}>${nomeMes(m)}</option>`).join('')}</select></div></div>`;

  const cab = `<div class="card mb"><div class="row" style="gap:14px;flex-wrap:wrap"><span class="av" style="width:52px;height:52px;font-size:17px">${esc(ini(P.nome))}</span><div style="flex:1"><h2 style="margin:0">${esc(P.nome)}</h2><div class="sm mut">${P.papel} · ${esc(P.escopo)}</div></div>
</div></div>`;

  const nComissao = P.tipo !== 'closer' ? `${pct(pc.p)} do líquido`
    : pc.nivel === 'sem' ? 'defina as metas' : pc.nivel === 0 ? 'meta 1 ainda não batida' : `${pct(pc.p)} do líquido · meta ${pc.nivel} batida`;
  const blocos = `<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(11em,1fr))">
    ${soLiq ? kpi('Faturamento líquido', brl0(R.liq), nomeMes(UI.mes)) : kpi('Faturamento bruto', brl0(M.fat), nomeMes(UI.mes)) + kpi('Faturamento líquido', brl0(R.liq), `bruto − ${pct(desc)}`)}${P.tipo === 'sto' ? '' : kpi('Volume de contas', M.n) + kpi('Ticket médio', M.n ? brl0((soLiq ? R.liq : M.fat) / M.n) : '—')}</div>
    <div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(11em,1fr))">
    ${kpi('Salário fixo', P.sal == null ? '—' : brl(P.sal), P.sal == null ? 'ainda não definido' : '')}${kpi('Comissão', brl(R.comissao), nComissao + (extT ? ` · inclui ${EXT.map((x) => esc(x.nome) + ' ' + brl0(x.valor)).join(', ')}` : ''))}${PRm.length ? kpi('Promoções', brl(promoOk), promoParc ? `+ ${brl0(promoParc)} em validação` : 'validadas') : ''}${kpi('Valor total', brl(R.total), P.sal == null ? 'só a comissão, sem o salário' : 'salário + comissão' + (promoOk ? ' + promoções' : ''), 'hl')}</div>`;
  const STp = { andamento: ['em andamento', 'ln'], carencia: ['validação em andamento', 'yl'], validacao: ['validação em andamento', 'yl'], revisao: ['em revisão', 'co'], validada: ['validada', 'ok'] };
  const minhasPromos = P.tipo === 'closer' && PRm.length ? `<div class="card mb"><div class="row mb"><h2 style="margin:0">Promoções de ${nomeMes(UI.mes)}</h2><span class="sp"></span><span class="sm"><b>${brl0(promoOk)}</b> validadas${promoParc ? ` · <span class="mut">${brl0(promoParc)} em validação</span>` : ''}</span></div>
    ${PRm.map((x) => `<div class="prow"><div class="prt"><b>${esc(x.promocoes?.nome || '')}</b><span class="sm mut">${esc(x.detalhe || '')}${x.status === 'carencia' && x.libera_em ? ` · entra no salário em ${fdy(x.libera_em)}` : ''}</span></div><div class="prv"><b>${brl0(x.valor)}</b><span class="tag ${STp[x.status][1]}">${STp[x.status][0]}</span></div></div>`).join('')}</div>` : '';
  const eqPromos = P.tipo === 'head' && PReq.length ? `<div class="card mb"><div class="row mb"><h2 style="margin:0">Promoções da equipe</h2><span class="sp"></span><span class="sm"><b>${brl0(PReq.filter((x) => x.status === 'validada').reduce((s2, x) => s2 + +x.valor, 0))}</b> validadas · <span class="mut">${brl0(PReq.filter((x) => x.status !== 'validada').reduce((s2, x) => s2 + +x.valor, 0))} em validação</span></span></div>
    ${PReq.map((x) => `<div class="prow"><div class="prt"><b>${esc(x.nome)}</b><span class="sm">${esc(x.promocoes?.nome || '')}</span><span class="sm mut">${esc(x.detalhe || '')}</span></div><div class="prv"><b>${brl0(x.valor)}</b><span class="tag ${STp[x.status][1]}">${STp[x.status][0]}</span></div></div>`).join('')}</div>` : '';

  let metasCard = '';
  if (P.tipo === 'head') {
    const alvo = mt?.meta1, ok = alvo != null && M.n >= alvo, f = alvo ? Math.min(100, M.n / alvo * 100) : 0;
    metasCard = `<div class="card mb"><div class="row mb"><h2 style="margin:0">Meta da equipe em ${nomeMes(UI.mes)}</h2><span class="sp"></span><span class="tag ${ok ? 'ok' : 'ln'}">comissão de ${pct(ok ? P.comMeta : P.com)}</span></div>
      ${alvo != null ? `<div class="hmt"><div class="row"><b>${M.n} de ${alvo} contas</b><span class="sp"></span><span class="sm ${ok ? '' : 'mut'}">${ok ? 'meta batida' : `faltam ${alvo - M.n} conta${alvo - M.n === 1 ? '' : 's'} para ${pct(P.comMeta)}`}</span></div><div class="hbar"><i style="width:${f}%" class="${ok ? 'ok' : ''}"></i></div></div>`
        : `<div class="empty" style="padding:14px 0">A meta de contas da equipe deste mês ainda não veio da planilha. Sem meta, a comissão fica em ${pct(P.com)}.</div>`}</div>`;
  }
  if (P.tipo === 'closer') {
    const pode = admin || ctx.perfil.agente_id === P.id;
    const v = mt?.unidade === 'contas' ? M.n : M.fat;
    const barra = (n, alvo, p) => { const f = alvo ? Math.min(100, v / alvo * 100) : 0; const ok = alvo != null && v >= alvo;
      return `<div class="hmt"><div class="row"><b>Meta ${n}</b><span class="sp"></span><span class="sm ${ok ? '' : 'mut'}">${ok ? 'batida · ' : ''}${fmtMeta(mt?.unidade, alvo)} · ${pct(p)}</span></div><div class="hbar"><i style="width:${f}%" class="${ok ? 'ok' : ''}"></i></div><div class="sm mut">${alvo == null ? 'não definida' : ok ? 'Meta alcançada.' : `Falta${mt.unidade === 'contas' && Math.ceil(alvo - v) === 1 ? '' : 'm'} ${mt.unidade === 'contas' ? Math.ceil(alvo - v) + (Math.ceil(alvo - v) === 1 ? ' conta' : ' contas') : brl0(alvo - v)}.`}</div></div>`; };
    metasCard = `<div class="card mb"><div class="row mb"><h2 style="margin:0">Metas de ${nomeMes(UI.mes)}</h2><span class="sp"></span>${pode ? `<button class="btn s" id="hmetas">${mt && !herdada ? 'Alterar metas' : 'Definir metas'}</button>` : ''}</div>
      ${mt ? `${herdada ? `<p class="sm mut" style="margin-top:0">Usando as metas de ${nomeMes(String(mt.mes).slice(0, 7))}. Defina as deste mês se forem diferentes.</p>` : ''}<p class="sm" style="margin-top:0">Em ${mt.unidade === 'contas' ? 'contas' : 'faturamento'}: ${mt.unidade === 'contas' ? `${M.n} contas no mês${P.metaAg ? ' (só dos agentes da meta, com você como auxílio)' : ''}` : `${brl0(M.fat)} no mês${P.fatAux ? ' (das contas em que você entrou como auxílio)' : ''}`}.</p><div class="grid g2" style="gap:12px">${barra(1, mt.meta1 != null ? +mt.meta1 : null, P.p1)}${barra(2, mt.meta2 != null ? +mt.meta2 : null, P.p1 + P.p2)}</div>`
        : `<div class="empty" style="padding:14px 0">Nenhuma meta definida ainda. Sem meta, a comissão fica em zero.</div>`}</div>`;
  }

  const calc = `<div class="card"><h2>Calculadora de salário por faturamento</h2><p class="sm mut" style="margin-top:0">Digite um faturamento ${soLiq ? 'líquido' : 'bruto'} ${P.equipe_id ? 'da equipe' : 'das equipes'} para ver quanto fica.</p>
    <div class="form" style="max-width:420px"><div class="fr"><label class="f">Faturamento ${soLiq ? 'líquido' : 'bruto'} (R$)<input id="hcalc" class="hin" inputmode="numeric" value="${esc((+UI.calc || 0) ? (+UI.calc).toLocaleString('pt-BR') : '')}" placeholder="Ex.: 150.000"></label>
    ${(P.tipo === 'closer' && mt?.unidade === 'contas') || P.tipo === 'head' ? `<label class="f">Contas<input id="hcalcn" class="hin" inputmode="numeric" value="${esc(UI.calcN)}" placeholder="Ex.: 40"></label>` : ''}</div></div>
    <div class="hcal" id="hres">${linhasCalc()}</div></div>`;

  const hist = `<div class="card"><h2>Últimos 6 meses</h2><div class="scroll"><table class="t"><thead><tr><th>Mês</th><th class="r">Faturamento${soLiq ? ' líquido' : ''}</th>${P.tipo === 'sto' ? '' : '<th class="r">Contas</th>'}<th class="r">Comissão</th><th class="r">Total</th></tr></thead><tbody>
    ${meses.map((m) => { const p = porMes[m], pp = pctDe(P, p.fat, p.n, metaDoMes(metas, m)), r = calcular(p.fat, desc, pp.p, P.sal); return `<tr ${m === UI.mes ? 'class="sel"' : ''}><td>${MES[+m.slice(5) - 1].slice(0, 3)}/${m.slice(2, 4)}</td><td class="r">${brl0(soLiq ? r.liq : p.fat)}</td>${P.tipo === 'sto' ? '' : `<td class="r">${p.n}</td>`}<td class="r">${p.n || p.fat ? brl0(r.comissao) + (P.tipo === 'closer' ? ` <span class="mut">(${pct(pp.p)})</span>` : '') : '—'}</td><td class="r"><b>${p.n ? brl0(r.total) : '—'}</b></td></tr>`; }).join('')}
    </tbody></table></div></div>`;

  const pag = P.tipo === 'sto' || perfil !== 'admin' ? await blocoPagamento(ctx) : '';
  const evo = P.tipo === 'head' ? await cardEvolucao({ modo: 'head', equipeId: P.equipe_id, equipeNome: P.escopo }) : '';
  return `${top}${pag}${cab}${prodCl}${blocos}${metasCard}${minhasPromos}${evo}${eqPromos}<div class="grid g2">${calc}${hist}</div>`;
}

function linhasCalc() {
  const { P, desc, mt, soLiq } = C; const n = +UI.calcN || 0, v = soLiq ? (+UI.calc || 0) / (1 - desc / 100) : +UI.calc || 0;
  const pc = pctDe(P, v, n, mt), X = calcular(v, desc, pc.p, P.sal);
  const l = (a, b, f) => `<div class="${f ? 'tot' : ''}"><span>${a}</span><b>${b}</b></div>`;
  const rot = P.tipo !== 'closer' ? `Comissão (${pct(pc.p)} do líquido${pc.nivel === 'meta' ? ' · meta batida' : ''})`
    : pc.nivel === 'sem' ? 'Comissão (sem metas definidas)' : pc.nivel === 0 ? 'Comissão (abaixo da meta 1)' : `Comissão (${pct(pc.p)} · meta ${pc.nivel})`;
  return (soLiq ? l('Faturamento líquido', brl(X.liq)) : l('Faturamento bruto', brl(v)) + l(`Desconto (${pct(desc)})`, '− ' + brl(v - X.liq)) + l('Faturamento líquido', brl(X.liq)))
    + l(rot, brl(X.comissao)) + l('Salário fixo', P.sal == null ? 'não definido' : brl(P.sal)) + l('Total', brl(X.total), true);
}

const validoPct = (x) => x != null && !isNaN(x) && x >= 0 && x <= 100;
function formEditar(render) {
  const { P } = C;
  const salCampo = `<label class="f">Salário fixo${P.tipo === 'sto' ? '' : ' de ' + esc(P.nome)} (R$)<input id="esal" inputmode="decimal" value="${P.sal != null ? String(P.sal).replace('.', ',') : ''}" placeholder="Em branco se ainda não definido"></label>`;
  const extra = P.tipo === 'sto' ? `<label class="f">Minha comissão (% do líquido)<input id="ecom" inputmode="decimal" value="${String(P.com).replace('.', ',')}"></label><p class="sm mut" style="margin:0">Só você vê estes valores.</p>`
    : P.tipo === 'head' ? `<div class="fr"><label class="f">Comissão do head (% do líquido)<input id="ecom" inputmode="decimal" value="${String(P.com).replace('.', ',')}"></label><label class="f">Com a meta batida (%)<input id="ecomm" inputmode="decimal" value="${String(P.comMeta).replace('.', ',')}"></label><label class="f">Desconto do líquido (%)<input id="edes" inputmode="decimal" value="${String(C.desc).replace('.', ',')}"></label></div><p class="sm mut" style="margin:0">A comissão vale para todos os heads; o desconto vale para todos os perfis.</p>`
    : `<div class="fr"><label class="f">% ao bater a meta 1<input id="ep1" inputmode="decimal" value="${String(P.p1).replace('.', ',')}"></label><label class="f">% a mais na meta 2<input id="ep2" inputmode="decimal" value="${String(P.p2).replace('.', ',')}"></label></div><p class="sm mut" style="margin:0">Os percentuais valem para todos os closers.</p>`;
  modal(`<h2>${P.tipo === 'closer' ? 'Salário e comissão do closer' : 'Salário e percentuais'}</h2><form class="form" id="fedh">${salCampo}${extra}
    <div class="err" id="eerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#fedh').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const err = $('#eerr'); const sal = numBR($('#esal').value);
    if (sal != null && (isNaN(sal) || sal < 0)) return (err.textContent = 'Confira o salário.');
    const ops = [];
    if (P.tipo === 'sto') { const com = numBR($('#ecom').value); if (!validoPct(com)) return (err.textContent = 'Percentual entre 0 e 100.'); ops.push(sb.from('remuneracao_conta').upsert({ perfil_id: C.perfil, salario: sal, comissao_pct: com, atualizado_em: new Date().toISOString() })); }
    if (P.tipo === 'head') { const com = numBR($('#ecom').value), comm = numBR($('#ecomm').value), des = numBR($('#edes').value); if (!validoPct(com) || !validoPct(comm) || !validoPct(des)) return (err.textContent = 'Percentuais entre 0 e 100.');
      ops.push(sb.from('remuneracao_lideranca').upsert({ lideranca_id: P.id, salario: sal, atualizado_em: new Date().toISOString() }), sb.from('configuracoes').upsert([{ chave: 'head_comissao_pct', valor: com }, { chave: 'head_comissao_meta_pct', valor: comm }, { chave: 'head_desconto_liquido_pct', valor: des }])); }
    if (P.tipo === 'closer') { const a = numBR($('#ep1').value), b = numBR($('#ep2').value); if (!validoPct(a) || !validoPct(b)) return (err.textContent = 'Percentuais entre 0 e 100.');
      ops.push(sb.from('remuneracao_closer').upsert({ closer_id: P.id, salario: sal, atualizado_em: new Date().toISOString() }), sb.from('configuracoes').upsert([{ chave: 'closer_pct_meta1', valor: a }, { chave: 'closer_pct_meta2', valor: b }])); }
    const rs = await Promise.all(ops); const e2 = rs.find((r) => r.error); if (e2) return (err.textContent = e2.error.message);
    closeM(); toast('Salvo.'); render();
  });
}

function formMetas(render) {
  const { P, mt } = C; const u = mt?.unidade || 'contas';
  const val = (x) => (x == null ? '' : u === 'contas' ? String(+x) : (+x).toLocaleString('pt-BR'));
  modal(`<h2>Metas de ${nomeMes(UI.mes)}</h2><form class="form" id="fmet">
    <div class="f"><span>A meta é em</span><div class="row" style="gap:16px;margin-top:6px"><label class="row" style="gap:6px"><input type="radio" name="mu" value="contas" ${u === 'contas' ? 'checked' : ''} style="width:auto"> Número de contas</label><label class="row" style="gap:6px"><input type="radio" name="mu" value="faturamento" ${u === 'faturamento' ? 'checked' : ''} style="width:auto"> Faturamento (R$)</label></div></div>
    <div class="fr"><label class="f">Meta 1 <span class="mut">(${pct(P.p1)})</span><input id="m1" inputmode="decimal" value="${val(mt?.meta1)}"></label><label class="f">Meta 2 <span class="mut">(${pct(P.p1 + P.p2)} no total)</span><input id="m2" inputmode="decimal" value="${val(mt?.meta2)}" placeholder="Opcional"></label></div>
    <p class="sm mut" style="margin:0">Vale para ${nomeMes(UI.mes)} e para os meses seguintes até mudar. A comparação é com ${P.equipe_id ? 'a equipe ' + esc(P.escopo) : 'todas as equipes'}.</p>
    <div class="err" id="merr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#fmet').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const err = $('#merr');
    const un = document.querySelector('[name=mu]:checked').value, m1 = numBR($('#m1').value), m2 = numBR($('#m2').value);
    if (m1 == null || isNaN(m1) || m1 <= 0) return (err.textContent = 'Informe a meta 1.');
    if (m2 != null && (isNaN(m2) || m2 <= m1)) return (err.textContent = 'A meta 2 precisa ser maior que a meta 1.');
    const { error } = await sb.from('metas_closer').upsert({ closer_id: P.id, mes: UI.mes + '-01', unidade: un, meta1: m1, meta2: m2, atualizado_em: new Date().toISOString() });
    if (error) return (err.textContent = error.message);
    closeM(); toast('Metas salvas.'); UI.calcN = ''; render();
  });
}

export function acoesHead(e, ctx, render) {
  if (ctx.rota !== 'head') return;
  const t = e.target;
  if (e.type === 'input' && (t.id === 'hcalc' || t.id === 'hcalcn')) {
    const v = +t.value.replace(/\D/g, '') || 0;
    if (t.id === 'hcalc') { UI.calc = String(v); const pos = t.value.length - t.selectionStart; t.value = v ? v.toLocaleString('pt-BR') : ''; const p = Math.max(0, t.value.length - pos); t.setSelectionRange(p, p); } else UI.calcN = String(v || '');
    $('#hres').innerHTML = linhasCalc(); return;
  }
  if (e.type === 'change') { if (t.id === 'hlid') { UI.lid = t.value; UI.calc = ''; UI.calcN = ''; render(); } if (t.id === 'hmes') { UI.mes = t.value; UI.calc = ''; UI.calcN = ''; render(); } return; }
  if (e.type === 'click' && t.closest('#hmetas')) return formMetas(render);
}
