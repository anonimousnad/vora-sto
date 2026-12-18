/* Perfil do agente: resultado do mês, salário (regra única dos agentes, a definir pela administração),
   calculadora e os últimos feedbacks já aplicados. O agente vê só o próprio; a administração escolhe o agente para conferir. */
import { tituloPromo } from '../titulo.js';
import { cardEvolucao } from '../evolucao.js';
import { sb } from '../sb.js';
import { vigentes, comissoesExtras, planoAgente, rotuloFaixa } from '../calculo.js';
import { blocoPagamento } from './pagamento.js';
import { pote } from './pote.js';
import { $, esc, ini, hm, MES, today, fd, fdy, toast, modal, closeM, lembrar } from '../ui.js';
import { cardDatasOuro } from '../datasouro.js';

const UI = lembrar('eu', { ag: null, mes: null, calc: '', calcN: '', fb: null }, ['ag', 'mes']);
const brl = (v) => (v == null ? '—' : 'R$ ' + (+v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const brl0 = (v) => (v == null ? '—' : 'R$ ' + Math.round(+v).toLocaleString('pt-BR'));
const pct = (v) => (+v).toLocaleString('pt-BR', { maximumFractionDigits: 3 }) + '%';
const numBR = (s) => (String(s).trim() === '' ? null : +String(s).trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
const nomeMes = (m) => `${MES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;
let C = null, FBS = [], CALCH = null;

/* o agente ganha sobre o faturamento bruto: a calculadora recebe o faturamento */
function calcular(liq, regra, n = 0) {
  const P = planoAgente(regra, n, liq), com = P.comissao + P.goalTot;
  return { liq, com, P, total: (regra?.salario != null ? +regra.salario : 0) + com };
}

export async function paginaEu(ctx) {
  const admin = ctx.perfil.perfil === 'admin';
  const hoje = today(); UI.mes ||= hoje.slice(0, 7);
  const meses = [...Array(6)].map((_, i) => { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const [ag, eq, ld, cf, rg] = await Promise.all([
    admin ? sb.from('agentes').select('id, nome, equipe_id, ativo').eq('papel', 'agente').eq('ativo', true).order('nome') : sb.from('agentes').select('id, nome, equipe_id, ativo, agente_nomes(nome)').eq('id', ctx.perfil.agente_id),
    sb.from('equipes').select('id, nome'),
    sb.from('liderancas').select('id, nome, equipe_id').eq('ativo', true),
    sb.from('configuracoes').select('*').in('chave', ['head_desconto_liquido_pct', 'meta_individual']),
    sb.from('remuneracao_agente_regra').select('*').maybeSingle(),
  ]);
  const lista = ag.data || [];
  if (!lista.length) return '<div class="card"><div class="empty">Sua conta não está vinculada a um agente.</div></div>';
  const a = lista.find((x) => x.id === UI.ag) || lista[0]; UI.ag = a.id;
  const cfg = Object.fromEntries((cf.data || []).map((x) => [x.chave, +x.valor]));
  const desc = cfg.head_desconto_liquido_pct ?? 10, ref = cfg.meta_individual ?? 7;
  const temFx = Array.isArray(rg.data?.faixas) && rg.data.faixas.length > 0;
  // salário próprio do agente (Financeiro) vale sobre o padrão da regra
  const { data: RAp } = await sb.from('remuneracao_agente').select('salario').eq('agente_id', a.id).maybeSingle();
  // salário: próprio (Financeiro) → da ficha em Funcionários → padrão da regra dos agentes
  const sFicha = RAp?.salario != null ? null : (await sb.rpc('meu_salario_ficha').then((r) => r.data, () => null));
  if (RAp?.salario != null) rg.data = { ...(rg.data || {}), salario: +RAp.salario };
  else if (sFicha != null) rg.data = { ...(rg.data || {}), salario: +sFicha };
  const regra = rg.data && (rg.data.salario != null || rg.data.comissao_pct != null || temFx) ? { salario: rg.data.salario, comissao_pct: rg.data.comissao_pct != null ? +rg.data.comissao_pct : null, faixas: temFx ? rg.data.faixas : null, goals: rg.data.goals || [] } : null;
  const eqNome = (eq.data || []).find((e) => e.id === a.equipe_id)?.nome || '';
  const head = (ld.data || []).find((l) => l.equipe_id === a.equipe_id)?.nome;

  const desde = `${meses[meses.length - 1]}-01`, fim = (() => { const [y, m] = UI.mes.split('-').map(Number); return `${UI.mes}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`; })();
  // antes de dezembro/2026 as promoções foram pagas fora do sistema: só o total recebido no mês
  const ANTIGO = UI.mes < '2026-12';
  if (!ANTIGO) await sb.rpc('gerar_promocoes', { p_mes: `${UI.mes}-01` });
  const [rc, pd, fb, pr, ocd, ph] = await Promise.all([
    sb.from('resultados_contas').select('mes, faturamento').eq('agente_id', a.id).gte('mes', desde).order('id').range(0, 4999),
    sb.from('produtividade_dia').select('tempo').eq('agente_id', a.id).gte('data', `${UI.mes}-01`).lte('data', fim),
    sb.from('feedbacks').select('*').eq('agente_id', a.id).eq('status', 'aplicado').order('aplicado_em', { ascending: false }).limit(10),
    sb.from('promo_registros').select('*, promocoes(nome, pagamento)').eq('agente_id', a.id).eq('mes_pagamento', `${UI.mes}-01`).order('referencia'),
    sb.from('ocorrencias').select('id, data_auditoria, mes_desconto, parcelas, desconto, providencia').eq('agente_id', a.id).gt('desconto', 0).gte('data_auditoria', new Date(+UI.mes.slice(0, 4), +UI.mes.slice(5, 7) - 13, 1).toLocaleDateString('sv')).lte('data_auditoria', new Date(+UI.mes.slice(0, 4), +UI.mes.slice(5, 7), 0).toLocaleDateString('sv')),
    ANTIGO ? sb.from('promo_historico').select('total').eq('agente_id', a.id).eq('mes', `${UI.mes}-01`).limit(1) : Promise.resolve({ data: null })
  ]);
  // mesma regra da folha: multa parcelada entra uma parcela por mês; multa já descontada em outro mês (mes_desconto) não entra de novo
  const mesesEntre = (x, y) => (+y.slice(0, 4) - +x.slice(0, 4)) * 12 + (+y.slice(5, 7) - +x.slice(5, 7));
  const OCD = (ocd.data || []).map((o) => { const n = Math.max(1, +o.parcelas || 1), k = mesesEntre(o.mes_desconto || o.data_auditoria, `${UI.mes}-01`); if (k < 0 || k >= n) return null;
    const base = Math.floor((+o.desconto / n) * 100) / 100; return { ...o, desconto: k === n - 1 ? Math.round((+o.desconto - base * (n - 1)) * 100) / 100 : base, parcela: n > 1 ? `${k + 1}/${n}` : '' }; }).filter(Boolean);
  const descOc = OCD.reduce((s, o) => s + +o.desconto, 0);
  const PR = ANTIGO ? [] : (pr.data || []).filter((x) => !['recusada', 'cancelada'].includes(x.status));
  // promoções da folha semanal são pagas na semana: aparecem na lista, mas não somam no salário
  const noSal = (x) => x.promocoes?.pagamento !== 'semanal';
  // folha semanal: validadas no mês, já pagas (com data) e a receber
  const SEM = PR.filter((x) => !noSal(x) && x.status === 'validada'), semPago = SEM.filter((x) => x.pago_em).reduce((s, x) => s + +x.valor, 0), semAReceber = SEM.filter((x) => !x.pago_em).reduce((s, x) => s + +x.valor, 0);
  const promoOk = ANTIGO ? +(ph.data?.[0]?.total || 0) : PR.filter((x) => noSal(x) && x.status === 'validada').reduce((s, x) => s + +x.valor, 0), promoParc = PR.filter((x) => noSal(x) && x.status !== 'validada').reduce((s, x) => s + +x.valor, 0);
  const porMes = Object.fromEntries(meses.map((m) => [m, { fat: 0, n: 0 }]));
  for (const r of rc.data || []) { const m = String(r.mes).slice(0, 7); if (porMes[m]) { porMes[m].fat += +r.faturamento || 0; porMes[m].n++; } }
  const M = porMes[UI.mes] || { fat: 0, n: 0 }, liqMes = M.fat, R = calcular(liqMes, regra, M.n);
  R.total += promoOk - descOc;
  const { data: CRG } = await sb.from('comissoes_regras').select('*');
  const EXT = regra ? comissoesExtras(vigentes(CRG, UI.mes, 'agentes', a.equipe_id), M.n, M.fat) : [];
  const extT = EXT.reduce((s2, x) => s2 + x.valor, 0); R.com += extT; R.total += extT;
  const P = pd.data || [], tMed = P.length ? P.reduce((s, x) => s + x.tempo, 0) / P.length : null;
  FBS = fb.data || [];
  C = { desc, regra, promo: promoOk };
  if (UI.calc === '') UI.calc = liqMes ? String(Math.round(liqMes)) : '';
  if (UI.calcN === '') UI.calcN = String(M.n || 0);

  const kpi = (l2, v, n, cls = '') => `<div class="kpi ${cls}"><div class="l">${l2}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  const top = `<div class="top"><div><h1>${admin ? 'Perfil do agente' : 'Meu perfil'}</h1><div class="sub">Resultado e salário${admin ? ' do jeito que o agente vê' : ''}.</div></div>
    <div class="ctrls">${admin ? `<select id="eag" aria-label="Agente">${lista.map((x) => `<option value="${x.id}" ${x.id === a.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select>` : ''}<select id="emes" aria-label="Mês">${meses.map((m) => `<option value="${m}" ${m === UI.mes ? 'selected' : ''}>${nomeMes(m)}</option>`).join('')}</select></div></div>`;
  const cab = `<div class="card mb"><div class="row" style="gap:14px;flex-wrap:wrap"><span class="av" style="width:52px;height:52px;font-size:17px">${esc(ini(a.nome))}</span><div style="flex:1"><h2 style="margin:0">${esc(a.nome)}</h2><div class="sm mut">Agente · ${esc(eqNome)}${head ? ' · Head ' + esc(head) : ''}</div></div>
</div></div>`;
  const resultado = `<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">
    ${kpi('Contas', M.n, `referência ${ref} · ${nomeMes(UI.mes)}`, 'hl')}${kpi('Faturamento', brl0(liqMes))}${kpi('Ticket médio', M.n ? brl0(liqMes / M.n) : '—')}${kpi('Tempo falado médio', hm(tMed), P.length ? `${P.length} dia${P.length > 1 ? 's' : ''} com atividade` : 'sem atividade no mês')}</div>`;
  const salario = regra ? `<div class="kpis mb k3">
    ${kpi('Salário fixo', regra.salario != null ? brl(regra.salario) : '—')}${kpi('Comissão', brl(R.com), (R.P.faixas ? `${pct(R.P.pct)} do líquido${R.P.goalTot ? ` + GOALs ${brl0(R.P.goalTot)}` : ''}` : regra.comissao_pct != null ? `${pct(regra.comissao_pct)} do líquido` : '') + (extT ? ` · inclui ${EXT.map((x) => esc(x.nome) + ' ' + brl0(x.valor)).join(', ')}` : ''))}${descOc ? kpi('Descontos', '− ' + brl(descOc), `${OCD.length} ocorrência${OCD.length > 1 ? 's' : ''} no mês`) : ''}${ANTIGO ? '' : kpi('Promoções', brl(promoOk), promoParc ? `+ ${brl0(promoParc)} em validação` : 'validadas no mês')}${SEM.length ? kpi('Folha semanal', brl(semPago + semAReceber), [semPago ? `${brl0(semPago)} recebido` : '', semAReceber ? `${brl0(semAReceber)} a receber` : ''].filter(Boolean).join(' · ') + ' · pago por semana, fora do salário') : ''}${kpi(`Valor total<button class="kcalc" id="ecalcab" title="Calculadora de salário" aria-label="Abrir a calculadora de salário"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><rect x="8" y="6" width="8" height="3" rx=".5"/><path d="M8.5 13h.01M12 13h.01M15.5 13h.01M8.5 16.5h.01M12 16.5h.01M15.5 16.5h.01"/></svg></button>`, brl(R.total), 'salário + comissão + promoções', 'hl')}</div>`
    : `<div class="card mb"><div class="row" style="gap:10px"><b>Salário</b><span class="sm mut">A regra salarial dos agentes ainda vai ser definida. Quando estiver pronta, o valor aparece aqui.</span></div></div>`;
  const PL = R.P, falt = (x) => `${x} conta${x === 1 ? '' : 's'}`;
  const plano = regra && PL.faixas ? `<div class="card mb plc"><div class="row mb" style="gap:8px;flex-wrap:wrap"><h2 style="margin:0">Meu plano de comissão</h2><span class="sp"></span>
      ${PL.proxF || PL.proxG ? `<span class="tag yl">${[PL.proxF ? `faltam ${falt(PL.proxF.min - M.n)} para ${pct(PL.proxF.pct)}` : '', PL.proxG ? `${PL.proxF && PL.proxG.contas === PL.proxF.min ? 'e' : `faltam ${falt(PL.proxG.contas - M.n)} para`} +${brl0(PL.proxG.valor)} de GOAL` : ''].filter(Boolean).join(' ')}</span>` : '<span class="tag ok">faixa máxima e todos os GOALs</span>'}</div>
    <div class="pld">${PL.faixas.map((f, i) => { const ate = PL.faixas[i + 1]?.min ?? Infinity, gs = PL.goalsTodos.filter((x) => x.contas >= f.min && x.contas < ate), on = f === PL.atual, ok = M.n >= f.min;
      return `<div class="pli ${on ? 'on' : ok ? 'ok' : ''}"><b>${pct(f.pct)}</b><span>${rotuloFaixa(PL.faixas, f)}</span>${gs.map((g) => `<span class="plg ${M.n >= g.contas ? 'ok' : ''}">GOAL ${g.contas === f.min ? '' : `${g.contas} contas `}${brl0(g.valor)}${M.n >= g.contas ? ' ✓' : ''}</span>`).join('')}</div>`; }).join('')}</div></div>` : '';
  const ST = { andamento: ['em andamento', 'ln'], carencia: ['validação em andamento', 'yl'], validacao: ['validação em andamento', 'yl'], revisao: ['em revisão', 'co'], validada: ['validada', 'ok'] };
  const promos = PR.length ? `<div class="card mb"><div class="row mb"><h2 style="margin:0">Promoções de ${nomeMes(UI.mes)}</h2><span class="sp"></span><span class="sm"><b>${brl(promoOk)}</b> no salário${SEM.length ? ` · <b>${brl(semPago + semAReceber)}</b> na folha semanal` : ''}${promoParc ? ` · <span class="mut">${brl(promoParc)} em validação (parcial)</span>` : ''}</span></div>
    ${PR.map((x) => `<div class="prow"><div class="prt"><b>${esc(tituloPromo(x.promocoes?.nome, x.agente_id))}</b><span class="sm mut">${esc(x.detalhe || '')}${x.promocoes?.pagamento === 'semanal' ? ` · folha semanal${x.pago_em ? ` · paga em ${fdy(x.pago_em)}` : x.status === 'validada' ? ' · a receber' : ''}` : x.status === 'carencia' && x.libera_em ? ` · entra no salário em ${fdy(x.libera_em)}` : ''}</span></div><div class="prv"><b>${brl0(x.valor)}</b><span class="tag ${ST[x.status][1]}">${ST[x.status][0]}</span></div></div>`).join('')}</div>` : '';
  CALCH = regra ? () => `<h2>Calculadora de salário</h2><p class="sm mut" style="margin-top:0">Digite um faturamento${regra.faixas ? ' e as contas' : ''} para ver quanto fica.</p>
    <div class="form" style="max-width:420px"><div class="fr"><label class="f">Faturamento (R$)<input id="ecalc" class="hin" inputmode="numeric" value="${esc((+UI.calc || 0) ? (+UI.calc).toLocaleString('pt-BR') : '')}" placeholder="Ex.: 10.000"></label>${regra.faixas ? `<label class="f">Contas<input id="ecalcn" class="hin" inputmode="numeric" value="${esc(UI.calcN)}"></label>` : ''}</div></div>
    <div class="hcal" id="eres">${linhas()}</div><div class="foot"><button class="btn" data-close>Fechar</button></div>` : null;
  const fbs = `<div class="card"><h2>Últimos feedbacks</h2>${FBS.length ? `<div class="list">${FBS.map((f) => `<button class="li efb" data-efb="${f.id}"><span class="dot ${f.conteudo?.tipo === 'Positivo' || f.titulo === 'Positivo' ? 'k' : ''}"></span><span class="tx"><b class="sm">${esc(f.conteudo?.tipo || f.titulo)}</b>${f.conteudo?.grupo ? ` <span class="tag ln">${f.conteudo.grupo.tipo === 'time' ? 'Alinhamento do time' : 'Em grupo'}</span>` : ''}<span class="sm mut"> · ${f.aplicado_em ? fdy(f.aplicado_em) : ''}</span><div class="sm">${esc(f.conteudo?.ideia || '')}</div></span><span class="sm mut">Ver</span></button>`).join('')}</div>` : '<div class="empty">Nenhum feedback aplicado ainda.</div>'}</div>`;
  const pag = admin ? '' : await blocoPagamento(ctx);
  const evo = await cardEvolucao({ modo: 'eu', agente: a });
  return `${top}${cab}${resultado}${salario}${pag}${plano}${promos}${evo}`;
}

function linhas() {
  const { regra } = C; const v = +UI.calc || 0, X = calcular(v, regra, +UI.calcN || 0);
  const l = (a, b, f) => `<div class="${f ? 'tot' : ''}"><span>${a}</span><b>${b}</b></div>`;
  return l('Faturamento', brl(v))
    + (X.P.faixas ? l(`Comissão (${pct(X.P.pct)} · ${+UI.calcN || 0} contas)`, brl(X.P.comissao)) + (X.P.goalTot ? l(`GOALs (${X.P.goals.map((g) => g.contas).join(', ')} contas)`, brl(X.P.goalTot)) : '') : l(`Comissão${regra.comissao_pct != null ? ` (${pct(regra.comissao_pct)})` : ''}`, brl(X.com))) + l('Salário fixo', regra.salario != null ? brl(regra.salario) : '—') + (C.promo ? l('Promoções validadas', brl(C.promo)) : '') + l('Total', brl(X.total + (C.promo || 0)), true);
}

import { limpar } from './documentos.js';
function verFeedback(id) { const f = FBS.find((x) => x.id === id); if (f) mostrarFeedback(f); }
export function mostrarFeedback(f) {
  const c = f.conteudo || {};
  modal(`<h2>${esc(c.tipo || f.titulo)}</h2><p class="sm mut" style="margin-top:0">${f.aplicado_em ? 'Aplicado em ' + fdy(f.aplicado_em) : 'Ainda não aplicado'}</p>
    ${c.modelo === 'registro' ? `<div class="sec">${c.texto ? `<div class="fbtx">${limpar(c.texto)}</div>` : (c.topicos || []).length ? `<ul>${c.topicos.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}</div>` : c.ideia ? `<div class="sec"><div class="lbl">Ideia central</div><p>${esc(c.ideia)}</p></div>` : ''}
    ${c.pos ? `<div class="sec"><div class="lbl">Pontos positivos</div><p>${esc(c.pos)}</p></div>` : ''}
    ${(c.mel || []).length ? `<div class="sec"><div class="lbl">Pontos de melhoria</div>${c.mel.map((m) => `<p><b>${esc(m.t)}:</b> ${esc(m.x)}</p>${m.q ? `<div class="quote">“${esc(m.q)}”</div>` : ''}`).join('')}</div>` : ''}
    ${(c.rec || []).length ? `<div class="sec"><div class="lbl">Recomendações</div><ul style="margin:0;padding-left:20px">${c.rec.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div>` : ''}
    ${f.observacao_aplicacao ? `<div class="sec"><div class="lbl">Observação da aplicação</div><p>${esc(f.observacao_aplicacao)}</p></div>` : ''}
    <div class="foot"><button class="btn" data-close>Fechar</button></div>`, true);
}

function formRegra(render) {
  const r = C.regra || {};
  modal(`<h2>Regra salarial dos agentes</h2><form class="form" id="freg">
    <div class="fr"><label class="f">Salário fixo (R$)<input id="rsal" inputmode="decimal" value="${r.salario != null ? String(r.salario).replace('.', ',') : ''}" placeholder="Em branco se ainda não definido"></label>
    <label class="f">Comissão (% do faturamento das próprias contas)<input id="rcom" inputmode="decimal" value="${r.comissao_pct != null ? String(r.comissao_pct).replace('.', ',') : ''}" placeholder="Em branco se não houver"></label></div>
    <p class="sm mut" style="margin:0">Vale para todos os agentes. Cada agente vê só o próprio cálculo.</p>
    <div class="err" id="rerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#freg').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const sal = numBR($('#rsal').value), com = numBR($('#rcom').value);
    if ((sal != null && (isNaN(sal) || sal < 0)) || (com != null && (isNaN(com) || com < 0 || com > 100))) return ($('#rerr').textContent = 'Confira os valores.');
    const { error } = await sb.from('remuneracao_agente_regra').upsert({ id: 1, salario: sal, comissao_pct: com, atualizado_em: new Date().toISOString() });
    if (error) return ($('#rerr').textContent = error.message);
    closeM(); toast('Regra salva.'); UI.calc = ''; render();
  });
}

export function acoesEu(e, ctx, render) {
  if (ctx.rota !== 'eu') return;
  const t = e.target;
  if (e.type === 'input' && t.id === 'ecalc') {
    const v = +t.value.replace(/\D/g, '') || 0; UI.calc = String(v);
    const pos = t.value.length - t.selectionStart; t.value = v ? v.toLocaleString('pt-BR') : ''; const p = Math.max(0, t.value.length - pos); t.setSelectionRange(p, p);
    $('#eres').innerHTML = linhas(); return;
  }
  if (e.type === 'input' && t.id === 'ecalcn') { UI.calcN = t.value.replace(/\D/g, '').slice(0, 3); t.value = UI.calcN; $('#eres').innerHTML = linhas(); return; }
  if (e.type === 'change') { if (t.id === 'eag') { UI.ag = t.value; UI.calc = ''; UI.calcN = ''; render(); } if (t.id === 'emes') { UI.mes = t.value; UI.calc = ''; UI.calcN = ''; render(); } return; }
  if (e.type !== 'click') return;
  if (t.closest('#ecalcab') && CALCH) { modal(CALCH()); return; }
  const b = t.closest('button'); if (!b) return;
  if (b.id === 'eregra') return formRegra(render);
  if (b.dataset.efb) return verFeedback(b.dataset.efb);
}

/* resumo simples da equipe e do pote de ouro para o agente */
export async function paginaMinhaEquipe() {
  const hoje = today(); UI.mes ||= hoje.slice(0, 7);
  const [corpo, ranking] = await Promise.all([minhaEquipe(hoje), rankingSemana()]);
  // datas de ouro do mês (todas as contas da empresa): em que dias entraram os leads que mais viraram contas
  const { data: CR } = await sb.from('resultados_contas').select('criacao, faturamento').eq('mes', `${UI.mes}-01`).not('criacao', 'is', null).limit(5000);
  const ouro = cardDatasOuro(CR || [], { sub: `${MES[+UI.mes.slice(5) - 1].toLowerCase()} de ${UI.mes.slice(0, 4)}`, classe: 'mb' });
  return `<div class="top"><div><h1>Equipe</h1><div class="sub">Ranking da semana, resultado da sua equipe no mês e o pote de ouro da semana.</div></div></div>${ranking}${ouro}${corpo || '<div class="card"><div class="empty">Sem resultado da equipe ainda neste mês.</div></div>'}`;
}

// ranking da semana (todos os agentes): pódio, lista e a posição de quem está vendo
async function rankingSemana() {
  const { data, error } = await sb.rpc('ranking_semana_ver').then((r) => r, () => ({ error: true }));
  if (error) return '';
  const L = data || [], eu = L.find((x) => x.eu), sem = L[0] ? `${fd(L[0].ini)} a ${fd(L[0].fim)}` : '';
  const ct = (n) => `${n} ${n === 1 ? 'conta' : 'contas'}`;
  if (!L.length) return `<div class="card mb"><h2>Ranking da semana</h2><p class="sm mut" style="margin:0">Ainda não entrou conta nesta semana. O ranking começa com a primeira conta.</p></div>`;
  const deg = (x, k) => x ? `<div class="rkd rk${k} ${x.eu ? 'eu' : ''}">${k === 1 && x.contas >= 4 ? '<span class="rkrei">Rei da semana</span>' : ''}<span class="rkn">${k}º</span><b>${esc(x.nome)}${x.eu ? ' (você)' : ''}</b><small>${esc(x.equipe || '')}</small><span class="rkc">${ct(x.contas)}</span><i></i></div>` : '<div class="rkd vazio"></div>';
  let msg = '';
  if (eu) {
    const alvo = eu.pos > 3 ? L[2] : eu.pos > 1 ? L[0] : null;
    msg = eu.pos === 1 ? `Você está em <b>1º lugar</b> com ${ct(eu.contas)}${eu.contas < 4 ? `. Com 4 contas você vira o Rei da semana.` : '. Segure a posição até domingo.'}`
      : `Você está em <b>${eu.pos}º lugar</b> com ${ct(eu.contas)}. ${alvo.contas - eu.contas === 0 ? `Empatado em contas com o ${eu.pos > 3 ? '3º' : '1º'}: uma conta a mais e você passa.` : `Faltam ${ct(alvo.contas - eu.contas + 1)} para passar o ${eu.pos > 3 ? '3º lugar e entrar no pódio' : '1º lugar'}.`}`;
  }
  const resto = L.slice(3, 10);
  if (eu && eu.pos > 10) resto.push(eu);
  return `<div class="card mb"><div class="row" style="justify-content:space-between;align-items:baseline"><h2>Ranking da semana</h2><span class="sm mut">${sem}</span></div>
    <div class="rkp">${deg(L[1], 2)}${deg(L[0], 1)}${deg(L[2], 3)}</div>
    ${msg ? `<p class="rkmsg">${msg}</p>` : '<p class="rkmsg">Você ainda não tem conta nesta semana. Uma conta já coloca você no ranking.</p>'}
    ${resto.length ? `<div class="rkl">${resto.map((x) => `<div class="rkli ${x.eu ? 'eu' : ''}"><span>${x.pos}º</span><b>${esc(x.nome)}${x.eu ? ' (você)' : ''}</b><small>${esc(x.equipe || '')}</small><span>${ct(x.contas)}</span></div>`).join('')}</div>` : ''}
    <p class="sm mut" style="margin:10px 0 0">Semana de segunda a domingo. Empate em contas desempata pelo faturamento. Rei da semana: 1º lugar com pelo menos 4 contas.</p></div>`;
}

async function minhaEquipe(hoje) {
  const d = new Date(hoje + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); const seg = d.toLocaleDateString('sv');
  const [re, po] = await Promise.all([sb.rpc('resumo_equipe', { p_mes: `${UI.mes}-01` }), sb.rpc('pote_semana', { p_seg: seg })]);
  const E = re.data && re.data.equipe ? re.data : null, P = po.data && po.data.semana ? po.data : null;
  if (!E && !P) return '';
  const meta = E && +E.meta ? +E.meta : null, pct = meta ? Math.min(100, Math.round(E.contas / meta * 100)) : 0;
  const cEq = E ? `<div class="meq"><div class="lbl">Equipe</div><h2>${esc(E.equipe)}</h2>
    ${E.top ? `<div class="lbl">Melhor do mês</div><div class="row" style="gap:10px"><span class="av">${esc(ini(E.top.nome))}</span><b style="flex:1">${esc(E.top.nome)}</b><span style="text-align:right"><b>${E.top.contas} conta${E.top.contas === 1 ? '' : 's'}</b><br><small>${brl0(E.top.faturamento)}</small></span></div>` : ''}
    ${meta ? `<div class="lbl">Meta de ${MES[+UI.mes.slice(5) - 1].toLowerCase()}</div><div class="row"><span>${E.contas} de ${meta} contas</span><span class="sp"></span><small class="mco">${E.contas >= meta ? 'meta batida' : `faltam ${meta - E.contas}`}</small></div><div class="mbar"><i style="width:${pct}%"></i></div>` : ''}
    <div class="mst"><div><small>Contas</small><b>${E.contas}</b></div><div><small>Faturamento</small><b>${brl0(E.faturamento)}</b></div><div><small>Ticket médio</small><b>${E.ticket != null ? brl0(E.ticket) : '—'}</b></div></div></div>` : '';
  let cPo = '';
  if (P) {
    const min = +P.parametros.minimo || 50, eqs = P.equipes || [], meu = eqs.find((e) => e.id === P.minha_equipe), esc2 = Math.max(min * 1.6, ...eqs.map((e) => +e.pontos * 1.15));
    cPo = `<div class="card mpo"><div class="row"><h2 style="margin:0">Pote de ouro</h2><span class="sp"></span><span class="tag yl">esta semana</span></div>
      <div class="row" style="gap:14px;align-items:center">${pote(meu ? +meu.pontos / esc2 : 0, min / esc2, 'ag')}
      <div><div class="pcv" style="font-size:28px">${brl0(P.cofre)}</div><div class="sm mut">no cofre</div>
      ${meu ? `<div style="margin-top:8px"><b>${meu.pontos}</b> pontos da sua equipe <span class="mut">· mínimo ${min}</span></div>` : ''}</div></div>
      <div class="ptms">${eqs.map((e) => `<span class="ptm${e.id === P.minha_equipe ? ' on' : ''}"><b>${esc(e.nome)}</b> ${e.pontos} pts</span>`).join('')}</div>
      <p class="sm mut" style="margin:8px 0 0">O time soma ${P.parametros.ponto_meta} pts por dia de meta batida e ${P.parametros.ponto_alto} por cliente alto. Prêmio individual: quem mais colocou contas.</p></div>`;
  }
  return `<div class="grid g2 mb">${cEq}${cPo}</div>`;
}
