/* Promoções: o que precisa de validação, o que está em carência, o que saiu da planilha e o que já foi decidido (salário ou folha semanal).
   STO, financeiro e suporte validam; financeiro, STO, diretoria e suporte criam campanhas do mês (por faixa de contas)
   e mudam os valores das promoções. */
import { atualizarPromocoes } from '../promogera.js';
import { sb } from '../sb.js';
import { $, esc, MES, today, toast, modal, closeM, fdy, fd, addD, lembrar } from '../ui.js';

const UI = lembrar('promocoes', { mes: null, aba: 'validar', quem: '' }, ['mes', 'aba', 'quem']);
const brl0 = (v) => 'R$ ' + Math.round(+v || 0).toLocaleString('pt-BR');
const nomeMes = (m) => `${MES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;
const COMO = ['Confirmado na call', 'Confirmado por WhatsApp', 'Confirmado na ligação de desbloqueio', 'Retorno da corretora'];
const STAT = { andamento: ['em andamento', 'ln'], carencia: ['em carência', 'yl'], validacao: ['a validar', 'co'], revisao: ['conta saiu', 'co'], validada: ['validada', 'ok'], recusada: ['recusada', 'ln'], cancelada: ['cancelada', 'ln'] };
/* minutos da janela da Primeira do dia (padrão: segunda 150, terça a sexta 120, sábado 90) */
const minJ = (p, d) => p.parametros?.minutos?.[d] ?? ({ 1: 150, 6: 90 }[d] || 120);
const TIPO = { relampago: 'Cronômetro', alto: 'Perfil alto ou altíssimo', rei: 'Rei da semana', imparavel: 'Agente imparável', ultima: 'Última do dia', primeira: 'Primeira do dia', faixas: 'Faixa de contas no período', pote: 'Pote de ouro', percentual: 'Percentual sobre o valor das contas', goal: 'Bônus a cada N contas', duplas: 'Duplas', manual: 'Regra livre (lançamento manual)' };
const PERIODO = ['faixas', 'percentual', 'goal', 'duplas', 'manual'];
let R = [], PROMOS = [], EQS = [], CAN = {}, PESS = { agentes: [], closers: [], heads: [] };

export async function paginaPromocoes(ctx) {
  const pf = ctx.perfil.perfil;
  CAN = { pote: ['admin', 'diretoria', 'suporte', 'financeiro'].includes(pf), valida: ['admin', 'financeiro', 'suporte'].includes(pf), cria: ['admin', 'financeiro', 'diretoria', 'suporte'].includes(pf) };
  const hoje = today(); UI.mes ||= hoje.slice(0, 7);
  const meses = [...Array(6)].map((_, i) => { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  await atualizarPromocoes(`${UI.mes}-01`);
  await sb.rpc('relampago_apurar').then(() => {}, () => {});   // cronômetros: ganhadores pelas contas da planilha
  const seg = (d) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
  const esta = seg(hoje);
  const [rg, pr, ag, ld, eq, pa] = await Promise.all([
    sb.from('promo_registros').select('*').eq('mes_pagamento', `${UI.mes}-01`).order('referencia', { ascending: false }),
    sb.from('promocoes').select('*').order('criado_em'),
    sb.from('agentes').select('id, nome, equipe_id, papel, ativo').order('nome'),
    sb.from('liderancas').select('id, nome, equipe_id, ativo').order('nome'),
    sb.from('equipes').select('id, nome').order('ordem'),
    UI.mes === hoje.slice(0, 7) ? sb.rpc('pote_semana', { p_seg: esta }) : Promise.resolve({ data: null }),
  ]);
  PROMOS = (pr.data || []).filter((x) => x.tipo !== 'pote' || CAN.pote); R = (rg.data || []).filter((r) => PROMOS.some((x) => x.id === r.promocao_id)); EQS = eq.data || []; PESS = { agentes: (ag.data || []).filter((a) => a.papel === 'agente'), closers: (ag.data || []).filter((a) => a.papel === 'closer'), heads: ld.data || [] };
  const quem = (r) => (r.agente_id ? (ag.data || []).find((a) => a.id === r.agente_id)?.nome : (ld.data || []).find((l) => l.id === r.lideranca_id)?.nome + ' (head)') || '';
  const promo = (r) => PROMOS.find((p) => p.id === r.promocao_id) || {};
  // descrição: a data em que a promoção foi atingida (último dia com conta que entrou nela), não a semana
  const atingidaEm = (r) => { const ks = Object.keys(r.contas || {}).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort(); const s0 = String(r.referencia || ''); return ks.length ? ks[ks.length - 1] : (s0.includes('..') ? s0.split('..')[1] : s0).slice(0, 10); };
  const quando = (r) => 'atingida em ' + fdy(atingidaEm(r)) + (String(r.referencia).endsWith('#bonus') ? ' · bônus' : '');
  const ok = (j) => (j && j.semana ? j : null);
  const vePote = ['diretoria', 'suporte'].includes(pf);
  const poteCard = vePote ? poteResumo(ok(pa.data)) : '';
  // filtro por agente (ou head)
  const nomesR = [...new Set(R.map(quem).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  if (UI.quem && !nomesR.includes(UI.quem)) UI.quem = '';
  if (UI.quem) R = R.filter((r) => quem(r) === UI.quem);
  // paga de vez: semanal quitada na folha semanal, ou do salário com o salário marcado como pago
  const paga = (r) => (+r.valor > 0 && +r.valor_pago >= +r.valor) || (promo(r).pagamento !== 'semanal' && !!r.pago_em);
  const grupos = {
    validar: R.filter((r) => r.status === 'validacao'),
    revisao: R.filter((r) => r.status === 'revisao'),
    espera: R.filter((r) => r.status === 'carencia' || r.status === 'andamento'),
    validadas: R.filter((r) => ['recusada', 'cancelada'].includes(r.status) || (r.status === 'validada' && !paga(r))),
    pagas: R.filter((r) => r.status === 'validada' && paga(r)),
  };
  const abas = [['validar', 'A validar'], ['revisao', 'Contas que saíram'], ['espera', 'Em carência'], ['validadas', 'Decididas'], ['pagas', 'Pagas'], ['promos', 'Promoções']];
  const linha = (r) => {
    const p = promo(r); const s = r.status === 'validada' && paga(r) ? ['paga', 'ok'] : STAT[r.status];
    const acoes = !CAN.valida ? '' : r.status === 'validacao' ? `<button class="btn s p" data-pval="${r.id}">Validar</button><button class="btn s" data-prec="${r.id}">Recusar</button>`
      : r.status === 'revisao' ? `<button class="btn s" data-preemb="${r.id}">Foi reembolso</button><button class="btn s" data-perro="${r.id}" title="A conta era de outro agente: tira a promoção deste, sem contar como reembolso">Erro de preenchimento</button><button class="btn s" data-pmant="${r.id}">Manter</button>` : '';
    return `<div class="prow"><div class="prt"><b>${esc(quem(r))}</b><span class="sm">${esc(p.nome || '')} · ${quando(r)}</span><span class="sm mut">${esc(r.detalhe || '')}${r.status === 'carencia' && r.libera_em ? (p.pagamento === 'semanal' ? ` · libera para a folha semanal em ${fdy(r.libera_em)}` : ` · entra no salário em ${fdy(r.libera_em)}`) : ''}${r.status === 'validada' && p.pagamento === 'semanal' ? (+r.valor_pago >= +r.valor ? ` · paga na folha semanal` : +r.valor_pago > 0 ? ` · pago ${brl0(r.valor_pago)} · falta ${brl0(r.valor - r.valor_pago)}` : ' · a pagar na folha semanal') : ''}${r.motivo ? ' · ' + esc(r.motivo) : ''}</span></div>
      <div class="prv"><b>${brl0(r.valor)}</b><span class="tag ${s[1]}">${s[0]}</span></div>${acoes ? `<div class="pra">${acoes}</div>` : ''}</div>`;
  };
  let corpo = '';
  if (UI.aba === 'promos') {
    const desc = (p) => p.tipo === 'alto' ? `${brl0(p.parametros.valor)} por cliente; validação manual`
      : p.tipo === 'rei' ? `a partir de ${p.parametros.minimo} contas na semana (seg a dom); quem fechar mais ganha ${brl0(p.parametros.valor)}; empate pelo faturamento${Object.entries(p.parametros.semanas || {}).filter(([w]) => w >= addD(today(), -13)).map(([w, x]) => ` · semana de ${fd(w)}: a partir de ${x.minimo} contas, ${(x.faixas || []).map((f) => `${f.min}+ = ${brl0(f.valor)}`).join(', ')}`).join('')}`
      : p.tipo === 'imparavel' ? `dias seguidos com conta na semana: 2 dias ${brl0(p.parametros.dois)}, 3 ou mais ${brl0(p.parametros.tres)}`
      : p.tipo === 'primeira' ? `primeira conta do escritório na janela do dia (início do expediente + ${[['1', 'seg'], ['2', 'ter–sex'], ['6', 'sáb']].map(([k, n]) => `${n} ${minJ(p, k)} min`).join(', ')}): ${brl0(p.parametros.valor)}`
      : p.tipo === 'ultima' ? `última conta do dia depois das ${p.parametros.apos}: ${brl0(p.parametros.valor)}`
      : p.tipo === 'pote' ? `equipes; meta do dia ${p.parametros.ponto_meta} pts e alto ${p.parametros.ponto_alto} pts; agentes: quem mais colocou contas (${brl0(p.parametros.cofre_meta)} e ${brl0(p.parametros.cofre_alto)} no cofre); mínimo ${p.parametros.minimo} pts; ${p.parametros.pct_agente}% / ${p.parametros.pct_escritorio}% / ${p.parametros.pct_time}% happy hour`
      : (p.tipo === 'percentual' ? `${String(p.parametros.pct).replace('.', ',')}% sobre o valor de cada conta do período`
        : p.tipo === 'goal' ? `${brl0(p.parametros.valor)} a cada ${p.parametros.a_cada} contas (acumula)`
        : p.tipo === 'duplas' ? `${(p.parametros.grupos || []).length} duplas${(p.parametros.grupos || []).filter((g) => (g.agentes || []).length !== 2 || g.meta != null || g.valor != null).map((g) => { const n = (g.agentes || []).length; return ` (${esc(g.nome)}: ${g.meta ?? Math.ceil(p.parametros.meta * n / 2)} contas = ${brl0(g.valor ?? p.parametros.valor * n / 2)} dividido${p.parametros.bonus_valor ? `, bônus proporcional` : ''})`; }).join('')} · ${p.parametros.meta} contas por dupla (mínimo ${p.parametros.minimo} ${p.parametros.minimo_modo === 'algum' ? 'de pelo menos um' : 'de cada um'}) = ${brl0(p.parametros.valor)} dividido${p.parametros.bonus_valor ? ` · a dupla que mais pontuar, a partir de ${p.parametros.bonus_minimo} contas, leva +${brl0(p.parametros.bonus_valor)} dividido (empate pelo faturamento)` : ''}`
        : p.tipo === 'manual' ? `${p.parametros.regra || 'regra livre'} · ganhadores lançados à mão`
        : (p.parametros.faixas || []).map((f) => `${f.min} contas: ${brl0(f.valor)}`).join(' · ')) + (p.alvo === 'heads' ? ' (para os heads, contas da equipe)' : p.alvo === 'closers' ? ' (para os closers, contas em que entrou como auxílio)' : '') + (p.apuracao === 'semana' ? ' · por semana' : p.apuracao === 'dia' ? ' · por dia' : '')
        + (p.pagamento === 'semanal' ? ' · folha semanal' : ' · no salário')
        + (p.pessoas?.length ? ` · só ${p.pessoas.map((id) => (PESS[p.alvo] || []).find((x) => x.id === id)?.nome).filter(Boolean).join(', ')}` : '')
        + (p.contas_de?.length ? ` · contando só contas de ${p.contas_de.map((id) => PESS.agentes.find((x) => x.id === id)?.nome).filter(Boolean).join(', ')}` : '');
    corpo = `<div class="card">${CAN.cria ? '<div class="row mb"><span class="sp"></span><button class="btn p s" id="pnova">Nova campanha do mês</button></div>' : ''}
      ${PROMOS.filter((p) => p.tipo !== 'relampago').map((p) => `<div class="prow"><div class="prt"><b>${esc(p.nome)}</b>${p.ativo ? '' : ' <span class="tag ln">encerrada</span>'}<span class="sm">${esc(desc(p))}</span>
        <span class="sm mut">${p.inicio || p.fim ? `${p.inicio ? fdy(p.inicio) : '…'} a ${p.fim ? fdy(p.fim) : 'sem fim'}` : 'contínua'} · ${p.equipes ? p.equipes.map((e) => esc(EQS.find((x) => x.id === e)?.nome || e)).join(', ') : 'todas as equipes'}${['imparavel', 'ultima', 'primeira', 'rei', 'pote', ...PERIODO].includes(p.tipo) && p.tipo !== 'manual' ? ' · 3 dias úteis de carência' : ''}</span></div>
        ${CAN.cria ? `<div class="pra">${p.tipo === 'manual' && p.ativo ? (() => { const gs = R.filter((r) => r.promocao_id === p.id && !['recusada', 'cancelada'].includes(r.status)); return gs.length ? `<span class="tag ok" title="${esc(gs.map(quem).join(', '))}">ganhador lançado: ${esc(gs.map(quem).join(', '))}</span><button class="btn s" data-plan="${p.id}">Lançar outro</button>` : `<button class="btn s p" data-plan="${p.id}">Lançar ganhador</button>`; })() : ''}<button class="btn s" data-pedit="${p.id}">Editar</button>${p.ativo ? `<button class="btn s" data-pfim="${p.id}">Encerrar</button>` : ''}</div>` : ''}</div>`).join('')}</div>`;
  } else {
    const l = grupos[UI.aba];
    const vazio = { validar: 'Nada para validar neste mês.', revisao: 'Nenhuma conta que gerou promoção saiu da planilha.', espera: 'Nada em carência.', validadas: 'Nada decidido a pagar.', pagas: 'Nenhuma promoção paga neste mês.' }[UI.aba];
    corpo = `<div class="card">${l.map(linha).join('') || `<div class="empty">${vazio}</div>`}</div>`;
  }
  const tot = (f) => R.filter(f).reduce((s, r) => s + +r.valor, 0);
  const kpi = (l2, v, n, cls = '') => `<div class="kpi ${cls}"><div class="l">${l2}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  return `<div class="top"><div><h1>Promoções</h1><div class="sub">Só o que está validado é pago: as promoções do salário entram na folha do mês; as semanais (imparável, pote, rei, perfil alto, duplas…) são pagas na folha semanal.</div></div>
    <div class="ctrls">${nomesR.length ? `<select id="pquem" aria-label="Agente"><option value="">Todos os agentes</option>${nomesR.map((n) => `<option ${n === UI.quem ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}<select id="pmes" aria-label="Mês">${meses.map((m) => `<option value="${m}" ${m === UI.mes ? 'selected' : ''}>${nomeMes(m)}</option>`).join('')}</select></div></div>
    <div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">${kpi('Validadas', brl0(tot((r) => r.status === 'validada')), `${brl0(tot((r) => r.status === 'validada' && promo(r).pagamento !== 'semanal'))} no salário · ${brl0(tot((r) => r.status === 'validada' && promo(r).pagamento === 'semanal'))} na folha semanal`, 'hl')}${kpi('Em validação', brl0(tot((r) => ['validacao', 'carencia', 'andamento', 'revisao'].includes(r.status))), 'parcial')}${kpi('A validar', grupos.validar.length)}${kpi('Contas que saíram', grupos.revisao.length)}</div>
    ${poteCard}<div class="tabs">${abas.map(([k, n]) => `<button data-paba="${k}" class="${UI.aba === k ? 'on' : ''}">${n}${k !== 'promos' && grupos[k].length ? ` · ${grupos[k].length}` : ''}</button>`).join('')}</div>${corpo}`;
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
function formMotivo(id, acao, titulo, rotulo, render, prefixo = '', opcional = false) {
  modal(`<h2>${titulo}</h2><form class="form" id="fpm">${opcional ? '<p class="sm">A promoção sai deste agente e não vai para a folha. Não conta como reembolso.</p>' : ''}<label class="f">${rotulo}<input id="pmo" ${opcional ? '' : 'required'}></label>
    <div class="err" id="pmerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Confirmar</button></div></form>`);
  $('#pmo').focus();
  $('#fpm').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const { error } = await sb.rpc('decidir_promocao', { p_id: id, p_acao: acao, p_motivo: prefixo ? prefixo + ($('#pmo').value.trim() ? ': ' + $('#pmo').value.trim() : '') : $('#pmo').value.trim() });
    if (error) return ($('#pmerr').textContent = error.message);
    closeM(); toast('Feito.'); render();
  });
}

const linhaDupla = (g, i) => { const opt = (sel) => `<option value="">— escolha —</option>${(PESS.agentes || []).filter((x) => x.ativo !== false || sel === x.id).map((x) => `<option value="${x.id}" ${sel === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}`;
  const ags = (g.agentes?.length || 0) > 2 ? g.agentes : [g.agentes?.[0], g.agentes?.[1]];   // trio (ou mais) mantém os membros e a regra própria
  return `<div class="row pdl" style="gap:8px;margin-top:6px;flex-wrap:wrap" ${g.meta != null ? `data-meta="${+g.meta}"` : ''} ${g.valor != null ? `data-valor="${+g.valor}"` : ''}><input class="pdn" placeholder="Dupla ${i + 1}" value="${esc(g.nome || '')}" maxlength="40" style="width:130px"><input class="pdm" inputmode="numeric" placeholder="meta auto" value="${g.meta ?? ''}" style="width:96px" title="Meta de contas deste grupo. Vazio: proporcional ao tamanho (trio = 1,5 × a meta da dupla)">${ags.map((a) => `<select class="pda" style="flex:1;min-width:140px">${opt(a)}</select>`).join('')}<button type="button" class="lgh" data-pdadd title="Vira trio: meta, prêmio e bônus proporcionais">+ pessoa</button><button type="button" class="lgh" data-pdx aria-label="Tirar dupla">×</button>${g.meta != null || g.valor != null ? `<span class="sm mut" style="flex-basis:100%">Regra própria: ${g.meta ?? '—'} contas · ${g.valor != null ? brl0(g.valor) : '—'} dividido</span>` : ''}</div>`; };

function formLancar(p, render) {
  const L = [...(PESS.agentes || []), ...(PESS.closers || [])].filter((x) => x.ativo !== false);
  modal(`<h2>Lançar ganhador</h2><p class="sm mut" style="margin-top:0">${esc(p.nome)} · ${esc(p.parametros?.regra || '')}</p><form class="form" id="fpl">
    <label class="f">Quem ganhou<select id="plq" required><option value="">— escolha —</option>${L.map((x) => `<option value="${x.id}">${esc(x.nome)}${x.papel === 'closer' ? ' (closer)' : ''}</option>`).join('')}</select></label>
    <div class="fr"><label class="f">Valor (R$)<input id="plv" inputmode="decimal" required></label><label class="f">Data<input id="pld" type="date" value="${today()}"></label></div>
    <label class="f">Detalhe (opcional)<input id="plo" maxlength="200" placeholder="Ex.: maior conta da semana, R$ 1.200"></label>
    <div class="err" id="plerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Lançar</button></div></form>`);
  $('#fpl').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const v = +String($('#plv').value).trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
    if (!$('#plq').value || !(v > 0)) return ($('#plerr').textContent = 'Escolha quem ganhou e o valor.');
    const { error } = await sb.rpc('promo_lancar', { p_promo: p.id, p_agente: $('#plq').value, p_valor: v, p_detalhe: $('#plo').value, p_data: $('#pld').value || null });
    if (error) return ($('#plerr').textContent = error.message);
    closeM(); toast('Ganhador lançado.'); render();
  });
}

function formPromo(render, p) {
  const fixa = p && !PERIODO.includes(p.tipo), tp0 = p?.tipo || 'faixas';
  const faixas = p?.parametros?.faixas || [{ min: '', valor: '' }, { min: '', valor: '' }];
  const campos = !fixa ? '' : p.tipo === 'alto' ? `<label class="f">Valor por cliente (R$)<input id="pp_valor" inputmode="decimal" value="${p.parametros.valor}"></label>`
    : p.tipo === 'rei' ? `<div class="fr"><label class="f">Mínimo de contas na semana<input id="pp_minimo" inputmode="numeric" value="${p.parametros.minimo}"></label><label class="f">Prêmio (R$)<input id="pp_valor" inputmode="decimal" value="${p.parametros.valor}"></label></div>`
    : p.tipo === 'imparavel' ? `<div class="fr"><label class="f">2 dias seguidos (R$)<input id="pp_dois" inputmode="decimal" value="${p.parametros.dois}"></label><label class="f">3 dias ou mais (R$)<input id="pp_tres" inputmode="decimal" value="${p.parametros.tres}"></label></div>`
    : p.tipo === 'pote' ? `<div class="fr"><label class="f">Meta do dia (pontos)<input id="pp_ponto_meta" inputmode="numeric" value="${p.parametros.ponto_meta}"></label><label class="f">Meta do dia (R$ no cofre)<input id="pp_cofre_meta" inputmode="decimal" value="${p.parametros.cofre_meta}"></label></div>
      <div class="fr"><label class="f">Cliente alto (pontos)<input id="pp_ponto_alto" inputmode="numeric" value="${p.parametros.ponto_alto}"></label><label class="f">Cliente alto (R$ no cofre)<input id="pp_cofre_alto" inputmode="decimal" value="${p.parametros.cofre_alto}"></label></div>
      <div class="fr"><label class="f">Mínimo de pontos<input id="pp_minimo" inputmode="numeric" value="${p.parametros.minimo}"></label><label class="f">Dias úteis do mês<input id="pp_dias_uteis" inputmode="numeric" value="${p.parametros.dias_uteis}"></label></div>
      <div class="fr"><label class="f">% agente do time<input id="pp_pct_agente" inputmode="decimal" value="${p.parametros.pct_agente}"></label><label class="f">% escritório<input id="pp_pct_escritorio" inputmode="decimal" value="${p.parametros.pct_escritorio}"></label><label class="f">% happy hour<input id="pp_pct_time" inputmode="decimal" value="${p.parametros.pct_time}"></label></div>`
    : p.tipo === 'primeira' ? `<label class="f">Prêmio (R$)<input id="pp_valor" inputmode="decimal" value="${p.parametros.valor}"></label>
      <div class="f"><span>Duração da janela, a partir do início do expediente (minutos)</span><div class="fr" style="margin-top:6px"><label class="f">Segunda<input id="pp_m1" inputmode="numeric" value="${minJ(p, '1')}"></label><label class="f">Terça a sexta<input id="pp_m2" inputmode="numeric" value="${minJ(p, '2')}"></label><label class="f">Sábado<input id="pp_m6" inputmode="numeric" value="${minJ(p, '6')}"></label></div>
      <small class="mut">O início vem do padrão do ponto (sábado: Ponto → Escala do sábado). Vale só a primeira conta do escritório na janela.</small></div>`
    : `<div class="fr"><label class="f">Depois das<input id="pp_apos" type="time" value="${p.parametros.apos}"></label><label class="f">Prêmio (R$)<input id="pp_valor" inputmode="decimal" value="${p.parametros.valor}"></label></div>`;
  modal(`<h2>${p ? 'Editar promoção' : 'Nova campanha do mês'}</h2><p class="sm mut" style="margin-top:0">${p ? '' : 'Promoção com período definido, só para este mês. Comissões fixas ficam em Financeiro → Comissões.'}</p><form class="form" id="fpr">
    <label class="f">Nome<input id="ppn" required maxlength="80" value="${esc(p?.nome || '')}" placeholder="Ex.: Campanha de Natal"></label>
    ${!fixa && !p ? `<label class="f">Modelo<select id="ppt"><option value="faixas">Faixas de contas</option><option value="duplas">Duplas (meta da dupla + bônus para a melhor)</option><option value="manual">Regra livre (eu lanço quem ganhou)</option></select></label>` : ''}
    ${fixa ? campos + `<label class="f">Pagamento<select id="pppag"><option value="salario" ${p.pagamento !== 'semanal' ? 'selected' : ''}>No salário (folha do mês)</option><option value="semanal" ${p.pagamento === 'semanal' ? 'selected' : ''}>Na folha semanal</option></select></label>` : `<div class="fr"><label class="f">De<input type="date" id="ppi" required value="${p?.inicio || ''}"></label><label class="f">Até<input type="date" id="ppf" required value="${p?.fim || ''}"></label></div>
    <div class="f ppg"><span>Para</span><div class="row" style="gap:16px;margin-top:6px"><label class="row" style="gap:6px"><input type="radio" name="ppa" value="agentes" ${!p?.alvo || p.alvo === 'agentes' ? 'checked' : ''} style="width:auto"> Agentes</label><label class="row" style="gap:6px"><input type="radio" name="ppa" value="heads" ${p?.alvo === 'heads' ? 'checked' : ''} style="width:auto"> Heads (contas da equipe)</label><label class="row" style="gap:6px"><input type="radio" name="ppa" value="closers" ${p?.alvo === 'closers' ? 'checked' : ''} style="width:auto"> Closers (contas em que entrou como auxílio)</label></div></div>
    <label class="f ppg ppgm">Apuração<select id="ppap"><option value="periodo" ${(p?.apuracao || 'periodo') === 'periodo' ? 'selected' : ''}>No período inteiro</option><option value="semana" ${p?.apuracao === 'semana' ? 'selected' : ''}>Por semana (segunda a domingo)</option><option value="dia" ${p?.apuracao === 'dia' ? 'selected' : ''}>Por dia</option></select></label>
    <div class="f ppg"><span>Quem participa</span><div class="row" style="gap:8px;margin-top:4px"><button type="button" class="lgh" id="pptodos">Marcar todos</button><button type="button" class="lgh" id="ppnenhum">Desmarcar todos</button></div><div class="chips" id="pppes" style="margin-top:6px"></div></div>
    <p class="sm mut ppg ppgm" style="margin:-4px 0 0">Por semana ou por dia, a pessoa pode ganhar a promoção em cada semana ou em cada dia do período.</p>
    <label class="f">Pagamento<select id="pppag"><option value="salario" ${(p?.pagamento || 'salario') === 'salario' ? 'selected' : ''}>No salário (folha do mês)</option><option value="semanal" ${p?.pagamento === 'semanal' ? 'selected' : ''}>Na folha semanal</option></select></label>
    <div class="f ppg" id="ppcdw"><span>Contar só contas destes agentes <small class="mut">(opcional · ex.: só novatos)</small></span><div class="chips" style="margin-top:6px;max-height:160px;overflow:auto">${(PESS.agentes || []).filter((x) => x.ativo !== false || p?.contas_de?.includes(x.id)).map((x) => `<label class="chip nb" style="cursor:pointer"><input type="checkbox" name="ppcd" value="${x.id}" ${p?.contas_de?.includes(x.id) ? 'checked' : ''} style="margin:0 6px 0 0">${esc(x.nome)}</label>`).join('')}</div><small class="mut">Sem nenhum marcado, contam todas as contas em que o closer entrou como auxílio.</small></div>
    <div class="f ppg" id="ppeqw"><span>Equipes</span><div class="chips" style="margin-top:6px">${EQS.map((e) => `<label class="chip nb" style="cursor:pointer"><input type="checkbox" name="ppe" value="${e.id}" ${!p?.equipes || p.equipes.includes(e.id) ? 'checked' : ''} style="margin:0 6px 0 0">${esc(e.nome)}</label>`).join('')}</div></div>
    <div class="f ppk" data-k="faixas"><span>Faixas (vale a mais alta que a pessoa alcançar)</span><div id="ppfx">${faixas.map((f) => `<div class="row ppf" style="gap:8px;margin-top:6px"><input class="fmin" inputmode="numeric" placeholder="contas" value="${f.min}" style="width:110px"><span class="sm mut">contas =</span><input class="fval" inputmode="decimal" placeholder="R$" value="${f.valor}" style="width:140px"></div>`).join('')}</div><button type="button" class="lgh" id="ppmais" style="margin-top:6px">+ faixa</button></div>
    <div class="f ppk" data-k="duplas"><div class="fr"><label class="f">Contas por dupla<input id="pd_meta" inputmode="numeric" value="${p?.parametros?.meta ?? 6}"></label><label class="f">Mínimo individual<input id="pd_min" inputmode="numeric" value="${p?.parametros?.minimo ?? 2}"></label><label class="f">Vale para<select id="pd_modo"><option value="todos" ${p?.parametros?.minimo_modo !== 'algum' ? 'selected' : ''}>cada um da dupla</option><option value="algum" ${p?.parametros?.minimo_modo === 'algum' ? 'selected' : ''}>pelo menos um</option></select></label></div>
      <div class="fr"><label class="f">Prêmio da dupla (R$, dividido)<input id="pd_valor" inputmode="decimal" value="${p?.parametros?.valor ?? 400}"></label><label class="f">Bônus da melhor dupla (R$, dividido)<input id="pd_bval" inputmode="decimal" value="${p?.parametros?.bonus_valor ?? 300}"></label><label class="f">Bônus a partir de (contas)<input id="pd_bmin" inputmode="numeric" value="${p?.parametros?.bonus_minimo ?? 8}"></label></div>
      <span style="margin-top:8px">Duplas</span><div id="pdlist">${(p?.parametros?.grupos?.length ? p.parametros.grupos : [{}, {}]).map((g, i) => linhaDupla(g, i)).join('')}</div><button type="button" class="lgh" id="pdmais" style="margin-top:6px">+ dupla</button>
      <small class="mut" style="display:block;margin-top:4px">Conta as contas de cada um no período da campanha. Deixe o bônus em 0 se não tiver.</small></div>
    <div class="f ppk" data-k="manual"><label class="f">Regra (como alguém ganha)<textarea id="pm_regra" rows="3" maxlength="600" placeholder="Ex.: quem trouxer a maior conta da semana leva R$ 200">${esc(p?.parametros?.regra || '')}</textarea></label>
      <small class="mut">O sistema não calcula: depois de salvar, use “Lançar ganhador” na lista de promoções. Entra validado, no mês em que a campanha termina.</small></div>`}
    <p class="sm mut" style="margin:0">${fixa ? 'A mudança vale para o cálculo a partir de agora; o que já foi validado não muda.' : 'Entra no mês em que o período termina, depois de 3 dias úteis de carência.'}</p>
    <div class="err" id="pperr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  const tipoAtual = () => $('#ppt')?.value || tp0;
  const mostra = () => { const t = tipoAtual(); document.querySelectorAll('.ppk').forEach((d) => { d.style.display = d.dataset.k === t ? '' : 'none'; }); document.querySelectorAll('.ppg').forEach((d) => { d.style.display = ['duplas', 'manual'].includes(t) ? 'none' : ''; }); if (!['duplas', 'manual'].includes(t)) eqVis(); };
  // quem participa: lista do público escolhido (agentes, heads ou closers); sem nada salvo = todos
  const alvoAtual = () => document.querySelector('[name=ppa]:checked')?.value || 'agentes';
  let alvoIni = p?.alvo || 'agentes';
  const pessoasHtml = () => { const al = alvoAtual(), L = (PESS[al] || []).filter((x) => x.ativo !== false || p?.pessoas?.includes(x.id));
    const marcado = (id) => (al === alvoIni && p?.pessoas ? p.pessoas.includes(id) : true);
    $('#pppes').innerHTML = L.map((x) => `<label class="chip nb" style="cursor:pointer"><input type="checkbox" name="ppp" value="${x.id}" ${marcado(x.id) ? 'checked' : ''} style="margin:0 6px 0 0">${esc(x.nome)}${al === 'heads' ? ` <span class="mut">· ${esc(EQS.find((e) => e.id === x.equipe_id)?.nome || '')}</span>` : ''}</label>`).join('') || '<span class="sm mut">Ninguém cadastrado.</span>'; };
  // equipes não se aplicam a campanha de closers (vale quem participa)
  const eqVis = () => { const w = $('#ppeqw'); if (w) w.style.display = alvoAtual() === 'closers' ? 'none' : ''; const c = $('#ppcdw'); if (c) c.style.display = alvoAtual() === 'closers' ? '' : 'none'; };
  if (!fixa) { document.querySelectorAll('[name=ppa]').forEach((r) => r.addEventListener('change', eqVis)); eqVis(); mostra(); $('#ppt')?.addEventListener('change', mostra); }
  $('#pdmais')?.addEventListener('click', () => $('#pdlist').insertAdjacentHTML('beforeend', linhaDupla({}, document.querySelectorAll('.pdl').length)));
  $('#pdlist')?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-pdadd]'); if (!b) return; const sel = b.parentElement.querySelector('.pda'); const nv = sel.cloneNode(true); nv.value = ''; b.before(nv); });
  $('#pdlist')?.addEventListener('click', (e) => { const x = e.target.closest('[data-pdx]'); if (x) x.closest('.pdl').remove(); });
  if (!fixa && !p) {   // campanha nova: diária de closers vai para a folha semanal, as outras para o salário
    const sug = () => { $('#pppag').value = alvoAtual() === 'closers' && $('#ppap').value === 'dia' ? 'semanal' : 'salario'; };
    document.querySelectorAll('[name=ppa]').forEach((r) => r.addEventListener('change', sug)); $('#ppap').addEventListener('change', sug);
  }
  if (!fixa) {
    pessoasHtml();
    document.querySelectorAll('[name=ppa]').forEach((r) => r.addEventListener('change', () => { alvoIni = null; pessoasHtml(); }));
    $('#pptodos').addEventListener('click', () => document.querySelectorAll('[name=ppp]').forEach((c) => { c.checked = true; }));
    $('#ppnenhum').addEventListener('click', () => document.querySelectorAll('[name=ppp]').forEach((c) => { c.checked = false; }));
  }
  $('#ppmais')?.addEventListener('click', () => $('#ppfx').insertAdjacentHTML('beforeend', '<div class="row ppf" style="gap:8px;margin-top:6px"><input class="fmin" inputmode="numeric" placeholder="contas" style="width:110px"><span class="sm mut">contas =</span><input class="fval" inputmode="decimal" placeholder="R$" style="width:140px"></div>'));
  $('#fpr').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const err = $('#pperr'); const num = (s) => +String(s).trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
    const nome = $('#ppn').value.trim(); if (!nome) return (err.textContent = 'Dê um nome.');
    let dados;
    if (fixa) {
      const par = { ...p.parametros };
      for (const k of ['valor', 'minimo', 'dois', 'tres', 'ponto_meta', 'ponto_alto', 'cofre_meta', 'cofre_alto', 'dias_uteis', 'pct_agente', 'pct_escritorio', 'pct_time']) if ($('#pp_' + k)) { const v = num($('#pp_' + k).value); if (isNaN(v) || v < 0) return (err.textContent = 'Confira os valores.'); par[k] = v; }
      if ($('#pp_apos')) par.apos = $('#pp_apos').value || '19:00';
      if (p.tipo === 'primeira') { const m2 = +$('#pp_m2').value || 120; par.minutos = { 1: +$('#pp_m1').value || 150, 2: m2, 3: m2, 4: m2, 5: m2, 6: +$('#pp_m6').value || 90 }; }
      if (p.tipo === 'pote' && Math.abs(par.pct_agente + par.pct_escritorio + par.pct_time - 100) > 0.01) return (err.textContent = 'Os percentuais precisam somar 100%.');
      dados = { nome, parametros: par, pagamento: $('#pppag').value };
    } else {
      const ini = $('#ppi').value, fim = $('#ppf').value; if (!ini || !fim || fim < ini) return (err.textContent = 'Confira o período.');
      // closers: vale quem foi escolhido em "Quem participa", sem filtro de equipe
      const paraClo = document.querySelector('[name=ppa]:checked')?.value === 'closers';
      const eqs = paraClo || ['duplas', 'manual'].includes(tipoAtual()) ? EQS.map((e) => e.id) : [...document.querySelectorAll('[name=ppe]:checked')].map((x) => x.value); if (!eqs.length) return (err.textContent = 'Escolha ao menos uma equipe.');
      const tp = tipoAtual(); let par;
      if (tp === 'percentual') { const v = num($('#pp_pct').value); if (!(v > 0 && v <= 100)) return (err.textContent = 'Informe o percentual.'); par = { pct: v }; }
      else if (tp === 'goal') { const a = Math.round(num($('#pp_a_cada').value)), v = num($('#pp_gval').value); if (!(a >= 1) || !(v > 0)) return (err.textContent = 'Informe a quantidade de contas e o bônus.'); par = { a_cada: a, valor: v }; }
      else if (tp === 'duplas') {
        const grupos = [...document.querySelectorAll('.pdl')].map((d, i) => ({ nome: d.querySelector('.pdn').value.trim() || `Dupla ${i + 1}`, agentes: [...d.querySelectorAll('.pda')].map((x) => x.value).filter(Boolean),
          ...(+d.querySelector('.pdm')?.value > 0 ? { meta: Math.round(+d.querySelector('.pdm').value) } : {}), ...(d.dataset.valor ? { valor: +d.dataset.valor } : {}) })).filter((g) => g.agentes.length);
        if (!grupos.length) return (err.textContent = 'Cadastre ao menos uma dupla.');
        if (grupos.some((g) => new Set(g.agentes).size < 2)) return (err.textContent = 'Cada dupla precisa de duas pessoas diferentes.');
        const todos = grupos.flatMap((g) => g.agentes); if (new Set(todos).size < todos.length) return (err.textContent = 'A mesma pessoa está em mais de uma dupla.');
        par = { grupos, meta: Math.round(num($('#pd_meta').value)), minimo: Math.round(num($('#pd_min').value)) || 0, minimo_modo: $('#pd_modo').value, valor: num($('#pd_valor').value), bonus_valor: num($('#pd_bval').value) || 0, bonus_minimo: Math.round(num($('#pd_bmin').value)) || 0 };
        if (!(par.meta >= 1) || !(par.valor >= 0)) return (err.textContent = 'Confira a meta e o prêmio.');
      } else if (tp === 'manual') {
        const regra = $('#pm_regra').value.trim(); if (!regra) return (err.textContent = 'Descreva a regra.');
        par = { regra };
      } else {
      const fx = [...document.querySelectorAll('.ppf')].map((d) => ({ min: num(d.querySelector('.fmin').value), valor: num(d.querySelector('.fval').value) })).filter((f) => f.min > 0 && f.valor > 0).sort((a, b) => a.min - b.min);
      if (!fx.length) return (err.textContent = 'Informe ao menos uma faixa (contas e valor).');
      par = { faixas: fx };
      }
      const todasP = [...document.querySelectorAll('[name=ppp]')], livre = ['duplas', 'manual'].includes(tp), escolhidas = livre ? todasP.map((c) => c.value) : todasP.filter((c) => c.checked).map((c) => c.value);
      if (!escolhidas.length) return (err.textContent = 'Escolha quem participa.');
      dados = { nome, tipo: tp, inicio: ini, fim, alvo: document.querySelector('[name=ppa]:checked').value, apuracao: $('#ppap').value, pagamento: $('#pppag').value, pessoas: escolhidas.length === todasP.length ? null : escolhidas, contas_de: (() => { const v = [...document.querySelectorAll('[name=ppcd]:checked')].map((x) => x.value); return document.querySelector('[name=ppa]:checked').value === 'closers' && v.length ? v : null; })(), equipes: eqs.length === EQS.length ? null : eqs, parametros: par };
    }
    const r = p ? await sb.from('promocoes').update(dados).eq('id', p.id) : await sb.from('promocoes').insert({ ...dados, ativo: true });
    if (r.error) return (err.textContent = r.error.message);
    closeM(); toast('Promoção salva.'); await atualizarPromocoes(`${UI.mes}-01`, true); render();
  });
}

export async function acoesPromocoes(e, ctx, render) {
  if (ctx.rota !== 'promocoes') return;
  if (e.type === 'change' && e.target.id === 'pmes') { UI.mes = e.target.value; return render(); }
  if (e.type === 'change' && e.target.id === 'pquem') { UI.quem = e.target.value; return render(); }
  if (e.type !== 'click') return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.paba) { UI.aba = b.dataset.paba; return render(); }
  if (b.dataset.pval && CAN.valida) return formValidar(b.dataset.pval, render);
  if (b.dataset.prec && CAN.valida) return formMotivo(b.dataset.prec, 'recusar', 'Recusar promoção', 'Motivo', render);
  if (b.dataset.preemb && CAN.valida) return formMotivo(b.dataset.preemb, 'reembolso', 'A conta saiu por reembolso', 'Detalhe (cliente, data…)', render);
  if (b.dataset.perro && CAN.valida) return formMotivo(b.dataset.perro, 'recusar', 'Erro de preenchimento', 'O que aconteceu? (opcional: ex.: a conta era do Otavio, linha lançada por engano)', render, 'Erro de preenchimento', true);
  if (b.dataset.pmant && CAN.valida) return formMotivo(b.dataset.pmant, 'manter', 'Manter a promoção', 'Por que a linha saiu? (ex.: erro de lançamento)', render);
  if (b.id === 'pnova' && CAN.cria) return formPromo(render);
  if (b.dataset.plan && CAN.cria) return formLancar(PROMOS.find((x) => x.id === b.dataset.plan), render);
  if (b.dataset.pedit && CAN.cria) return formPromo(render, PROMOS.find((p) => p.id === b.dataset.pedit));
  if (b.dataset.pfim && CAN.cria) {
    if (!confirm('Encerrar esta promoção? Ela para de gerar novos registros; o que já foi gerado continua.')) return;
    const { error } = await sb.from('promocoes').update({ ativo: false }).eq('id', b.dataset.pfim); if (error) return toast(error.message);
    toast('Promoção encerrada.'); render();
  }
}
