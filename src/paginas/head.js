/* Meu perfil: faturamento, contas, ticket médio, salário, comissão, total e calculadora.
   - STO (administração): % sobre o líquido de todas as equipes; vê também os perfis dos heads e dos closers.
   - Head (head): % sobre o líquido da própria equipe.
   - Closer: % sobre o líquido da equipe que atende (ou de todas, se geral); sobe quando a meta de contas da equipe é batida.
     Regra própria (Financeiro): % próprios, meta por agentes escolhidos e faturamento pelos auxílios (calculo.js · comissaoCloser).
   Líquido = bruto − desconto. Percentuais em configurações; salários sigilosos (só a administração e o dono). Diretoria não tem este módulo. */
import { tituloPromo } from '../titulo.js';
import { cardEvolucao } from '../evolucao.js';
import { sb } from '../sb.js';
import { vigentes, comissoesExtras, comissaoCloser } from '../calculo.js';
import { blocoPagamento } from './pagamento.js';
import { $, esc, ini, MES, today, toast, modal, closeM, lembrar, fdy } from '../ui.js';

const UI = lembrar('head', { lid: null, mes: null, calc: '', calcN: '', calcM: '' }, ['lid', 'mes']);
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
  // closer: metas = { bateu } (do mês ou da calculadora)
  return metas?.bateu ? { p: P.pM, nivel: 'meta' } : { p: P.pB, nivel: null };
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
    perfil === 'lider' ? Promise.resolve({ data: [] }) : sb.from('agentes').select('id, nome, escopo_equipe_id, rotulo, ativo, meta_agentes, fat_auxilios, meta_por_agente, pct_base, pct_meta').eq('papel', 'closer').eq('ativo', true).order('nome'),
    perfil === 'closer' ? Promise.resolve({ data: [] }) : sb.from('remuneracao_lideranca').select('*'),
    perfil === 'lider' ? Promise.resolve({ data: [] }) : sb.from('remuneracao_closer').select('*'),
    sb.from('configuracoes').select('*').in('chave', ['head_comissao_pct', 'head_comissao_meta_pct', 'head_desconto_liquido_pct', 'closer_pct_base', 'closer_pct_meta_equipe']),
    admin ? sb.from('remuneracao_conta').select('*').eq('perfil_id', ctx.perfil.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const cfg = Object.fromEntries((cf.data || []).map((x) => [x.chave, +x.valor]));
  const desc = cfg.head_desconto_liquido_pct ?? 10;
  const eqN = (id) => (eq.data || []).find((e) => e.id === id)?.nome || '';
  const heads = (ld.data || []).filter((x) => admin || x.id === ctx.perfil.lideranca_id)
    .map((x) => ({ id: x.id, tipo: 'head', nome: x.nome, equipe_id: x.equipe_id, papel: 'Head', escopo: eqN(x.equipe_id), com: cfg.head_comissao_pct ?? 12, comMeta: cfg.head_comissao_meta_pct ?? 15, sal: (rm.data || []).find((r) => r.lideranca_id === x.id)?.salario ?? null }));
  const closers = (ag.data || []).filter((x) => admin || x.id === ctx.perfil.agente_id)
    .map((x) => ({ id: x.id, tipo: 'closer', nome: x.nome, equipe_id: x.escopo_equipe_id, papel: 'Closer', escopo: x.escopo_equipe_id ? eqN(x.escopo_equipe_id) : (x.rotulo || 'todas as equipes'), metaAg: x.meta_agentes?.length ? x.meta_agentes : null, fatAux: !!x.fat_auxilios, ag: x, pB: x.pct_base != null ? +x.pct_base : cfg.closer_pct_base ?? 2, pM: x.pct_meta != null ? +x.pct_meta : cfg.closer_pct_meta_equipe ?? 3, sal: (rmc.data || []).find((r) => r.closer_id === x.id)?.salario ?? null }));
  const sto = admin ? [{ id: 'sto', tipo: 'sto', nome: ctx.perfil.nome, equipe_id: null, papel: 'STO', escopo: 'todas as equipes', com: st.data?.comissao_pct != null ? +st.data.comissao_pct : 0, sal: st.data?.salario ?? null }] : [];
  const opcoes = admin ? sto : [...heads, ...closers];
  if (!opcoes.length) return `<div class="card"><div class="empty">Sua conta não está vinculada a ${perfil === 'closer' ? 'um closer' : 'um head'}.</div></div>`;
  const P = opcoes.find((x) => x.id === UI.lid) || opcoes[0]; UI.lid = P.id;
  // a própria pessoa sem salário definido no Financeiro: vale o salário da ficha dela em Funcionários
  const proprio = (P.tipo === 'closer' && P.id === ctx.perfil.agente_id) || (P.tipo === 'head' && P.id === ctx.perfil.lideranca_id) || P.tipo === 'sto';
  if (P.sal == null && proprio) { const sf = await sb.rpc('meu_salario_ficha').then((r) => r.data, () => null); if (sf != null) P.sal = +sf; }
  let metas = [], RRall = [];
  if (P.tipo === 'closer') RRall = (await sb.from('resultados_resumo').select('mes, chave, valor').like('chave', 'meta_equipe:%')).data || [];
  if (P.tipo === 'head') {   // meta de contas da equipe (planilha), no mesmo formato das metas do closer
    const Nn = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim().split(' ')[0];
    const { data: rr } = await sb.from('resultados_resumo').select('mes, chave, valor').like('chave', 'meta_equipe:%');
    metas = (rr || []).filter((r) => Nn(r.chave.slice(12)) === Nn(P.escopo)).map((r) => ({ mes: r.mes, unidade: 'contas', meta1: +r.valor, exata: true }));
  }

  // faturamento do escopo nos últimos 6 meses
  const desde = `${meses[meses.length - 1]}-01`;
  let rc = []; for (let i = 0; ; i += 1000) { let q = sb.from('resultados_contas').select('mes, faturamento, agente_id, auxiliar_id, equipe_id').gte('mes', desde); if (P.equipe_id && P.tipo !== 'closer') q = q.eq('equipe_id', P.equipe_id); const { data } = await q.order('id').range(i, i + 999); rc = rc.concat(data || []); if (!data || data.length < 1000) break; }
  const porMes = Object.fromEntries(meses.map((m) => [m, { fat: 0, n: 0 }]));
  if (P.tipo === 'closer') {
    // closer: faturamento, contas e meta do mês pela regra dele (calculo.js · comissaoCloser)
    const Nn = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim().split(' ')[0];
    const nomesAg = P.metaAg ? Object.fromEntries(((await sb.from('agentes').select('id, nome').in('id', P.metaAg)).data || []).map((x) => [x.id, x.nome])) : {};
    for (const m of meses) {
      const metaEq = (id) => { const k = RRall.find((r) => String(r.mes).slice(0, 7) === m && Nn(r.chave.slice(12)) === Nn(eqN(id))); return k ? +k.valor : null; };
      const K = comissaoCloser(P.ag, rc.filter((r) => String(r.mes).slice(0, 7) === m), metaEq, (eq.data || []).map((e) => e.id), cfg, (id) => nomesAg[id] || '');
      porMes[m] = { fat: K.fat, n: K.n, K };
    }
  } else for (const r of rc) { const m = String(r.mes).slice(0, 7); if (porMes[m]) { porMes[m].fat += +r.faturamento || 0; porMes[m].n++; } }
  const M = porMes[UI.mes] || { fat: 0, n: 0 };
  const mt = P.tipo === 'closer' ? { bateu: !!M.K?.bateu } : metaDoMes(metas, UI.mes);
  const pc = pctDe(P, M.fat, M.n, mt), R = calcular(M.fat, desc, pc.p, P.sal);
  // promoções: as do próprio head entram no total quando validadas; as da equipe aparecem para acompanhamento
  let PRm = [], PReq = [];
  if (P.tipo === 'head') {
    await sb.rpc('gerar_promocoes', { p_mes: `${UI.mes}-01` });
    const [pr, ags] = await Promise.all([sb.from('promo_registros').select('*, promocoes(nome, pagamento)').eq('mes_pagamento', `${UI.mes}-01`).order('referencia'), sb.from('agentes').select('id, nome, equipe_id').eq('equipe_id', P.equipe_id)]);
    const vivos = (pr.data || []).filter((x) => !['recusada', 'cancelada'].includes(x.status));
    PRm = vivos.filter((x) => x.lideranca_id === P.id);
    PReq = vivos.filter((x) => x.agente_id && (ags.data || []).some((a) => a.id === x.agente_id)).map((x) => ({ ...x, nome: (ags.data || []).find((a) => a.id === x.agente_id)?.nome || '' }));
  } else if (P.tipo === 'closer') {
    // closer: campanhas de closers (contas em que entrou como auxílio) somam ao salário quando validadas
    await sb.rpc('gerar_promocoes', { p_mes: `${UI.mes}-01` });
    const { data: pr } = await sb.from('promo_registros').select('*, promocoes(nome, pagamento)').eq('mes_pagamento', `${UI.mes}-01`).eq('agente_id', P.id).order('referencia');
    PRm = (pr || []).filter((x) => !['recusada', 'cancelada'].includes(x.status));
  }
  const noSal = (x) => x.promocoes?.pagamento !== 'semanal';   // as da folha semanal são pagas na semana, fora do salário
  const promoOk = PRm.filter((x) => noSal(x) && x.status === 'validada').reduce((s2, x) => s2 + +x.valor, 0), promoParc = PRm.filter((x) => noSal(x) && x.status !== 'validada').reduce((s2, x) => s2 + +x.valor, 0);
  R.total += promoOk;
  const SEMh = PRm.filter((x) => !noSal(x) && x.status === 'validada'), semPg = SEMh.filter((x) => x.pago_em).reduce((s2, x) => s2 + +x.valor, 0), semAr = SEMh.filter((x) => !x.pago_em).reduce((s2, x) => s2 + +x.valor, 0);
  const { data: CRG } = await sb.from('comissoes_regras').select('*');
  const EXT = P.tipo === 'sto' ? [] : comissoesExtras(vigentes(CRG, UI.mes, P.tipo === 'head' ? 'heads' : 'closers', P.equipe_id), M.n, M.fat);
  const extT = EXT.reduce((s2, x) => s2 + x.valor, 0); R.comissao += extT; R.total += extT;
  const kpi = (l2, v, n, cls = '') => `<div class="kpi ${cls}"><div class="l">${l2}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  // closer: auxílios, impacto na equipe e efetividade no mês
  let prodCl = '';
  if (P.tipo === 'closer') {
    const ini = `${UI.mes}-01`, fim = new Date(+UI.mes.slice(0, 4), +UI.mes.slice(5, 7), 0).toLocaleDateString('sv');
    let qa = sb.from('resultados_contas').select('auxiliar_id, faturamento, data, agente_id, agente_nome, equipe_id, equipe_nome').eq('mes', ini); if (P.equipe_id) qa = qa.eq('equipe_id', P.equipe_id);
    const [ra, cp] = await Promise.all([qa, sb.from('closers_produtividade').select('assumidas, espelhadas').eq('closer_id', P.id).gte('data', ini).lte('data', fim)]);
    const todas = ra.data || [], minhas = todas.filter((r) => r.auxiliar_id === P.id);
    const idsAg = [...new Set(minhas.map((r) => r.agente_id).filter(Boolean))];
    const [nAg, nEq] = await Promise.all([idsAg.length ? sb.from('agentes').select('id, nome').in('id', idsAg) : { data: [] }, sb.from('equipes').select('id, nome')]);
    const nomeAg = (r) => (nAg.data || []).find((a2) => a2.id === r.agente_id)?.nome || r.agente_nome || '—', nomeEq = (r) => (nEq.data || []).find((e) => e.id === r.equipe_id)?.nome || r.equipe_nome || '—';
    const fatAux = minhas.reduce((s2, r) => s2 + (+r.faturamento || 0), 0), fatEq = todas.reduce((s2, r) => s2 + (+r.faturamento || 0), 0);
    const ass = (cp.data || []).reduce((s2, r) => s2 + (+r.assumidas || 0), 0), esp = (cp.data || []).reduce((s2, r) => s2 + (+r.espelhadas || 0), 0);
    const pc1 = (a2, b2) => (b2 ? Math.round(a2 / b2 * 1000) / 10 : null), f1 = (v) => (v == null ? '—' : String(v).replace('.', ',') + '%');
    prodCl = `<div class="card mb"><h2>Meus auxílios no mês</h2><div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">
      ${kpi('Auxílios', minhas.length, `${brl0(fatAux * (1 - desc / 100))} em faturamento líquido`, 'hl')}
      ${kpi('Impacto na equipe', f1(pc1(minhas.length, todas.length)), `das contas · ${f1(pc1(fatAux, fatEq))} do faturamento`)}
      ${kpi('Ligações assumidas', ass, esp ? `${esp} espelhada${esp > 1 ? 's' : ''}` : 'no mês')}
      ${kpi('Efetividade', f1(pc1(minhas.length, ass + esp)), ass + esp ? 'auxílios ÷ ligações assumidas e espelhadas' : 'sem ligações assumidas no mês')}</div>
      ${minhas.length ? `<details style="margin-top:14px"><summary style="cursor:pointer"><b>Ver as contas em que participei (${minhas.length})</b></summary>
        <div class="scroll" style="margin-top:8px"><table class="t"><thead><tr><th>Data</th><th>Agente</th><th>Equipe</th><th class="n">Faturamento líquido</th></tr></thead><tbody>
        ${[...minhas].sort((a2, b2) => String(b2.data || '').localeCompare(String(a2.data || ''))).map((r) => `<tr><td>${r.data ? fdy(r.data) : '—'}</td><td>${esc(nomeAg(r))}</td><td>${esc(nomeEq(r))}</td><td class="n">${r.faturamento != null ? brl0(+r.faturamento * (1 - desc / 100)) : '—'}</td></tr>`).join('')}
        </tbody></table></div></details>` : ''}</div>`;
  }
  // closer só vê o líquido: a calculadora recebe o líquido e o bruto fica só no cálculo (para a meta em faturamento)
  const soLiq = P.tipo === 'closer';
  C = { P, desc, mt, perfil: ctx.perfil.id, soLiq };
  if (UI.calc === '') UI.calc = M.fat ? String(Math.round(soLiq ? M.fat * (1 - desc / 100) : M.fat)) : '';
  if (UI.calcN === '') UI.calcN = String(M.n || '');
  if (UI.calcM === '') UI.calcM = M.K?.bateu ? '1' : '0';

  const rotulo = (x) => (x.tipo === 'sto' ? 'Meu perfil (STO)' : `${x.papel} · ${x.nome}`);
  const regra = P.tipo === 'closer' ? `${pct(P.pB)} (${pct(P.pM)} com a meta batida)` : P.tipo === 'head' ? `${pct(P.com)} (${pct(P.comMeta)} quando a equipe bate a meta de contas)` : `${pct(P.com)}`;
  const top = `<div class="top"><div><h1>${P.tipo === 'sto' || !admin ? 'Meu perfil' : 'Perfil · ' + esc(P.nome)}</h1><div class="sub">Faturamento ${P.fatAux ? 'das contas em que você entrou como auxílio' : P.equipe_id ? 'da equipe ' + esc(P.escopo) : 'de todas as equipes'}; comissão de ${regra} sobre o líquido${soLiq ? '' : ` (bruto − ${pct(desc)})`}.</div></div>
    <div class="ctrls">${opcoes.length > 1 ? `<select id="hlid" aria-label="Perfil">${opcoes.map((x) => `<option value="${x.id}" ${x.id === P.id ? 'selected' : ''}>${esc(rotulo(x))}</option>`).join('')}</select>` : ''}<select id="hmes" aria-label="Mês">${meses.map((m) => `<option value="${m}" ${m === UI.mes ? 'selected' : ''}>${nomeMes(m)}</option>`).join('')}</select></div></div>`;

  const cab = `<div class="card mb"><div class="row" style="gap:14px;flex-wrap:wrap"><span class="av" style="width:52px;height:52px;font-size:17px">${esc(ini(P.nome))}</span><div style="flex:1"><h2 style="margin:0">${esc(P.nome)}</h2><div class="sm mut">${P.papel} · ${esc(P.escopo)}</div></div>
</div></div>`;

  const nComissao = P.tipo !== 'closer' ? `${pct(pc.p)} do líquido` : `${pct(pc.p)} do líquido · ${M.K?.bateu ? 'meta batida' : 'meta não batida'}`;
  const blocos = `<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(11em,1fr))">
    ${soLiq ? kpi('Faturamento líquido', brl0(R.liq), nomeMes(UI.mes)) : kpi('Faturamento bruto', brl0(M.fat), nomeMes(UI.mes)) + kpi('Faturamento líquido', brl0(R.liq), `bruto − ${pct(desc)}`)}${P.tipo === 'sto' ? '' : kpi('Volume de contas', M.n) + kpi('Ticket médio', M.n ? brl0((soLiq ? R.liq : M.fat) / M.n) : '—')}</div>
    <div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(11em,1fr))">
    ${kpi('Salário fixo', P.sal == null ? '—' : brl(P.sal), P.sal == null ? 'ainda não definido' : '')}${kpi('Comissão', brl(R.comissao), nComissao + (extT ? ` · inclui ${EXT.map((x) => esc(x.nome) + ' ' + brl0(x.valor)).join(', ')}` : ''))}${PRm.length ? kpi('Promoções', brl(promoOk), promoParc ? `+ ${brl0(promoParc)} em validação` : 'validadas') : ''}${SEMh.length ? kpi('Folha semanal', brl(semPg + semAr), [semPg ? `${brl0(semPg)} recebido` : '', semAr ? `${brl0(semAr)} a receber` : ''].filter(Boolean).join(' · ') + ' · pago por semana, fora do salário') : ''}${kpi('Valor total', brl(R.total), P.sal == null ? 'só a comissão, sem o salário' : 'salário + comissão' + (promoOk ? ' + promoções' : ''), 'hl')}</div>`;
  const STp = { andamento: ['em andamento', 'ln'], carencia: ['validação em andamento', 'yl'], validacao: ['validação em andamento', 'yl'], revisao: ['em revisão', 'co'], validada: ['validada', 'ok'] };
  const minhasPromos = P.tipo === 'closer' && PRm.length ? `<div class="card mb"><div class="row mb"><h2 style="margin:0">Promoções de ${nomeMes(UI.mes)}</h2><span class="sp"></span><span class="sm"><b>${brl0(promoOk)}</b> no salário${SEMh.length ? ` · <b>${brl0(semPg + semAr)}</b> na folha semanal` : ''}${promoParc ? ` · <span class="mut">${brl0(promoParc)} em validação</span>` : ''}</span></div>
    ${PRm.map((x) => `<div class="prow"><div class="prt"><b>${esc(x.promocoes?.nome || '')}</b><span class="sm mut">${esc(x.detalhe || '')}${x.promocoes?.pagamento === 'semanal' ? ` · folha semanal${x.pago_em ? ` · paga em ${fdy(x.pago_em)}` : x.status === 'validada' ? ' · a receber' : ''}` : x.status === 'carencia' && x.libera_em ? ` · entra no salário em ${fdy(x.libera_em)}` : ''}</span></div><div class="prv"><b>${brl0(x.valor)}</b><span class="tag ${STp[x.status][1]}">${STp[x.status][0]}</span></div></div>`).join('')}</div>` : '';
  const eqPromos = P.tipo === 'head' && PReq.length ? `<div class="card mb"><div class="row mb"><h2 style="margin:0">Promoções da equipe</h2><span class="sp"></span><span class="sm"><b>${brl0(PReq.filter((x) => x.status === 'validada').reduce((s2, x) => s2 + +x.valor, 0))}</b> validadas · <span class="mut">${brl0(PReq.filter((x) => x.status !== 'validada').reduce((s2, x) => s2 + +x.valor, 0))} em validação</span></span></div>
    ${PReq.map((x) => `<div class="prow"><div class="prt"><b>${esc(x.nome)}</b><span class="sm">${esc(tituloPromo(x.promocoes?.nome, x.agente_id))}</span><span class="sm mut">${esc(x.detalhe || '')}</span></div><div class="prv"><b>${brl0(x.valor)}</b><span class="tag ${STp[x.status][1]}">${STp[x.status][0]}</span></div></div>`).join('')}</div>` : '';

  let metasCard = '';
  if (P.tipo === 'head') {
    const alvo = mt?.meta1, ok = alvo != null && M.n >= alvo, f = alvo ? Math.min(100, M.n / alvo * 100) : 0;
    metasCard = `<div class="card mb"><div class="row mb"><h2 style="margin:0">Meta da equipe em ${nomeMes(UI.mes)}</h2><span class="sp"></span><span class="tag ${ok ? 'ok' : 'ln'}">comissão de ${pct(ok ? P.comMeta : P.com)}</span></div>
      ${alvo != null ? `<div class="hmt"><div class="row"><b>${M.n} de ${alvo} contas</b><span class="sp"></span><span class="sm ${ok ? '' : 'mut'}">${ok ? 'meta batida' : `faltam ${alvo - M.n} conta${alvo - M.n === 1 ? '' : 's'} para ${pct(P.comMeta)}`}</span></div><div class="hbar"><i style="width:${f}%" class="${ok ? 'ok' : ''}"></i></div></div>`
        : `<div class="empty" style="padding:14px 0">A meta de contas da equipe deste mês ainda não veio da planilha. Sem meta, a comissão fica em ${pct(P.com)}.</div>`}</div>`;
  }
  if (P.tipo === 'closer') {
    const K = M.K, barra = (rot, n, alvo) => { const ok = alvo != null && n >= alvo, f = alvo ? Math.min(100, n / alvo * 100) : 0;
      return `<div class="hmt"><div class="row"><b>${esc(rot)}</b><span class="sp"></span><span class="sm ${ok ? '' : 'mut'}">${n} de ${alvo ?? '—'} contas${ok ? ' · batida' : ''}</span></div><div class="hbar"><i style="width:${f}%" class="${ok ? 'ok' : ''}"></i></div></div>`; };
    metasCard = `<div class="card mb"><div class="row mb"><h2 style="margin:0">Meta de ${nomeMes(UI.mes)}</h2><span class="sp"></span><span class="tag ${K.bateu ? 'ok' : 'ln'}">comissão de ${pct(K.bateu ? P.pM : P.pB)}</span></div>
      ${K.porAgente ? `<p class="sm" style="margin-top:0">${K.meta ? `Cada agente precisa chegar a ${K.meta} contas com você como auxílio para a comissão subir para ${pct(P.pM)}.` : 'A meta por agente ainda não foi definida no Financeiro.'}</p><div class="grid g2" style="gap:12px">${K.porAgente.map((x) => barra(x.nome || 'Agente', x.n, K.meta)).join('')}</div>`
        : K.meta != null ? `<p class="sm" style="margin-top:0">Quando ${P.equipe_id ? 'a equipe' : 'as equipes'} batem a meta de contas da planilha, a comissão sobe para ${pct(P.pM)}.</p>${barra(P.equipe_id ? 'Meta da equipe' : 'Meta das equipes somadas', K.n, K.meta)}`
        : `<div class="empty" style="padding:14px 0">A meta de contas deste mês ainda não veio da planilha. Sem meta, a comissão fica em ${pct(P.pB)}.</div>`}
      ${P.fatAux ? `<p class="sm mut" style="margin:8px 0 0">O faturamento da comissão é o das contas em que você entrou como auxílio.</p>` : ''}</div>`;
  }

  const calc = `<div class="card"><h2>Calculadora de salário por faturamento</h2><p class="sm mut" style="margin-top:0">Digite um faturamento ${soLiq ? 'líquido' : 'bruto'} ${P.equipe_id ? 'da equipe' : 'das equipes'} para ver quanto fica.</p>
    <div class="form" style="max-width:420px"><div class="fr"><label class="f">Faturamento ${soLiq ? 'líquido' : 'bruto'} (R$)<input id="hcalc" class="hin" inputmode="numeric" value="${esc((+UI.calc || 0) ? (+UI.calc).toLocaleString('pt-BR') : '')}" placeholder="Ex.: 150.000"></label>
    ${P.tipo === 'head' ? `<label class="f">Contas<input id="hcalcn" class="hin" inputmode="numeric" value="${esc(UI.calcN)}" placeholder="Ex.: 40"></label>` : P.tipo === 'closer' ? `<label class="f">Meta<select id="hcalcm"><option value="0" ${UI.calcM === '1' ? '' : 'selected'}>não batida (${pct(P.pB)})</option><option value="1" ${UI.calcM === '1' ? 'selected' : ''}>batida (${pct(P.pM)})</option></select></label>` : ''}</div></div>
    <div class="hcal" id="hres">${linhasCalc()}</div></div>`;

  const hist = `<div class="card"><h2>Últimos 6 meses</h2><div class="scroll"><table class="t"><thead><tr><th>Mês</th><th class="r">Faturamento${soLiq ? ' líquido' : ''}</th>${P.tipo === 'sto' ? '' : '<th class="r">Contas</th>'}<th class="r">Comissão</th><th class="r">Total</th></tr></thead><tbody>
    ${meses.map((m) => { const p = porMes[m], pp = pctDe(P, p.fat, p.n, P.tipo === 'closer' ? { bateu: !!p.K?.bateu } : metaDoMes(metas, m)), r = calcular(p.fat, desc, pp.p, P.sal); return `<tr ${m === UI.mes ? 'class="sel"' : ''}><td>${MES[+m.slice(5) - 1].slice(0, 3)}/${m.slice(2, 4)}</td><td class="r">${brl0(soLiq ? r.liq : p.fat)}</td>${P.tipo === 'sto' ? '' : `<td class="r">${p.n}</td>`}<td class="r">${p.n || p.fat ? brl0(r.comissao) + (P.tipo === 'closer' ? ` <span class="mut">(${pct(pp.p)})</span>` : '') : '—'}</td><td class="r"><b>${p.n ? brl0(r.total) : '—'}</b></td></tr>`; }).join('')}
    </tbody></table></div></div>`;

  const pag = P.tipo === 'sto' || perfil !== 'admin' ? await blocoPagamento(ctx) : '';
  const evo = P.tipo === 'head' ? await cardEvolucao({ modo: 'head', equipeId: P.equipe_id, equipeNome: P.escopo }) : '';
  return `${top}${pag}${cab}${prodCl}${blocos}${metasCard}${minhasPromos}${evo}${eqPromos}<div class="grid g2">${calc}${hist}</div>`;
}

function linhasCalc() {
  const { P, desc, mt, soLiq } = C; const n = +UI.calcN || 0, v = soLiq ? (+UI.calc || 0) / (1 - desc / 100) : +UI.calc || 0;
  const pc = pctDe(P, v, n, P.tipo === 'closer' ? { bateu: UI.calcM === '1' } : mt), X = calcular(v, desc, pc.p, P.sal);
  const l = (a, b, f) => `<div class="${f ? 'tot' : ''}"><span>${a}</span><b>${b}</b></div>`;
  const rot = P.tipo !== 'closer' ? `Comissão (${pct(pc.p)} do líquido${pc.nivel === 'meta' ? ' · meta batida' : ''})`
    : `Comissão (${pct(pc.p)} · meta ${pc.nivel === 'meta' ? 'batida' : 'não batida'})`;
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


export function acoesHead(e, ctx, render) {
  if (ctx.rota !== 'head') return;
  const t = e.target;
  if (e.type === 'input' && (t.id === 'hcalc' || t.id === 'hcalcn')) {
    const v = +t.value.replace(/\D/g, '') || 0;
    if (t.id === 'hcalc') { UI.calc = String(v); const pos = t.value.length - t.selectionStart; t.value = v ? v.toLocaleString('pt-BR') : ''; const p = Math.max(0, t.value.length - pos); t.setSelectionRange(p, p); } else UI.calcN = String(v || '');
    $('#hres').innerHTML = linhasCalc(); return;
  }
  if (e.type === 'change' && t.id === 'hcalcm') { UI.calcM = t.value; $('#hres').innerHTML = linhasCalc(); return; }
  if (e.type === 'change') { if (t.id === 'hlid') { UI.lid = t.value; UI.calc = ''; UI.calcN = ''; UI.calcM = ''; render(); } if (t.id === 'hmes') { UI.mes = t.value; UI.calc = ''; UI.calcN = ''; UI.calcM = ''; render(); } return; }
}
