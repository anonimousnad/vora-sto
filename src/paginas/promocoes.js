/* Promoções: o que precisa de validação, o que está em carência, o que saiu da planilha e o que já entrou no salário.
   STO, financeiro e suporte validam; financeiro, STO, diretoria e suporte criam promoções esporádicas (por faixa de contas)
   e mudam os valores das promoções. */
import { sb } from '../sb.js';
import { $, esc, MES, today, toast, modal, closeM, fdy } from '../ui.js';

const UI = { mes: null, aba: 'validar' };
const brl0 = (v) => 'R$ ' + Math.round(+v || 0).toLocaleString('pt-BR');
const nomeMes = (m) => `${MES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;
const COMO = ['Confirmado na call', 'Confirmado por WhatsApp', 'Confirmado na ligação de desbloqueio', 'Retorno da corretora'];
const STAT = { andamento: ['em andamento', 'ln'], carencia: ['em carência', 'yl'], validacao: ['a validar', 'co'], revisao: ['conta saiu', 'co'], validada: ['validada', 'ok'], recusada: ['recusada', 'ln'], cancelada: ['cancelada', 'ln'] };
const TIPO = { alto: 'Perfil alto ou altíssimo', rei: 'Rei da semana', imparavel: 'Agente imparável', ultima: 'Última do dia', faixas: 'Faixa de contas no período', pote: 'Pote de ouro' };
let R = [], PROMOS = [], EQS = [], CAN = {};

export async function paginaPromocoes(ctx) {
  const pf = ctx.perfil.perfil;
  CAN = { valida: ['admin', 'financeiro', 'suporte'].includes(pf), cria: ['admin', 'financeiro', 'diretoria', 'suporte'].includes(pf) };
  const hoje = today(); UI.mes ||= hoje.slice(0, 7);
  const meses = [...Array(6)].map((_, i) => { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  await sb.rpc('gerar_promocoes', { p_mes: `${UI.mes}-01` });
  const seg = (d) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
  const esta = seg(hoje), mIni = `${UI.mes}-01`, mFim = new Date(+UI.mes.slice(0, 4), +UI.mes.slice(5, 7), 0).toLocaleDateString('sv');
  // semanas (segunda) que terminam no mês escolhido e já fecharam
  const semanas = []; for (let w = seg(mIni); ; ) { const dom = new Date(new Date(w + 'T12:00:00').getTime() + 6 * 864e5).toLocaleDateString('sv'); if (dom > mFim) break; if (dom >= mIni && dom < hoje) semanas.push(w); w = new Date(new Date(w + 'T12:00:00').getTime() + 7 * 864e5).toLocaleDateString('sv'); }
  const [rg, pr, ag, ld, eq, pa, ...pws] = await Promise.all([
    sb.from('promo_registros').select('*').eq('mes_pagamento', `${UI.mes}-01`).order('referencia', { ascending: false }),
    sb.from('promocoes').select('*').order('criado_em'),
    sb.from('agentes').select('id, nome, equipe_id'),
    sb.from('liderancas').select('id, nome, equipe_id'),
    sb.from('equipes').select('id, nome').order('ordem'),
    UI.mes === hoje.slice(0, 7) ? sb.rpc('pote_semana', { p_seg: esta }) : Promise.resolve({ data: null }),
    ...semanas.map((w) => sb.rpc('pote_semana', { p_seg: w })),
  ]);
  R = rg.data || []; PROMOS = pr.data || []; EQS = eq.data || [];
  const quem = (r) => (r.agente_id ? (ag.data || []).find((a) => a.id === r.agente_id)?.nome : (ld.data || []).find((l) => l.id === r.lideranca_id)?.nome + ' (head)') || '';
  const promo = (r) => PROMOS.find((p) => p.id === r.promocao_id) || {};
  const quando = (r) => (/^\d{4}-\d{2}-\d{2}$/.test(r.referencia) ? (['rei', 'imparavel', 'pote'].includes(promo(r).tipo) ? 'semana de ' + fdy(r.referencia) : fdy(r.referencia)) : r.referencia.split('..').map(fdy).join(' a '));
  const poteCard = poteResumo(pa.data) + consolidado(semanas, pws.map((x) => x.data), quem, hoje, mIni, mFim);
  const grupos = {
    validar: R.filter((r) => r.status === 'validacao'),
    revisao: R.filter((r) => r.status === 'revisao'),
    espera: R.filter((r) => r.status === 'carencia' || r.status === 'andamento'),
    validadas: R.filter((r) => ['validada', 'recusada', 'cancelada'].includes(r.status)),
  };
  const abas = [['validar', 'A validar'], ['revisao', 'Contas que saíram'], ['espera', 'Em carência'], ['validadas', 'Decididas'], ['promos', 'Promoções']];
  const linha = (r) => {
    const s = STAT[r.status]; const p = promo(r);
    const acoes = !CAN.valida ? '' : r.status === 'validacao' ? `<button class="btn s p" data-pval="${r.id}">Validar</button><button class="btn s" data-prec="${r.id}">Recusar</button>`
      : r.status === 'revisao' ? `<button class="btn s" data-preemb="${r.id}">Foi reembolso</button><button class="btn s" data-pmant="${r.id}">Manter</button>` : '';
    return `<div class="prow"><div class="prt"><b>${esc(quem(r))}</b><span class="sm">${esc(p.nome || '')} · ${quando(r)}</span><span class="sm mut">${esc(r.detalhe || '')}${r.status === 'carencia' && r.libera_em ? ` · entra no salário em ${fdy(r.libera_em)}` : ''}${r.motivo ? ' · ' + esc(r.motivo) : ''}</span></div>
      <div class="prv"><b>${brl0(r.valor)}</b><span class="tag ${s[1]}">${s[0]}</span></div>${acoes ? `<div class="pra">${acoes}</div>` : ''}</div>`;
  };
  let corpo = '';
  if (UI.aba === 'promos') {
    const desc = (p) => p.tipo === 'alto' ? `${brl0(p.parametros.valor)} por cliente; validação manual`
      : p.tipo === 'rei' ? `a partir de ${p.parametros.minimo} contas na semana (seg a dom); quem fechar mais ganha ${brl0(p.parametros.valor)}; empate pelo faturamento`
      : p.tipo === 'imparavel' ? `dias seguidos com conta na semana: 2 dias ${brl0(p.parametros.dois)}, 3 ou mais ${brl0(p.parametros.tres)}`
      : p.tipo === 'ultima' ? `última conta do dia depois das ${p.parametros.apos}: ${brl0(p.parametros.valor)}`
      : p.tipo === 'pote' ? `equipes; meta do dia ${p.parametros.ponto_meta} pts e alto ${p.parametros.ponto_alto} pts (${brl0(p.parametros.cofre_meta)} e ${brl0(p.parametros.cofre_alto)} no cofre); mínimo ${p.parametros.minimo} pts; ${p.parametros.pct_agente}% / ${p.parametros.pct_escritorio}% / ${p.parametros.pct_time}% happy hour`
      : (p.parametros.faixas || []).map((f) => `${f.min} contas: ${brl0(f.valor)}`).join(' · ') + (p.alvo === 'heads' ? ' (para os heads, contas da equipe)' : '');
    corpo = `<div class="card">${CAN.cria ? '<div class="row mb"><span class="sp"></span><button class="btn p s" id="pnova">Nova promoção esporádica</button></div>' : ''}
      ${PROMOS.map((p) => `<div class="prow"><div class="prt"><b>${esc(p.nome)}</b>${p.ativo ? '' : ' <span class="tag ln">encerrada</span>'}<span class="sm">${esc(desc(p))}</span>
        <span class="sm mut">${p.inicio || p.fim ? `${p.inicio ? fdy(p.inicio) : '…'} a ${p.fim ? fdy(p.fim) : 'sem fim'}` : 'contínua'} · ${p.equipes ? p.equipes.map((e) => esc(EQS.find((x) => x.id === e)?.nome || e)).join(', ') : 'todas as equipes'}${['imparavel', 'ultima', 'rei', 'faixas', 'pote'].includes(p.tipo) ? ' · 3 dias úteis de carência' : ''}</span></div>
        ${CAN.cria ? `<div class="pra"><button class="btn s" data-pedit="${p.id}">Editar</button>${p.ativo ? `<button class="btn s" data-pfim="${p.id}">Encerrar</button>` : ''}</div>` : ''}</div>`).join('')}</div>`;
  } else {
    const l = grupos[UI.aba];
    const vazio = { validar: 'Nada para validar neste mês.', revisao: 'Nenhuma conta que gerou promoção saiu da planilha.', espera: 'Nada em carência.', validadas: 'Nada decidido ainda.' }[UI.aba];
    corpo = `<div class="card">${l.map(linha).join('') || `<div class="empty">${vazio}</div>`}</div>`;
  }
  const tot = (f) => R.filter(f).reduce((s, r) => s + +r.valor, 0);
  const kpi = (l2, v, n, cls = '') => `<div class="kpi ${cls}"><div class="l">${l2}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  return `<div class="top"><div><h1>Promoções</h1><div class="sub">Só o que está validado entra no salário. O resto aparece como parcial, em validação.</div></div>
    <div class="ctrls"><select id="pmes" aria-label="Mês">${meses.map((m) => `<option value="${m}" ${m === UI.mes ? 'selected' : ''}>${nomeMes(m)}</option>`).join('')}</select></div></div>
    <div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">${kpi('Validadas', brl0(tot((r) => r.status === 'validada')), 'entram no salário', 'hl')}${kpi('Em validação', brl0(tot((r) => ['validacao', 'carencia', 'andamento', 'revisao'].includes(r.status))), 'parcial')}${kpi('A validar', grupos.validar.length)}${kpi('Contas que saíram', grupos.revisao.length)}</div>
    ${poteCard}<div class="tabs">${abas.map(([k, n]) => `<button data-paba="${k}" class="${UI.aba === k ? 'on' : ''}">${n}${k !== 'promos' && grupos[k].length ? ` · ${grupos[k].length}` : ''}</button>`).join('')}</div>${corpo}`;
}

/* consolidado do mês: quem ganhou cada promoção e quanto; aviso quando a promoção vigente não foi atingida */
function consolidado(semanas, potes, quem, hoje, mIni, mFim) {
  const dm = (d) => d.slice(8, 10) + '/' + d.slice(5, 7), fimSem = (w) => new Date(new Date(w + 'T12:00:00').getTime() + 6 * 864e5).toLocaleDateString('sv');
  const vivos = R.filter((r) => !['recusada', 'cancelada'].includes(r.status));
  const ganh = (l) => l.map((r) => `<span class="ptm${r.status === 'validada' ? ' on' : ''}" title="${esc(r.detalhe || '')}">${esc(quem(r))} · ${brl0(r.valor)}${r.status === 'validada' ? '' : ' <span class="mut">em validação</span>'}</span>`).join('');
  const aviso = (t) => `<span class="tag yl">não atingida</span> <span class="sm mut">${t}</span>`;
  const linhas = [];
  for (const p of PROMOS.filter((x) => x.ativo || vivos.some((r) => r.promocao_id === x.id))) {
    const l = vivos.filter((r) => r.promocao_id === p.id), tot = l.reduce((a, r) => a + +r.valor, 0);
    let corpo = '';
    if (['rei', 'imparavel', 'pote'].includes(p.tipo)) {
      const desde = p.inicio || String(p.criado_em || '').slice(0, 10);
      corpo = semanas.map((w, i) => {
        const lw = l.filter((r) => r.referencia === w), P = p.tipo === 'pote' ? potes[i] : null;
        if (!lw.length && fimSem(w) < desde) return '';
        const extra = P?.vencedor ? ` <span class="ptm">happy hour ${esc(P.vencedor.nome)} · ${brl0(P.happy_hour)}</span>` : '';
        const motivo = p.tipo === 'pote' ? (P ? `nenhum time chegou a ${P.parametros.minimo} pontos (cofre ${brl0(P.cofre)}${P.equipes?.[0] ? `; mais perto: ${esc(P.equipes[0].nome)} com ${P.equipes[0].pontos}` : ''})` : 'sem dados')
          : p.tipo === 'rei' ? `ninguém fez ${p.parametros.minimo} contas na semana` : 'ninguém teve 2 dias seguidos com conta';
        return `<div class="csem"><span class="sm">${dm(w)} a ${dm(fimSem(w))}</span><div class="ptms">${lw.length ? ganh(lw) + extra : aviso(motivo)}</div></div>`;
      }).join('') || '<span class="sm mut">Nenhuma semana fechada neste mês ainda.</span>';
    } else if (p.tipo === 'faixas') {
      if (!p.fim || p.fim < mIni || p.fim > mFim) continue;
      corpo = l.length ? `<div class="ptms">${ganh(l)}</div>` : p.fim < hoje ? aviso(`ninguém chegou a ${p.parametros.faixas[0]?.min} contas de ${dm(p.inicio)} a ${dm(p.fim)}`) : '<span class="sm mut">Período em andamento.</span>';
    } else {
      corpo = l.length ? `<div class="ptms">${ganh(l)}</div>` : '<span class="sm mut">Ninguém ganhou neste mês até agora.</span>';
    }
    linhas.push(`<div class="cons"><div class="row" style="gap:8px"><b>${esc(p.nome)}</b><span class="sp"></span><b>${brl0(tot)}</b></div>${corpo}</div>`);
  }
  const tv = vivos.filter((r) => r.status === 'validada').reduce((a, r) => a + +r.valor, 0), tp = vivos.filter((r) => r.status !== 'validada').reduce((a, r) => a + +r.valor, 0);
  return `<div class="card mb"><div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:6px"><h2 style="margin:0">Consolidado de ${nomeMes(UI.mes)}</h2><span class="sp"></span><span class="sm"><b>${brl0(tv)}</b> validado${tp ? ` · <span class="mut">${brl0(tp)} em validação</span>` : ''}</span></div>${linhas.join('')}</div>`;
}

/* pote de ouro da semana em andamento (parcial) */
function poteResumo(A) {
  if (!A) return '';
  const dm = (d) => d.slice(8, 10) + '/' + d.slice(5, 7);
  const times = (P) => (P.equipes || []).map((e) => `<span class="ptm${P.vencedor?.id === e.id ? ' on' : ''}"><b>${esc(e.nome)}</b> ${e.pontos} pts</span>`).join('');
  const dist = (P) => P.vencedor
    ? `Venceu <b>${esc(P.vencedor.nome)}</b> · ${P.parametros.pct_agente}% ${P.agente_time ? esc(P.agente_time.nome) : '—'} (${brl0(+P.cofre * P.parametros.pct_agente / 100)}) · ${P.parametros.pct_escritorio}% ${P.agente_escritorio ? esc(P.agente_escritorio.nome) : '—'} (${brl0(+P.cofre * P.parametros.pct_escritorio / 100)}) · happy hour ${brl0(+P.cofre * P.parametros.pct_time / 100)}`
    : `Nenhum time chegou a ${P.parametros.minimo} pontos.`;
  const bloco = (P, rot, parcial) => P ? `<div class="pres"><div class="row" style="gap:8px;flex-wrap:wrap"><span class="lbl" style="margin:0">${rot} · ${dm(P.semana)} a ${dm(P.fim)}</span>${parcial ? '<span class="tag yl">parcial</span>' : ''}<span class="sp"></span><b class="pcv2">${brl0(P.cofre)}</b></div>
    <div class="ptms">${times(P)}</div><div class="sm mut">${parcial ? (P.vencedor ? `Liderando: <b>${esc(P.vencedor.nome)}</b>` : `Ninguém chegou a ${P.parametros.minimo} pontos ainda.`) : dist(P)}</div></div>` : '';
  return `<div class="card mb"><h2 style="margin:0 0 8px">Pote de ouro</h2>${bloco(A, 'Esta semana', true)}</div>`;
}

function formValidar(id, render) {
  const r = R.find((x) => x.id === id); const alto = PROMOS.find((p) => p.id === r.promocao_id)?.tipo === 'alto';
  modal(`<h2>Validar promoção</h2><p class="sm mut" style="margin-top:0">${esc(r.detalhe || '')}</p><form class="form" id="fpv">
    ${alto && r.qtd > 1 ? `<label class="f">Quantas contas foram confirmadas?<input id="pvq" type="number" min="0" max="${r.qtd}" value="${r.qtd}"></label>` : ''}
    <label class="f">Como foi confirmado<select id="pvc">${COMO.map((c) => `<option>${c}</option>`).join('')}<option>Outro</option></select></label>
    <label class="f">Observação (opcional)<input id="pvo"></label>
    <div class="err" id="pverr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Validar</button></div></form>`);
  $('#fpv').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const q = $('#pvq') ? +$('#pvq').value : null;
    if (q != null && (isNaN(q) || q < 0 || q > r.qtd)) return ($('#pverr').textContent = `Entre 0 e ${r.qtd}.`);
    const mot = [$('#pvc').value, $('#pvo').value.trim()].filter(Boolean).join(' · ');
    const { error } = q === 0 ? await sb.rpc('decidir_promocao', { p_id: id, p_acao: 'recusar', p_motivo: mot }) : await sb.rpc('decidir_promocao', { p_id: id, p_acao: 'validar', p_qtd: q, p_motivo: mot });
    if (error) return ($('#pverr').textContent = error.message);
    closeM(); toast('Promoção validada.'); render();
  });
}
function formMotivo(id, acao, titulo, rotulo, render) {
  modal(`<h2>${titulo}</h2><form class="form" id="fpm"><label class="f">${rotulo}<input id="pmo" required></label>
    <div class="err" id="pmerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Confirmar</button></div></form>`);
  $('#pmo').focus();
  $('#fpm').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const { error } = await sb.rpc('decidir_promocao', { p_id: id, p_acao: acao, p_motivo: $('#pmo').value.trim() });
    if (error) return ($('#pmerr').textContent = error.message);
    closeM(); toast('Feito.'); render();
  });
}

function formPromo(render, p) {
  const fixa = p && p.tipo !== 'faixas';
  const faixas = p?.parametros?.faixas || [{ min: '', valor: '' }, { min: '', valor: '' }];
  const campos = !fixa ? '' : p.tipo === 'alto' ? `<label class="f">Valor por cliente (R$)<input id="pp_valor" inputmode="decimal" value="${p.parametros.valor}"></label>`
    : p.tipo === 'rei' ? `<div class="fr"><label class="f">Mínimo de contas na semana<input id="pp_minimo" inputmode="numeric" value="${p.parametros.minimo}"></label><label class="f">Prêmio (R$)<input id="pp_valor" inputmode="decimal" value="${p.parametros.valor}"></label></div>`
    : p.tipo === 'imparavel' ? `<div class="fr"><label class="f">2 dias seguidos (R$)<input id="pp_dois" inputmode="decimal" value="${p.parametros.dois}"></label><label class="f">3 dias ou mais (R$)<input id="pp_tres" inputmode="decimal" value="${p.parametros.tres}"></label></div>`
    : p.tipo === 'pote' ? `<div class="fr"><label class="f">Meta do dia (pontos)<input id="pp_ponto_meta" inputmode="numeric" value="${p.parametros.ponto_meta}"></label><label class="f">Meta do dia (R$ no cofre)<input id="pp_cofre_meta" inputmode="decimal" value="${p.parametros.cofre_meta}"></label></div>
      <div class="fr"><label class="f">Cliente alto (pontos)<input id="pp_ponto_alto" inputmode="numeric" value="${p.parametros.ponto_alto}"></label><label class="f">Cliente alto (R$ no cofre)<input id="pp_cofre_alto" inputmode="decimal" value="${p.parametros.cofre_alto}"></label></div>
      <div class="fr"><label class="f">Mínimo de pontos<input id="pp_minimo" inputmode="numeric" value="${p.parametros.minimo}"></label><label class="f">Dias úteis do mês<input id="pp_dias_uteis" inputmode="numeric" value="${p.parametros.dias_uteis}"></label></div>
      <div class="fr"><label class="f">% agente do time<input id="pp_pct_agente" inputmode="decimal" value="${p.parametros.pct_agente}"></label><label class="f">% escritório<input id="pp_pct_escritorio" inputmode="decimal" value="${p.parametros.pct_escritorio}"></label><label class="f">% happy hour<input id="pp_pct_time" inputmode="decimal" value="${p.parametros.pct_time}"></label></div>`
    : `<div class="fr"><label class="f">Depois das<input id="pp_apos" type="time" value="${p.parametros.apos}"></label><label class="f">Prêmio (R$)<input id="pp_valor" inputmode="decimal" value="${p.parametros.valor}"></label></div>`;
  modal(`<h2>${p ? 'Editar promoção' : 'Nova promoção esporádica'}</h2><form class="form" id="fpr">
    <label class="f">Nome<input id="ppn" required maxlength="80" value="${esc(p?.nome || '')}" placeholder="Ex.: Início do mês"></label>
    ${fixa ? campos : `<div class="fr"><label class="f">De<input type="date" id="ppi" required value="${p?.inicio || ''}"></label><label class="f">Até<input type="date" id="ppf" required value="${p?.fim || ''}"></label></div>
    <div class="f"><span>Para</span><div class="row" style="gap:16px;margin-top:6px"><label class="row" style="gap:6px"><input type="radio" name="ppa" value="agentes" ${p?.alvo !== 'heads' ? 'checked' : ''} style="width:auto"> Agentes</label><label class="row" style="gap:6px"><input type="radio" name="ppa" value="heads" ${p?.alvo === 'heads' ? 'checked' : ''} style="width:auto"> Heads (contas da equipe)</label></div></div>
    <div class="f"><span>Equipes</span><div class="chips" style="margin-top:6px">${EQS.map((e) => `<label class="chip nb" style="cursor:pointer"><input type="checkbox" name="ppe" value="${e.id}" ${!p?.equipes || p.equipes.includes(e.id) ? 'checked' : ''} style="margin:0 6px 0 0">${esc(e.nome)}</label>`).join('')}</div></div>
    <div class="f"><span>Faixas (vale a mais alta que a pessoa alcançar)</span><div id="ppfx">${faixas.map((f) => `<div class="row ppf" style="gap:8px;margin-top:6px"><input class="fmin" inputmode="numeric" placeholder="contas" value="${f.min}" style="width:110px"><span class="sm mut">contas =</span><input class="fval" inputmode="decimal" placeholder="R$" value="${f.valor}" style="width:140px"></div>`).join('')}</div><button type="button" class="lgh" id="ppmais" style="margin-top:6px">+ faixa</button></div>`}
    <p class="sm mut" style="margin:0">${fixa ? 'A mudança vale para o cálculo a partir de agora; o que já foi validado não muda.' : 'Entra no mês em que o período termina, depois de 3 dias úteis de carência.'}</p>
    <div class="err" id="pperr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#ppmais')?.addEventListener('click', () => $('#ppfx').insertAdjacentHTML('beforeend', '<div class="row ppf" style="gap:8px;margin-top:6px"><input class="fmin" inputmode="numeric" placeholder="contas" style="width:110px"><span class="sm mut">contas =</span><input class="fval" inputmode="decimal" placeholder="R$" style="width:140px"></div>'));
  $('#fpr').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const err = $('#pperr'); const num = (s) => +String(s).trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
    const nome = $('#ppn').value.trim(); if (!nome) return (err.textContent = 'Dê um nome.');
    let dados;
    if (fixa) {
      const par = { ...p.parametros };
      for (const k of ['valor', 'minimo', 'dois', 'tres', 'ponto_meta', 'ponto_alto', 'cofre_meta', 'cofre_alto', 'dias_uteis', 'pct_agente', 'pct_escritorio', 'pct_time']) if ($('#pp_' + k)) { const v = num($('#pp_' + k).value); if (isNaN(v) || v < 0) return (err.textContent = 'Confira os valores.'); par[k] = v; }
      if ($('#pp_apos')) par.apos = $('#pp_apos').value || '19:00';
      if (p.tipo === 'pote' && Math.abs(par.pct_agente + par.pct_escritorio + par.pct_time - 100) > 0.01) return (err.textContent = 'Os percentuais precisam somar 100%.');
      dados = { nome, parametros: par };
    } else {
      const ini = $('#ppi').value, fim = $('#ppf').value; if (!ini || !fim || fim < ini) return (err.textContent = 'Confira o período.');
      const eqs = [...document.querySelectorAll('[name=ppe]:checked')].map((x) => x.value); if (!eqs.length) return (err.textContent = 'Escolha ao menos uma equipe.');
      const fx = [...document.querySelectorAll('.ppf')].map((d) => ({ min: num(d.querySelector('.fmin').value), valor: num(d.querySelector('.fval').value) })).filter((f) => f.min > 0 && f.valor > 0).sort((a, b) => a.min - b.min);
      if (!fx.length) return (err.textContent = 'Informe ao menos uma faixa (contas e valor).');
      dados = { nome, tipo: 'faixas', inicio: ini, fim, alvo: document.querySelector('[name=ppa]:checked').value, equipes: eqs.length === EQS.length ? null : eqs, parametros: { faixas: fx } };
    }
    const r = p ? await sb.from('promocoes').update(dados).eq('id', p.id) : await sb.from('promocoes').insert(dados);
    if (r.error) return (err.textContent = r.error.message);
    closeM(); toast('Promoção salva.'); render();
  });
}

export async function acoesPromocoes(e, ctx, render) {
  if (ctx.rota !== 'promocoes') return;
  if (e.type === 'change' && e.target.id === 'pmes') { UI.mes = e.target.value; return render(); }
  if (e.type !== 'click') return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.paba) { UI.aba = b.dataset.paba; return render(); }
  if (b.dataset.pval && CAN.valida) return formValidar(b.dataset.pval, render);
  if (b.dataset.prec && CAN.valida) return formMotivo(b.dataset.prec, 'recusar', 'Recusar promoção', 'Motivo', render);
  if (b.dataset.preemb && CAN.valida) return formMotivo(b.dataset.preemb, 'reembolso', 'A conta saiu por reembolso', 'Detalhe (cliente, data…)', render);
  if (b.dataset.pmant && CAN.valida) return formMotivo(b.dataset.pmant, 'manter', 'Manter a promoção', 'Por que a linha saiu? (ex.: erro de lançamento)', render);
  if (b.id === 'pnova' && CAN.cria) return formPromo(render);
  if (b.dataset.pedit && CAN.cria) return formPromo(render, PROMOS.find((p) => p.id === b.dataset.pedit));
  if (b.dataset.pfim && CAN.cria) {
    if (!confirm('Encerrar esta promoção? Ela para de gerar novos registros; o que já foi gerado continua.')) return;
    const { error } = await sb.from('promocoes').update({ ativo: false }).eq('id', b.dataset.pfim); if (error) return toast(error.message);
    toast('Promoção encerrada.'); render();
  }
}
