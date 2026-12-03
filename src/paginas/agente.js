/* Ficha do agente em blocos pequenos: cabeçalho, resumo do mês, calendário, pontos de atenção, linha do tempo e habilidades */
import { sb } from '../sb.js';
import { esc, hm, fdy, nf, n1, ini, today, MES, dow } from '../ui.js';
import { interp, ESTAGIOS, REGRA, abrirAvaliacao } from './habilidades.js';

export const FA = { id: null, mes: null };
const N = (v) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const brl = (v) => 'R$ ' + Math.round(v || 0).toLocaleString('pt-BR');
const dias = (a, b) => Math.floor((new Date(b) - new Date(a)) / 864e5);

export async function paginaAgente(ctx) {
  const perfil = ctx.perfil.perfil;
  const [eq, ag, ld, cf] = await Promise.all([
    sb.from('equipes').select('*').order('ordem'),
    sb.from('agentes').select('id, nome, papel, equipe_id, escopo_equipe_id, rotulo, ativo, ordem, agente_ramais(ramal, desde, ate), agente_nomes(nome)').order('ordem'),
    sb.from('liderancas').select('*'),
    sb.from('configuracoes').select('*'),
  ]);
  if (ag.error) return `<div class="card">${esc(ag.error.message)}</div>`;
  const cfg = Object.fromEntries((cf.data || []).map((x) => [x.chave, x.valor]));
  const meuEq = perfil === 'lider' ? ld.data.find((l) => l.id === ctx.perfil.lideranca_id)?.equipe_id : perfil === 'closer' ? ctx.escopo : null;
  const vis = (a) => !meuEq || (a.equipe_id || a.escopo_equipe_id) === meuEq;
  const lista = ag.data.filter((a) => a.papel === 'agente' && vis(a) && (a.ativo || a.id === FA.id));
  const a = lista.find((x) => x.id === FA.id) || lista[0];
  if (!a) return '<div class="card"><div class="empty">Nenhum agente no seu escopo.</div></div>';
  FA.id = a.id;
  const hoje = today(), mes = FA.mes || hoje.slice(0, 7), atual = mes === hoje.slice(0, 7);
  const [y, m] = mes.split('-').map(Number); const ult = new Date(y, m, 0).getDate(); const fim = `${mes}-${String(ult).padStart(2, '0')}`;
  const ant = (() => { const d = new Date(y, m - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })();
  const [pd, mk, rcEq, rcAnt, rr, fb, oc, hb, av, er, lg] = await Promise.all([
    sb.from('produtividade_dia').select('*').eq('agente_id', a.id).gte('data', `${mes}-01`).lte('data', fim).order('data'),
    sb.from('marcacoes_dia').select('*').eq('agente_id', a.id).order('data', { ascending: false }).limit(200),
    a.equipe_id ? sb.from('resultados_contas').select('id, agente_id, faturamento, cadencia, origem').eq('equipe_id', a.equipe_id).eq('mes', `${mes}-01`).order('id') : sb.from('resultados_contas').select('id, agente_id, faturamento, cadencia, origem').eq('agente_id', a.id).eq('mes', `${mes}-01`),
    sb.from('resultados_contas').select('id').eq('agente_id', a.id).eq('mes', `${ant}-01`),
    sb.from('resultados_resumo').select('chave, valor').eq('mes', `${mes}-01`),
    sb.from('feedbacks').select('*').eq('agente_id', a.id).order('criado_em', { ascending: false }),
    perfil === 'closer' ? Promise.resolve({ data: [] }) : sb.from('ocorrencias').select('*').eq('agente_id', a.id).order('data_auditoria', { ascending: false }),
    sb.from('habilidades').select('*').order('ordem'),
    sb.from('avaliacoes_habilidade').select('*').eq('agente_id', a.id).order('data').order('criado_em'),
    sb.from('erros_catalogo').select('id, curto, gravidade'),
    ['admin', 'lider'].includes(perfil) ? sb.rpc('minhas_ligacoes') : Promise.resolve({ data: [] }),
  ]);
  const P = pd.data || [], MK = mk.data || [], FB = fb.data || [], OC = oc.data || [], AV = av.data || [];
  const RES = Object.fromEntries((rr.data || []).map((x) => [x.chave, x.valor]));
  const nomesN = [N(a.nome), ...(a.agente_nomes || []).map((x) => N(x.nome))];

  // ---- números do mês ----
  const RE = rcEq.data || [], R = RE.filter((r) => r.agente_id === a.id);
  const contas = R.length, valor = R.reduce((s, r) => s + (+r.faturamento || 0), 0);
  const cad = R.filter((r) => r.cadencia != null); const cadM = cad.length ? cad.reduce((s, r) => s + r.cadencia, 0) / cad.length : null;
  const alerta = +(cfg.alerta_cadencia_dias ?? 7);
  let ref = +(cfg.meta_individual ?? 7); for (const n of nomesN) if (RES['meta_agente:' + n] != null) { ref = +RES['meta_agente:' + n]; break; }
  const leads = nomesN.reduce((s, n) => s + (+RES['leads:' + n] || 0), 0);
  const conv = R.filter((r) => ['SERMA', 'MASTER'].includes(N(r.origem))).length;
  const daEq = {}; for (const r of RE) daEq[r.agente_id] = (daEq[r.agente_id] || 0) + 1;
  const colegas = ag.data.filter((x) => x.papel === 'agente' && x.equipe_id === a.equipe_id && (x.ativo || daEq[x.id]));
  const pos = contas ? 1 + colegas.filter((x) => (daEq[x.id] || 0) > contas).length : null;
  const tT = P.reduce((s, x) => s + x.tempo, 0), tMed = P.length ? tT / P.length : null;
  const baixa = +(cfg.faixa_baixa_min ?? 90) * 60, alta = +(cfg.faixa_alta_min ?? 180) * 60;
  const faixa = (s) => s == null ? null : s < baixa ? 'Baixa' : s >= alta ? 'Alta' : 'Intermediária';
  let duTot = 0, duPass = 0;
  for (let k = 1; k <= ult; k++) { const iso = `${mes}-${String(k).padStart(2, '0')}`; const w = dow(iso); if (w >= 1 && w <= 5) { duTot++; if (iso <= hoje) duPass++; } }

  // ---- cabeçalho ----
  const eqN = eq.data?.find((e) => e.id === a.equipe_id)?.nome || '';
  const lid = ld.data.find((l) => l.equipe_id === a.equipe_id);
  const closers = ag.data.filter((x) => x.papel === 'closer' && x.ativo && (!x.escopo_equipe_id || x.escopo_equipe_id === a.equipe_id)).map((x) => x.nome);
  const desl = MK.filter((x) => x.status === 'Desligamento').map((x) => x.data).sort().pop() || (!a.ativo ? (a.agente_ramais || []).map((r) => r.ate).filter(Boolean).sort().pop() : null);
  const hab = (hb.data || []).map((h) => ({ ...h, r: interp(AV, a.id, h) }));
  const nota = (k) => (k.r.aj ? +k.r.aj.nota : k.r.m);
  const est = (k) => (k.r.aj ? k.r.aj.estagio : k.r.est) || 0;
  const porEst = [1, 2, 3].map((e) => [e, hab.filter((k) => est(k) === e).length]).filter(([, n]) => n);
  const cab = `<div class="card mb"><div class="row" style="gap:14px;flex-wrap:wrap"><span class="av" style="width:52px;height:52px;font-size:17px">${esc(ini(a.nome))}</span>
    <div style="flex:1 1 240px"><div class="row" style="gap:8px;flex-wrap:wrap"><h2 style="margin:0">${esc(a.nome)}</h2>${a.ativo ? '<span class="tag ok">Ativo</span>' : `<span class="tag co">Desligado${desl ? ' em ' + fdy(desl) : ''}</span>`}</div>
    <div class="sm mut" style="margin-top:3px">${esc(eqN)}${lid ? ' · Liderança ' + esc(lid.nome) : ''}${closers.length ? ' · Closer ' + esc(closers.join(', ')) : ''}</div></div>
    <div class="sm" style="text-align:right">${porEst.length ? porEst.map(([e, n]) => `<div>${n} ${ESTAGIOS[e].toLowerCase()}</div>`).join('') : '<span class="mut">Habilidades não avaliadas</span>'}</div></div></div>`;

  // ---- resumo do mês ----
  const kpis = `<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">
   <div class="kpi hl"><div class="l">Contas</div><div class="v">${contas}</div><div class="n">referência ${ref} · mês anterior ${(rcAnt.data || []).length}</div></div>
   <div class="kpi"><div class="l">Posição na equipe</div><div class="v">${pos ? pos + 'º' : '—'}</div><div class="n">${pos ? `de ${colegas.length} · ${brl(valor)}` : 'sem contas no mês'}</div></div>
   <div class="kpi"><div class="l">Tempo falado médio</div><div class="v">${hm(tMed)}</div><div class="n">${tMed == null ? 'sem atividade no mês' : `faixa ${faixa(tMed).toLowerCase()}`}</div></div>
   <div class="kpi"><div class="l">Cadência média</div><div class="v">${cadM == null ? '—' : n1(cadM) + ' dias'}</div><div class="n">${cadM != null && cadM > alerta ? `acima de ${alerta} dias` : 'até o fechamento'}</div></div>
   <div class="kpi"><div class="l">Conversão</div><div class="v">${leads ? n1(conv / leads * 100) + '%' : '—'}</div><div class="n">${leads ? `${conv} de ${nf(leads)} leads Serma + Master` : 'sem leads no mês'}</div></div></div>`;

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
    cel += `<div class="d ${cls}" title="${esc(tit)}"><b>${k}</b>${p ? hm(p.tempo) : st ? esc(st) : ''}</div>`;
  }
  const faltas = Object.values(mkDia).filter((s) => s === 'Falta').length;
  const cal = `<div class="card"><div class="row"><h2 style="margin:0">Calendário</h2><span class="sp"></span><span class="sm mut">${P.length} dia${P.length !== 1 ? 's' : ''} com atividade${faltas ? ` · ${faltas} falta${faltas > 1 ? 's' : ''}` : ''}</span></div>
    <div class="cal" style="margin-top:12px">${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => `<div class="h">${d}</div>`).join('')}${cel}</div>
    <div class="cleg"><span><i class="al"></i>Alta</span><span><i></i>Intermediária</span><span><i class="bx"></i>Baixa</span><span><i class="mk"></i>Marcação</span></div></div>`;

  // ---- pontos de atenção ----
  const stF = (f) => f.status === 'aplicado' ? 'Aplicado' : f.status === 'cancelado' ? 'Cancelado' : f.prazo && new Date(f.prazo) < new Date() ? 'Vencido' : 'Pendente';
  const at = [];
  if (a.ativo) {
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

  // ---- linha do tempo ----
  const ER = (id) => (er.data || []).find((e) => e.id === id);
  const HN = (id) => (hb.data || []).find((h) => h.id === id)?.nome || 'Habilidade';
  const tl = [];
  for (const f of FB) tl.push({ d: (f.aplicado_em || f.criado_em).slice(0, 10), tp: 'Feedback', tx: `${f.conteudo?.tipo || f.titulo}${f.conteudo?.ideia ? ' · ' + f.conteudo.ideia : ''}`, tag: stF(f) });
  for (const o of OC) tl.push({ d: o.data_auditoria, tp: 'Ocorrência', tx: `${ER(o.erro_id)?.curto || 'Erro'} (${(ER(o.erro_id)?.gravidade || '').toLowerCase()}) · ${o.providencia || 'a decidir'}${o.aplicada_em ? ', aplicada' : ''}` });
  const avG = {}; for (const v of AV) { const k = v.data + '|' + v.origem; (avG[k] ||= []).push(v); }
  for (const [k, l] of Object.entries(avG)) { const [d, o] = k.split('|'); tl.push({ d, tp: o === 'ajuste' ? 'Ajuste de habilidade' : 'Avaliação de habilidades', tx: l.map((v) => `${HN(v.habilidade_id)} ${n1(+v.nota)}`).join(' · ') }); }
  for (const x of MK) tl.push({ d: x.data, tp: 'Marcação', tx: x.status });
  for (const x of (lg.data || []).filter((x) => x.agente_nome === a.nome)) {
    if (tl.some((t) => t.envio === x.envio)) continue;
    tl.push({ d: x.criado_em.slice(0, 10), tp: 'Ligação', tx: `${{ boa: 'Ligação boa', ruim: 'Ligação ruim', outra: 'Ligação' }[x.tipo]}${x.observacao ? ' · ' + x.observacao : ''}`, envio: x.envio });
  }
  tl.sort((p, q) => q.d.localeCompare(p.d));
  const tagC = { Vencido: 'co', Pendente: 'ln', Aplicado: 'ok', Cancelado: '' };
  const linha = `<div class="card"><h2>Linha do tempo</h2>${tl.length ? `<div class="list scroll" style="max-height:380px">${tl.slice(0, 60).map((t) => `<div class="li"><span class="sm mut" style="flex:none;width:5.6em">${fdy(t.d)}</span><div class="tx"><b class="sm">${esc(t.tp)}</b>${t.tag ? ` <span class="tag ${tagC[t.tag]}">${t.tag}</span>` : ''}<div class="sm">${esc(t.tx)}</div></div></div>`).join('')}</div>` : '<div class="empty">Nada registrado ainda.</div>'}</div>`;

  // ---- habilidades ----
  const habC = `<div class="card"><h2>Habilidades</h2><div class="list">${hab.map((k) => `<div class="li"><div class="tx"><b class="sm">${esc(k.nome)}</b><div class="sm mut">${est(k) ? ESTAGIOS[est(k)] + ' · nota ' + n1(nota(k)) : 'Não avaliada'}</div></div><div class="ac"><button class="btn s" data-skf="${k.id}">${perfil === 'admin' ? 'Avaliar ou ajustar' : 'Ver'}</button></div></div>`).join('')}</div><a class="btn s" href="#habilidades" data-hab="${a.id}" style="margin-top:10px">Abrir esteira</a></div>`;

  const meses = [...Array(6)].map((_, i) => { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  return `<div style="margin-bottom:14px"><button class="btn s" id="fvoltar">‹ Voltar</button></div><div class="top"><div><h1>Ficha do agente</h1><div class="sub">${MES[m - 1]} de ${y}</div></div><div class="ctrls"><select id="fasel" aria-label="Agente">${lista.map((x) => `<option value="${x.id}" ${x.id === a.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select><select id="fames" aria-label="Mês">${meses.map((x) => `<option value="${x}" ${x === mes ? 'selected' : ''}>${MES[+x.slice(5) - 1]} de ${x.slice(0, 4)}</option>`).join('')}</select></div></div>
  ${cab}${kpis}<div class="grid g2 mb">${cal}${aten}</div><div class="grid g2">${linha}${habC}</div>`;
}

export function acoesAgente(e, ctx, render) {
  const t = e.target;
  const fa = t.closest('[data-fa]'); if (e.type === 'click' && fa) { FA.id = fa.dataset.fa; FA.mes = null; return; }
  if (ctx.rota !== 'agente') return;
  const skf = e.type === 'click' && t.closest('[data-skf]'); if (skf) { abrirAvaliacao(ctx, render, FA.id, skf.dataset.skf); return; }
  if (e.type === 'click' && t.closest('#fvoltar')) { if (history.length > 1) history.back(); else location.hash = 'equipes'; return; }
  if (e.type === 'change') { if (t.id === 'fasel') { FA.id = t.value; render(); } if (t.id === 'fames') { FA.mes = t.value; render(); } }
}
