/* Ficha do agente em blocos pequenos: cabeçalho, resumo do mês, calendário, pontos de atenção e habilidades */
import { cardEvolucao } from '../evolucao.js';
import { sb, tudo } from '../sb.js';
import { afastados } from '../ausentes.js';
import { esc, hm, fdy, nf, n1, ini, today, MES, dow } from '../ui.js';
import { interp, ESTAGIOS, REGRA, abrirAvaliacao, cardAnotacoes, carregarAnotacoes } from './habilidades.js';
import { mostrarFeedback } from './eu.js';
import { novaOcorrenciaDe, verOcorrencia } from './qualidade.js';
import { calcularMes } from '../calculo.js';
import { leadsPorAgente } from './leads.js';

/* abas da ficha por perfil: STO não vê salário; financeiro só números; suporte só ocorrências */
const ABAS = {
  lider: ['resumo', 'feedbacks', 'habilidades', 'tarefas', 'ocorrencias', 'salario'],
  diretoria: ['resumo', 'feedbacks', 'habilidades', 'tarefas', 'ocorrencias', 'salario'],
  admin: ['resumo', 'feedbacks', 'habilidades', 'tarefas', 'ocorrencias'],
  financeiro: ['resumo', 'salario'],
  suporte: ['ocorrencias'],
  closer: ['resumo', 'feedbacks', 'habilidades', 'tarefas', 'ocorrencias'],
};
const NOME_ABA = { resumo: 'Resumo', feedbacks: 'Feedbacks', habilidades: 'Habilidades', tarefas: 'Tarefas', ocorrencias: 'Ocorrências', salario: 'Salário' };
const brl2 = (v) => 'R$ ' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let FBL = [], OCL = [];

// a ficha aberta (agente, aba e mês) fica guardada na aba do navegador: recarregar a página volta para a mesma ficha
export const FA = (() => { try { return { id: null, mes: null, aba: 'resumo', ...JSON.parse(sessionStorage.getItem('sto.ficha') || '{}') }; } catch { return { id: null, mes: null, aba: 'resumo' }; } })();
const guardarFicha = () => { try { sessionStorage.setItem('sto.ficha', JSON.stringify({ id: FA.id, mes: FA.mes, aba: FA.aba })); } catch { /* sem armazenamento: ignora */ } };
const N = (v) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const brl = (v) => 'R$ ' + Math.round(v || 0).toLocaleString('pt-BR');
const dias = (a, b) => Math.floor((new Date(b) - new Date(a)) / 864e5);

export async function paginaAgente(ctx) {
  const perfil = ctx.perfil.perfil;
  const [eq, ag, ld, cf] = await Promise.all([
    sb.from('equipes').select('*').order('ordem'),
    sb.from('agentes').select('id, nome, codigo, papel, equipe_id, escopo_equipe_id, rotulo, ativo, ordem, agente_ramais(ramal, desde, ate), agente_nomes(nome)').order('ordem'),
    sb.from('liderancas').select('*'),
    sb.from('configuracoes').select('*'),
  ]);
  if (ag.error) return `<div class="card">${esc(ag.error.message)}</div>`;
  const cfg = Object.fromEntries((cf.data || []).map((x) => [x.chave, x.valor]));
  const meuEq = perfil === 'lider' ? ld.data.find((l) => l.id === ctx.perfil.lideranca_id)?.equipe_id : perfil === 'closer' ? ctx.escopo : null;
  const vis = (a) => !meuEq || (a.equipe_id || a.escopo_equipe_id) === meuEq;
  const lista = ag.data.filter((a) => (a.papel === 'agente' || (a.papel === 'closer' && a.escopo_equipe_id)) && vis(a) && (a.ativo || a.id === FA.id));
  const a = lista.find((x) => x.id === FA.id) || lista[0];
  if (!a) return '<div class="card"><div class="empty">Nenhum agente no seu escopo.</div></div>';
  FA.id = a.id;
  const eqA = a.equipe_id || a.escopo_equipe_id;   // closer: a equipe do escopo
  const hoje = today(), mes = FA.mes || hoje.slice(0, 7), atual = mes === hoje.slice(0, 7);
  const [y, m] = mes.split('-').map(Number); const ult = new Date(y, m, 0).getDate(); const fim = `${mes}-${String(ult).padStart(2, '0')}`;
  const ant = (() => { const d = new Date(y, m - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })();
  const [pd, mk, rcEq, rcAnt, rr, fb, oc, hb, av, er, ldd] = await Promise.all([
    sb.from('produtividade_dia').select('*').eq('agente_id', a.id).gte('data', `${mes}-01`).lte('data', fim).order('data'),
    sb.from('marcacoes_dia').select('*').eq('agente_id', a.id).order('data', { ascending: false }).limit(200),
    eqA ? tudo(() => sb.from('resultados_contas').select('id, agente_id, faturamento, cadencia, origem').eq('equipe_id', eqA).eq('mes', `${mes}-01`).order('id')) : sb.from('resultados_contas').select('id, agente_id, faturamento, cadencia, origem').eq('agente_id', a.id).eq('mes', `${mes}-01`),
    sb.from('resultados_contas').select('id').eq('agente_id', a.id).eq('mes', `${ant}-01`),
    sb.from('resultados_resumo').select('chave, valor').eq('mes', `${mes}-01`),
    sb.from('feedbacks').select('*').eq('agente_id', a.id).order('criado_em', { ascending: false }),
    sb.from('ocorrencias').select('*').eq('agente_id', a.id).order('data_auditoria', { ascending: false }),
    sb.from('habilidades').select('*').order('ordem'),
    sb.from('avaliacoes_habilidade').select('*').eq('agente_id', a.id).order('data').order('criado_em'),
    sb.from('erros_catalogo').select('id, curto, gravidade'),
    tudo(() => sb.from('leads_dia').select('data, agente_id, qtd').gte('data', `${mes}-01`).lte('data', fim).order('data').order('agente_id')),
  ]);
  const LI = leadsPorAgente(ldd.data, mes);
  const P = pd.data || [], MK = mk.data || [], FB = fb.data || [], OC = oc.data || [], AV = av.data || [];
  FBL = FB; OCL = OC;
  const abas = ABAS[perfil] || ['resumo']; if (!abas.includes(FA.aba)) FA.aba = abas[0];
  guardarFicha();
  const RES = Object.fromEntries((rr.data || []).map((x) => [x.chave, x.valor]));
  const nomesN = [N(a.nome), ...(a.agente_nomes || []).map((x) => N(x.nome))];

  // ---- números do mês ----
  const RE = rcEq.data || [], R = RE.filter((r) => r.agente_id === a.id);
  const contas = R.length, valor = R.reduce((s, r) => s + (+r.faturamento || 0), 0);
  const cad = R.filter((r) => r.cadencia != null); const cadM = cad.length ? cad.reduce((s, r) => s + r.cadencia, 0) / cad.length : null;
  const alerta = +(cfg.alerta_cadencia_dias ?? 7);
  let ref = +(cfg.meta_individual ?? 7); for (const n of nomesN) if (RES['meta_agente:' + n] != null) { ref = +RES['meta_agente:' + n]; break; }
  const leads = LI ? LI[a.id] || 0 : nomesN.reduce((s, n) => s + (+RES['leads:' + n] || 0), 0);
  const conv = R.filter((r) => ['SERMA', 'MASTER'].includes(N(r.origem))).length;
  const daEq = {}; for (const r of RE) daEq[r.agente_id] = (daEq[r.agente_id] || 0) + 1;
  const colegas = ag.data.filter((x) => x.papel === 'agente' && x.equipe_id === eqA && (x.ativo || daEq[x.id]));
  const pos = contas ? 1 + colegas.filter((x) => (daEq[x.id] || 0) > contas).length : null;
  const tT = P.reduce((s, x) => s + x.tempo, 0), tMed = P.length ? tT / P.length : null;
  const baixa = +(cfg.faixa_baixa_min ?? 90) * 60, alta = +(cfg.faixa_alta_min ?? 180) * 60;
  const faixa = (s) => s == null ? null : s < baixa ? 'Baixa' : s >= alta ? 'Alta' : 'Intermediária';
  let duTot = 0, duPass = 0;
  for (let k = 1; k <= ult; k++) { const iso = `${mes}-${String(k).padStart(2, '0')}`; const w = dow(iso); if (w >= 1 && w <= 5) { duTot++; if (iso <= hoje) duPass++; } }

  // ---- cabeçalho ----
  const eqN = (eq.data?.find((e) => e.id === eqA)?.nome || '') + (a.papel === 'closer' ? ' · Closer' : '');
  const lid = ld.data.find((l) => l.equipe_id === eqA);
  const closers = ag.data.filter((x) => x.papel === 'closer' && x.ativo && x.id !== a.id && (!x.escopo_equipe_id || x.escopo_equipe_id === eqA)).map((x) => x.nome);
  const desl = MK.filter((x) => x.status === 'Desligamento').map((x) => x.data).sort().pop() || (!a.ativo ? (a.agente_ramais || []).map((r) => r.ate).filter(Boolean).sort().pop() : null);
  const hab = (hb.data || []).map((h) => ({ ...h, r: interp(AV, a.id, h) }));
  const nota = (k) => (k.r.aj ? +k.r.aj.nota : k.r.m);
  const est = (k) => (k.r.aj ? k.r.aj.estagio : k.r.est) || 0;
  const porEst = [1, 2, 3].map((e) => [e, hab.filter((k) => est(k) === e).length]).filter(([, n]) => n);
  const cab = `<div class="card mb"><div class="row" style="gap:14px;flex-wrap:wrap"><span class="av" style="width:52px;height:52px;font-size:17px">${esc(ini(a.nome))}</span>
    <div style="flex:1 1 240px"><div class="row" style="gap:8px;flex-wrap:wrap"><h2 style="margin:0">${esc(a.nome)}</h2>${a.codigo ? `<span class="tag ln">${esc(a.codigo)}</span>` : ''}${a.ativo ? '<span class="tag ok">Ativo</span>' : `<span class="tag co">Desligado${desl ? ' em ' + fdy(desl) : ''}</span>`}</div>
    <div class="sm mut" style="margin-top:3px">${esc(eqN)}${lid ? ' · Head ' + esc(lid.nome) : ''}${closers.length ? ' · Closer ' + esc(closers.join(', ')) : ''}</div></div>
    <div class="sm" style="text-align:right">${!abas.includes('habilidades') ? '' : porEst.length ? porEst.map(([e, n]) => `<div>${n} ${ESTAGIOS[e].toLowerCase()}</div>`).join('') : '<span class="mut">Habilidades não avaliadas</span>'}</div></div></div>`;

  // ---- resumo do mês ----
  const kpis = `<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">
   <div class="kpi hl"><div class="l">Contas</div><div class="v">${contas}</div><div class="n">referência ${ref} · mês anterior ${(rcAnt.data || []).length}</div></div>
   <div class="kpi"><div class="l">Posição na equipe</div><div class="v">${pos ? pos + 'º' : '—'}</div><div class="n">${pos ? `de ${colegas.length} · ${brl(valor)}` : 'sem contas no mês'}</div></div>
   <div class="kpi"><div class="l">Tempo falado médio</div><div class="v">${hm(tMed)}</div><div class="n">${tMed == null ? 'sem atividade no mês' : `faixa ${faixa(tMed).toLowerCase()}`}</div></div>
   <div class="kpi"><div class="l">Cadência média</div><div class="v">${cadM == null ? '—' : n1(cadM) + ' dias'}</div><div class="n">${cadM != null && cadM > alerta ? `acima de ${alerta} dias` : 'até o fechamento'}</div></div>
   <div class="kpi"><div class="l">Conversão</div><div class="v">${leads ? n1(conv / leads * 100) + '%' : '—'}</div><div class="n">${leads ? `${conv} de ${nf(leads)} leads` : 'sem leads no mês'}</div></div></div>`;

  // ---- calendário (seg a sáb) ----
  const mkDia = Object.fromEntries(MK.filter((x) => x.data.startsWith(mes)).map((x) => [x.data, x.status]));
  const pDia = Object.fromEntries(P.map((x) => [x.data, x]));
  let cel = '', primeiro = true;
  for (let k = 1; k <= ult; k++) {
    const iso = `${mes}-${String(k).padStart(2, '0')}`, w = dow(iso); if (w === 0) continue;
    if (primeiro) { cel += '<div></div>'.repeat(w - 1); primeiro = false; }
    const p = pDia[iso], st = mkDia[iso];
    const cls = p ? { Baixa: 'bx', Alta: 'al', Intermediária: '' }[faixa(p.tempo)] : st ? 'mk' : iso > hoje ? 'fu' : 'vz';
    const tit = p ? `${fdy(iso)}: ${hm(p.tempo)} falado · ${p.contatos} contatos · ${p.discagens} discagens` : st ? `${fdy(iso)}: ${st}` : fdy(iso);
    cel += `<div class="d ${cls}" data-tip="${esc(tit)}"><b>${k}</b>${p ? hm(p.tempo) : st ? esc(st) : ''}</div>`;
  }
  const faltas = Object.values(mkDia).filter((s) => s === 'Falta').length;
  const cal = `<div class="card"><div class="row"><h2 style="margin:0">Calendário</h2><span class="sp"></span><span class="sm mut">${P.length} dia${P.length !== 1 ? 's' : ''} com atividade${faltas ? ` · ${faltas} falta${faltas > 1 ? 's' : ''}` : ''}</span></div>
    <div class="cal" style="margin-top:12px">${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => `<div class="h">${d}</div>`).join('')}${cel}</div>
    <div class="cleg"><span><i class="al"></i>Alta</span><span><i></i>Intermediária</span><span><i class="bx"></i>Baixa</span><span><i class="mk"></i>Marcação</span></div></div>`;

  // ---- pontos de atenção ----
  const stF = (f) => f.status === 'aplicado' ? 'Aplicado' : f.status === 'cancelado' ? 'Cancelado' : f.prazo && new Date(f.prazo) < new Date() ? 'Vencido' : 'Pendente';
  const at = [];
  const af = (await afastados()).get(a.id);   // de férias/afastado: sem alertas até voltar a produzir
  if (af) at.push(['Fora do ritmo', `${af.motivo} desde ${fdy(af.desde)}${af.ate ? ' até ' + fdy(af.ate) : ''}. Volta a contar nos alertas quando tiver produtividade de novo.`]);
  if (a.ativo && !af) {
    if (atual) { const esp = Math.floor(ref * duPass / Math.max(duTot, 1)); if (contas < esp) at.push(['Resultado', `Está com ${contas} conta${contas !== 1 ? 's' : ''}; pelo ritmo da referência de ${ref} deveria ter ${esp}. Precisa de mais ${ref - contas} até o fim do mês.`]); }
    else if (contas < ref) at.push(['Resultado', `Fechou o mês com ${contas} de ${ref} contas da referência.`]);
    if (tMed != null && tMed < baixa) at.push(['Produtividade', `Tempo falado médio de ${hm(tMed)}, abaixo da faixa de ${hm(baixa)}. Precisa de mais ${hm(baixa - tMed)} por dia.`]);
    if (faltas) at.push(['Produtividade', `${faltas} falta${faltas > 1 ? 's' : ''} no mês.`]);
    if (cadM != null && cadM > alerta) at.push(['Cadência', `Cadência média de ${n1(cadM)} dias, acima de ${alerta}. O follow-up está demorando.`]);
    const venc = FB.filter((f) => stF(f) === 'Vencido').length; if (venc) at.push(['Feedback', `${venc} feedback${venc > 1 ? 's' : ''} vencido${venc > 1 ? 's' : ''} sem aplicação.`]);
    const ultAp = FB.filter((f) => f.status === 'aplicado' && f.aplicado_em).map((f) => f.aplicado_em).sort().pop();
    const semA = +(cfg.sem_acompanhamento_dias ?? 15); if (ultAp && dias(ultAp, hoje) > semA) at.push(['Acompanhamento', `Último feedback aplicado há ${dias(ultAp, hoje)} dias.`]);
    const ocP = OC.filter((o) => o.providencia !== 'Sem providência' && !o.aplicada_em).length; if (ocP) at.push(['Qualidade', `${ocP} ocorrência${ocP > 1 ? 's' : ''} aguardando ${OC.some((o) => !o.providencia) ? 'decisão ou ' : ''}aplicação.`]);
    const gap = hab.filter((k) => nota(k) != null && nota(k) < REGRA.dev); if (gap.length) at.push(['Habilidades', `Abaixo de ${n1(REGRA.dev)}: ${gap.map((k) => `${k.nome.toLowerCase()} (${n1(nota(k))})`).join(', ')}.`]);
  }
  const aten = `<div class="card"><h2>Pontos de atenção</h2>${at.length ? `<div class="list">${at.map(([tp, tx]) => `<div class="li"><span class="dot"></span><div class="tx"><b class="sm">${tp}</b><div class="sm">${esc(tx)}</div></div></div>`).join('')}</div>` : `<div class="empty">${a.ativo ? 'Nada pede atenção agora.' : 'Agente desligado.'}</div>`}</div>`;

  // ---- habilidades ----
  const habC = `<div class="card"><h2>Habilidades</h2><div class="list hl2">${hab.map((k) => `<div class="li"><div class="tx"><b class="sm">${esc(k.nome)}</b><div class="sm mut">${est(k) ? ESTAGIOS[est(k)] + ' · nota ' + n1(nota(k)) : 'Não avaliada'}</div></div><div class="ac"><button class="btn s" data-skf="${k.id}">${perfil === 'admin' ? 'Avaliar ou ajustar' : 'Ver'}</button></div></div>`).join('')}</div></div>`;

  // ---- conteúdo da aba ----
  const stTag = (f) => { const st = stF(f); return `<span class="tag ${st === 'Aplicado' ? 'ok' : st === 'Vencido' ? 'co' : st === 'Cancelado' ? '' : 'yl'}">${st}</span>`; };
  let corpo = '';
  const evo = FA.aba === 'resumo' ? await cardEvolucao({ modo: 'ficha', agente: a, equipeId: a.equipe_id || a.escopo_equipe_id }) : '';
  if (FA.aba === 'resumo') corpo = perfil === 'financeiro' ? kpis + evo : `${kpis}${evo}<div class="grid g2 mb">${cal}${aten}</div>`;
  else if (FA.aba === 'habilidades') corpo = ['lider', 'closer'].includes(ctx.perfil.perfil) ? `<div class="grid hcg"><div>${cardAnotacoes(ctx, a.id, await carregarAnotacoes([a.id]), a.nome)}</div><div>${habC}</div></div>` : habC;
  else if (FA.aba === 'feedbacks') corpo = `<div class="card">${FB.length ? FB.map((f) => `<button class="prow fbr" data-fafb="${f.id}"><span class="prt"><b>${esc(f.conteudo?.tipo || f.titulo)}</b><span class="sm mut">${esc(f.titulo || '')} · ${fdy((f.aplicado_em || f.criado_em).slice(0, 10))}</span></span><span class="prv">${stTag(f)}</span></button>`).join('') : '<div class="empty">Nenhum feedback ainda.</div>'}</div>`;
  else if (FA.aba === 'tarefas') {
    const { data: TK } = await sb.from('tarefas').select('*').eq('agente_id', a.id).is('recorrencia', null).order('prazo', { nullsFirst: false });
    const stT = { afazer: ['A fazer', 'ln'], fazendo: ['Fazendo', 'yl'], feito: ['Feito', 'ok'] };
    corpo = `<div class="card">${(TK || []).length ? TK.map((t) => { const ck = t.checklist || [], ok = ck.filter((c) => c.ok).length, atras = t.status !== 'feito' && t.prazo && t.prazo < hoje;
      return `<div class="prow"><div class="prt"><b>${esc(t.titulo)}</b><span class="sm mut">${t.prazo ? (atras ? '<span style="color:var(--cot)">atrasada · </span>' : '') + 'prazo ' + fdy(t.prazo) : 'sem prazo'}${ck.length ? ` · checklist ${ok}/${ck.length}` : ''}</span></div><div class="prv"><span class="tag ${stT[t.status]?.[1] || ''}">${stT[t.status]?.[0] || t.status}</span></div></div>`; }).join('') : '<div class="empty">Nenhuma tarefa atribuída.</div>'}
      ${['lider', 'admin', 'closer'].includes(perfil) ? '<div class="row" style="margin-top:10px"><a class="btn s" href="#tarefas">Abrir tarefas</a></div>' : ''}</div>`;
  } else if (FA.aba === 'ocorrencias') {
    const erN = (id) => (er.data || []).find((x) => x.id === id);
    const pode = ['admin', 'suporte', 'diretoria', 'lider'].includes(perfil);
    corpo = `<div class="card">${pode ? '<div class="row mb"><span class="sp"></span><button class="btn p s" id="fanoc">Nova ocorrência</button></div>' : ''}
      ${OC.length ? OC.map((o) => `<button class="prow fbr" data-faoc="${o.id}"><span class="prt"><b>${esc(o.tipo === 'administrativa' ? (o.motivo || 'Ocorrência administrativa') : (erN(o.erro_id)?.curto || 'Ocorrência'))}</b><span class="sm mut">${o.tipo === 'administrativa' ? 'Administrativa · ' : ''}${fdy(o.data_auditoria)} · ${esc(o.providencia || 'providência a decidir')}${o.providencia && o.providencia !== 'Sem providência' && !o.aplicada_em ? ' · aguardando aplicação' : ''}</span></span>
        <span class="prv">${+o.desconto ? `<span class="tag co">multa ${brl2(o.desconto)}</span>` : '<span class="sm mut">sem desconto</span>'}</span></button>`).join('') : '<div class="empty">Nenhuma ocorrência.</div>'}</div>`;
  } else if (FA.aba === 'salario') {
    let X = null; try { X = (await calcularMes(mes)).pessoas.find((x) => x.pessoa === 'ag:' + a.id); } catch (e) { corpo = `<div class="card">${esc(e.message)}</div>`; }
    if (X && !X.regraOk) corpo = '<div class="card"><div class="empty">A regra salarial dos agentes ainda não foi cadastrada.</div></div>';
    else if (X) corpo = `<div class="card"><div class="hcal">
      <div><span>Salário fixo</span><b>${X.fixo != null ? brl2(X.fixo) : '—'}</b></div>
      <div><span>Comissão <small class="mut">(${esc(String(X.explica || '').replace(/^fixo [^+]*\+ /, ''))})</small></span><b>${brl2(X.comissao - X.extras.reduce((s, e) => s + e.valor, 0))}</b></div>
      ${X.extras.map((e) => `<div><span>${esc(e.nome)} <small class="mut">${esc(e.como)}</small></span><b>${brl2(e.valor)}</b></div>`).join('')}
      ${X.promos.filter((p) => p.status === 'validada').map((p) => `<div><span>${esc(p.nome)} <small class="mut">${esc(p.detalhe || '')}</small></span><b>${brl2(p.valor)}</b></div>`).join('')}
      ${X.descontos.map((d) => `<div><span>Ocorrência · ${esc(d.nome)} <small class="mut">${fdy(d.data)}</small></span><b>− ${brl2(d.valor)}</b></div>`).join('')}
      <div class="tot"><span>Total</span><b>${brl2(X.total)}</b></div></div>
      ${X.promoParcial ? `<p class="sm mut" style="margin-bottom:0">Em validação, fora do total: ${X.promos.filter((p) => p.status !== 'validada').map((p) => `${esc(p.nome)} (${brl2(p.valor)})`).join(', ')}.</p>` : ''}</div>`;
    else if (!corpo) corpo = '<div class="card"><div class="empty">Sem cálculo para este agente no mês.</div></div>';
    // promoções da folha semanal (pagas na semana, fora do salário): perfil alto, imparável, rei, pote, duplas…
    const { data: SW } = await sb.from('promo_registros').select('*, promocoes(nome, pagamento)').eq('agente_id', a.id).eq('mes_pagamento', `${mes}-01`).then((r) => r, () => ({ data: [] }));
    const sem = (SW || []).filter((r) => r.promocoes?.pagamento === 'semanal' && !r.no_salario && !['recusada', 'cancelada'].includes(r.status));
    const ating = (r) => { const ks = Object.keys(r.contas || {}).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort(); const s0 = String(r.referencia || ''); return ks.length ? ks[ks.length - 1] : (s0.includes('..') ? s0.split('..')[1] : s0).slice(0, 10); };
    const stS = (r) => r.pago_em ? '<span class="tag ok">pago</span>' : +r.valor_pago > 0 ? `<span class="tag yl">pago ${brl2(r.valor_pago)} · falta ${brl2(+r.valor - +r.valor_pago)}</span>` : r.status === 'validada' ? '<span class="tag ln">a pagar</span>' : `<span class="tag yl">${r.status === 'carencia' ? 'em carência' : r.status === 'validacao' ? 'em validação' : esc(r.status)}</span>`;
    if (sem.length) corpo += `<div class="card" style="margin-top:12px"><h2>Folha semanal · ${brl2(sem.reduce((t, r) => t + +r.valor, 0))}</h2><p class="sm mut" style="margin-top:0">Promoções pagas na semana, fora do salário.</p>
      ${sem.sort((x, y) => ating(x).localeCompare(ating(y))).map((r) => `<div class="prow"><div class="prt"><b>${esc(r.promocoes?.nome || 'Promoção')}</b><span class="sm mut">atingida em ${fdy(ating(r))} · ${esc(r.detalhe || '')}</span></div><div class="prv"><b>${brl2(r.valor)}</b>${stS(r)}</div></div>`).join('')}</div>`;
  }

  const meses = [...Array(6)].map((_, i) => { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  return `<div style="margin-bottom:14px"><button class="btn s" id="fvoltar">‹ Voltar</button></div><div class="top"><div><h1>Ficha do agente</h1><div class="sub">${MES[m - 1]} de ${y}</div></div><div class="ctrls"><select id="fasel" aria-label="Agente">${lista.map((x) => `<option value="${x.id}" ${x.id === a.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select><select id="fames" aria-label="Mês">${meses.map((x) => `<option value="${x}" ${x === mes ? 'selected' : ''}>${MES[+x.slice(5) - 1]} de ${x.slice(0, 4)}</option>`).join('')}</select></div></div>
  ${cab}${abas.length > 1 ? `<div class="tabs">${abas.map((k) => `<button data-faba="${k}" class="${FA.aba === k ? 'on' : ''}">${NOME_ABA[k]}${k === 'ocorrencias' && OC.length ? ` · ${OC.length}` : ''}</button>`).join('')}</div>` : ''}${corpo}`;
}

export function acoesAgente(e, ctx, render) {
  const t = e.target;
  const fa = t.closest('[data-fa]'); if (e.type === 'click' && fa) { FA.id = fa.dataset.fa; FA.mes = null; return; }
  if (ctx.rota !== 'agente') return;
  const skf = e.type === 'click' && t.closest('[data-skf]'); if (skf) { abrirAvaliacao(ctx, render, FA.id, skf.dataset.skf); return; }
  if (e.type === 'click') {
    const b = t.closest('button');
    if (b?.dataset.faba) { FA.aba = b.dataset.faba; return render(); }
    if (b?.dataset.fafb) { const f = FBL.find((x) => x.id === b.dataset.fafb); if (f) mostrarFeedback(f); return; }
    if (b?.dataset.faoc) return verOcorrencia(ctx, render, b.dataset.faoc);
    if (b?.id === 'fanoc') return novaOcorrenciaDe(ctx, render, FA.id);
  }
  if (e.type === 'click' && t.closest('#fvoltar')) { if (history.length > 1) history.back(); else location.hash = 'feedbacks'; return; }
  if (e.type === 'change') { if (t.id === 'fasel') { FA.id = t.value; render(); } if (t.id === 'fames') { FA.mes = t.value; render(); } }
}
