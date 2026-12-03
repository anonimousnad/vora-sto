/* Habilidades: mapa da equipe (com gaps) e esteira por agente; avaliação por indicadores de 0 a 5 e ajuste manual */
import { sb } from '../sb.js';
import { $, esc, fd, fdy, n1, ini, today, toast, modal, closeM } from '../ui.js';

const UI = { tab: 'map', eq: '', ag: null };
let D = null;
export const ESCALA = ['Não observado', 'Muito fraco', 'Fraco', 'Regular', 'Bom', 'Excelente'];
export const ESTAGIOS = ['Não avaliada', 'Em desenvolvimento', 'Em evolução', 'Consolidada'];
export const REGRA = { dev: 2.5, cons: 4 };
const MAXN = ESCALA.length - 1;
const media = (n) => n.reduce((a, b) => a + +b, 0) / n.length;

async function carregar() {
  const [eq, ag, hb, av, ld] = await Promise.all([
    sb.from('equipes').select('*').eq('ativo', true).order('ordem'),
    sb.from('agentes').select('id, nome, papel, equipe_id, escopo_equipe_id, ativo, ordem').order('ordem'),
    sb.from('habilidades').select('*').order('ordem'),
    sb.from('avaliacoes_habilidade').select('*').order('data').order('criado_em'),
    sb.from('liderancas').select('*'),
  ]);
  for (const r of [eq, ag, hb, av, ld]) if (r.error) throw r.error;
  D = { equipes: eq.data, agentes: ag.data, hab: hb.data.map((h) => ({ ...h, ind: h.criterios || [] })), av: av.data, liderancas: ld.data };
}

/* interpretação (mesma regra da prévia) — exportada para Relatórios e Ficha */
export function interp(avals, agId, sk) {
  const lst = avals.filter((a) => a.agente_id === agId && a.habilidade_id === sk.id);
  const av = lst.filter((a) => a.origem === 'rubrica');
  const aj = lst.filter((a) => a.origem === 'ajuste').pop() || null;
  if (!av.length) return { est: aj ? aj.estagio : 0, aj, txt: 'Ainda sem pontuação.', av, m: aj ? +aj.nota : null };
  const notas = (a) => (a.indicadores?.length ? a.indicadores.map(Number) : [+a.nota]);
  const L = av[av.length - 1], m = media(notas(L)), P = av.length > 1 ? media(notas(av[av.length - 2])) : null;
  const est = m < REGRA.dev ? 1 : m < REGRA.cons ? 2 : P != null && P >= REGRA.cons ? 3 : 2;
  let txt = `Média ${n1(m)} de ${MAXN} na última avaliação (${fd(L.data)})`;
  if (P != null) { const df = m - P; txt += df > 0.05 ? `, subindo ${n1(df)} desde ${fd(av[av.length - 2].data)}` : df < -0.05 ? `, caindo ${n1(-df)} desde ${fd(av[av.length - 2].data)}` : ', estável'; }
  txt += '.';
  if (m >= REGRA.cons && est === 2) txt += ` Precisa de mais uma avaliação a partir de ${n1(REGRA.cons)} para consolidar.`;
  const n = notas(L);
  if (sk.ind?.length === n.length && Math.min(...n) < Math.max(...n)) txt += ` Mais forte: ${sk.ind[n.indexOf(Math.max(...n))].toLowerCase()}. A trabalhar: ${sk.ind[n.indexOf(Math.min(...n))].toLowerCase()}.`;
  return { est, aj, txt, av, m, ult: n };
}
const notaDe = (r) => (r.aj ? +r.aj.nota : r.m ?? null);
const cor = (n) => (n == null ? '' : n < REGRA.dev ? 'h1' : n < REGRA.cons ? 'h2' : 'h3');
const abrev = (nome) => nome.split(/\s+/).filter((w) => w.length > 2).slice(0, 2).map((w) => w[0].toUpperCase() + w.slice(1, 4)).join(' ');

export async function paginaHabilidades(ctx) {
  try { await carregar(); } catch (e) { return `<div class="card">Não foi possível carregar as habilidades: ${esc(e.message)}</div>`; }
  const admin = ctx.perfil.perfil === 'admin';
  const meuEq = ctx.perfil.perfil === 'lider' ? D.liderancas.find((l) => l.id === ctx.perfil.lideranca_id)?.equipe_id : ctx.perfil.perfil === 'closer' ? ctx.escopo : null;
  const ags = D.agentes.filter((a) => a.papel === 'agente' && a.ativo && (!meuEq || a.equipe_id === meuEq));
  const tabs = `<div class="tabs" id="th">${[['map', 'Mapa por equipe'], ['est', 'Esteira por agente']].map(([k, n]) => `<button data-v="${k}" class="${UI.tab === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  if (!D.hab.length) return `<div class="top"><div><h1>Desenvolvimento de habilidades</h1></div></div><div class="card"><div class="empty">Nenhuma habilidade cadastrada.</div></div>`;
  if (UI.tab === 'map') {
    const mapa = (e) => {
      const lista = ags.filter((a) => a.equipe_id === e.id); if (!lista.length) return '';
      const col = D.hab.map((k) => { const v = lista.map((a) => notaDe(interp(D.av, a.id, k))).filter((x) => x != null); return v.length ? media(v) : null; });
      const gaps = col.map((m, i) => [m, i]).filter((x) => x[0] != null).sort((a, b) => a[0] - b[0]).slice(0, 3).map((x) => x[1]);
      return `<div class="card mb"><div class="row mb"><h2 style="margin:0">${esc(e.nome)}</h2><span class="sp"></span><span class="sm mut">${lista.length} agente${lista.length !== 1 ? 's' : ''}</span></div>
      <div class="scroll"><table class="t hm"><thead><tr><th class="sticky">Agente</th>${D.hab.map((k, i) => `<th class="${gaps.includes(i) ? 'gap' : ''}" title="${esc(k.nome)}">${esc(abrev(k.nome))}${gaps.includes(i) ? '<em>gap</em>' : ''}</th>`).join('')}</tr></thead><tbody>${lista.map((a) => `<tr><td class="sticky"><a href="#agente" data-fa="${a.id}">${esc(a.nome)}</a></td>${D.hab.map((k) => { const n = notaDe(interp(D.av, a.id, k)); return `<td class="c ${cor(n)}"><button data-hm="${a.id}|${k.id}" title="${esc(a.nome)} · ${esc(k.nome)}">${n == null ? '·' : n1(n)}</button></td>`; }).join('')}</tr>`).join('')}</tbody>
      <tfoot><tr><td class="sticky">Média</td>${col.map((m, i) => `<td class="c ${cor(m)} ${gaps.includes(i) ? 'gap' : ''}"><b>${m == null ? '—' : n1(m)}</b></td>`).join('')}</tr></tfoot></table></div></div>`;
    };
    const blocos = D.equipes.filter((e) => !meuEq || e.id === meuEq).map(mapa).join('');
    return `<div class="top"><div><h1>Desenvolvimento de habilidades</h1><div class="sub">Notas de 0 a ${MAXN} por agente. Clique numa nota para abrir a esteira do agente.</div></div></div>${tabs}
    ${blocos || '<div class="card"><div class="empty">Nenhum agente no seu escopo.</div></div>'}
    <div class="legend"><span><i class="h1"></i>abaixo de ${n1(REGRA.dev)}</span><span><i class="h2"></i>${n1(REGRA.dev)} a ${n1(REGRA.cons)}</span><span><i class="h3"></i>a partir de ${n1(REGRA.cons)}</span><span>· sem avaliação</span><span>As 3 colunas marcadas são o gap de cada equipe.</span></div>`;
  }
  let ag = ags.find((a) => a.id === UI.ag) || ags[0];
  if (!ag) return `<div class="top"><div><h1>Desenvolvimento de habilidades</h1></div></div>${tabs}<div class="card"><div class="empty">Nenhum agente no seu escopo.</div></div>`;
  UI.ag = ag.id;
  const rows = D.hab.map((sk) => {
    const r = interp(D.av, ag.id, sk); const est = r.aj ? r.aj.estagio : r.est;
    return `<div class="sk">${esc(sk.nome)}</div>${[0, 1, 2, 3].map((i) => `<div class="cl ${i < est && est > 0 ? 'fill' : i === est && est > 0 ? 'half' : ''} ${admin && i !== est && i > 0 ? 'can' : ''}" ${admin && i > 0 && i !== est ? `data-mv="${sk.id}|${i}"` : ''}>${i === est ? `<button class="pin ${r.aj ? 'adj' : ''} ${est === 0 ? 'na' : ''}" data-sk="${sk.id}">${est === 0 ? 'Sem nota' : n1(notaDe(r))}</button>` : ''}</div>`).join('')}`;
  }).join('');
  const det = D.hab.map((sk) => {
    const r = interp(D.av, ag.id, sk); if (!r.av.length && !r.aj) return '';
    return `<div class="li"><div class="tx"><div class="row"><b>${esc(sk.nome)}</b><span class="tag ${r.aj ? 'dk' : ''}">${ESTAGIOS[r.aj ? r.aj.estagio : r.est]}</span>${r.aj && r.av.length ? `<span class="sm mut">sugestão: ${ESTAGIOS[r.est]}</span>` : ''}</div><div class="sm" style="margin-top:4px">${esc(r.txt)}</div>${r.aj ? `<div class="sm mut">Ajustado para nota ${n1(+r.aj.nota)} em ${fdy(r.aj.data)}: ${esc(r.aj.justificativa || '')}</div>` : ''}</div><div class="ac"><button class="btn s" data-sk="${sk.id}">${admin ? 'Avaliar ou ajustar' : 'Ver avaliações'}</button></div></div>`;
  }).join('');
  const nomeEq = D.equipes.find((e) => e.id === ag.equipe_id)?.nome || '';
  return `<div class="top"><div><h1>Desenvolvimento de habilidades</h1><div class="sub">O estágio sai da interpretação das pontuações de 0 a ${MAXN}. Nunca é definitivo e pode ser ajustado pela administradora.</div></div><div class="ctrls"><select id="hag" aria-label="Agente">${ags.map((a) => `<option value="${a.id}" ${a.id === ag.id ? 'selected' : ''}>${esc(a.nome)}</option>`).join('')}</select></div></div>${tabs}
  <div class="card mb"><div class="row mb"><div class="who"><span class="av">${esc(ini(ag.nome))}</span><div><b>${esc(ag.nome)}</b></div></div><span class="sp"></span><span class="sm mut">${esc(nomeEq)}</span></div><div class="scroll"><div class="track" style="min-width:600px"><div></div>${ESTAGIOS.map((e) => `<div class="h">${esc(e)}</div>`).join('')}${rows}</div></div>
  <div class="legend"><span><i style="background:var(--co)"></i>Sugestão pela média das pontuações</span><span><i style="background:var(--gr)"></i>Nota ajustada</span>${admin ? '<span>Clique em outro estágio para ajustar</span>' : ''}</div></div>
  <div class="card"><h2>Leitura das avaliações</h2><div class="list">${det || `<div class="empty">Nenhuma habilidade avaliada para este agente ainda.${admin ? ' Clique no ponteiro de uma habilidade para fazer a primeira avaliação.' : ''}</div>`}</div></div>`;
}

function skForm(ctx, render, skId) {
  const admin = ctx.perfil.perfil === 'admin';
  const ag = D.agentes.find((a) => a.id === UI.ag), sk = D.hab.find((s) => s.id === +skId), r = interp(D.av, ag.id, sk);
  const notas = (a) => (a.indicadores?.length ? a.indicadores.map(Number) : [+a.nota]);
  const hist = r.av.length ? `<div class="scroll mb"><table class="t"><thead><tr><th>Data</th>${sk.ind.map((x, i) => `<th class="n" title="${esc(x)}">Ind. ${i + 1}</th>`).join('')}<th class="n">Média</th><th>Observação</th></tr></thead><tbody>${r.av.map((a) => `<tr><td>${fdy(a.data)}</td>${sk.ind.map((_, i) => `<td class="n">${notas(a)[i] ?? '—'}</td>`).join('')}<td class="n">${n1(media(notas(a)))}</td><td class="sm">${esc(a.observacao || '')}</td></tr>`).join('')}</tbody></table></div>` : '';
  const inds = `<ol class="sm" style="margin:0 0 12px;padding-left:20px">${sk.ind.map((i) => `<li>${esc(i)}</li>`).join('')}</ol>`;
  if (!admin) return modal(`<h2>${esc(sk.nome)} · ${esc(ag.nome)}</h2><p class="sm">${esc(r.txt)}</p>${inds}${hist}<div class="foot"><button class="btn" data-close>Fechar</button></div>`, true);
  const estAtual = r.aj ? r.aj.estagio : r.est;
  modal(`<h2>${esc(sk.nome)} · ${esc(ag.nome)}</h2><p class="sm">${esc(r.txt)}</p>${hist}
  <form class="form" id="fsk"><h3>Nova avaliação</h3>${sk.ind.map((x, i) => `<label class="f">${i + 1}. ${esc(x)}<select class="skn">${ESCALA.map((e, j) => `<option value="${j}">${j} · ${esc(e)}</option>`).join('')}</select></label>`).join('')}
  <div class="fr"><label class="f">Data<input type="date" id="skd" value="${today()}"></label></div>
  <label class="f">Observação<textarea id="sko" rows="2"></textarea></label>
  <div class="foot"><button type="button" class="btn" data-close>Fechar</button><button class="btn p">Salvar avaliação</button></div></form>
  <form class="form" id="faj" style="border-top:1px solid var(--ln);padding-top:16px;margin-top:16px"><h3>Ajustar estágio manualmente</h3><div class="fr"><label class="f">Estágio<select id="aje">${ESTAGIOS.map((e, i) => `<option value="${i}" ${estAtual === i ? 'selected' : ''}>${e}</option>`).join('')}</select></label><label class="f">Nota (0 a ${MAXN})<input type="number" id="ajn" min="0" max="${MAXN}" step="0.5" value="${notaDe(r) ?? 0}"></label><label class="f">Justificativa<input type="text" id="ajj" required value="${esc(r.aj?.justificativa || '')}"></label></div>
  <div class="foot">${r.aj ? '<button type="button" class="btn" id="ajx">Voltar para a sugestão</button>' : ''}<button class="btn d">Aplicar ajuste</button></div></form>`, true);
  $('#fsk').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const ind = [...document.querySelectorAll('.skn')].map((x) => +x.value);
    const { error } = await sb.from('avaliacoes_habilidade').insert({ agente_id: ag.id, habilidade_id: sk.id, nota: Math.round(media(ind) * 10) / 10, indicadores: ind, observacao: $('#sko').value.trim() || null, origem: 'rubrica', data: $('#skd').value, por: ctx.perfil.id });
    closeM(); if (error) return toast(error.message); render(); toast('Avaliação registrada.');
  });
  $('#faj').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { error } = await sb.from('avaliacoes_habilidade').insert({ agente_id: ag.id, habilidade_id: sk.id, nota: +$('#ajn').value, estagio: +$('#aje').value, justificativa: $('#ajj').value.trim(), origem: 'ajuste', data: today(), por: ctx.perfil.id });
    closeM(); if (error) return toast(error.message); render(); toast('Estágio ajustado.');
  });
  $('#ajx')?.addEventListener('click', async () => { const { error } = await sb.from('avaliacoes_habilidade').delete().eq('agente_id', ag.id).eq('habilidade_id', sk.id).eq('origem', 'ajuste'); closeM(); if (error) return toast(error.message); render(); });
}

function moveForm(ctx, render, skId, est) {
  const ag = D.agentes.find((a) => a.id === UI.ag), sk = D.hab.find((s) => s.id === +skId), r = interp(D.av, ag.id, sk);
  const def = est === 1 ? Math.max(0, REGRA.dev - 1) : est === 2 ? (REGRA.dev + REGRA.cons) / 2 : Math.min(MAXN, REGRA.cons + 0.5);
  const fe = est === 1 ? `abaixo de ${n1(REGRA.dev)}` : est === 2 ? `de ${n1(REGRA.dev)} a ${n1(REGRA.cons)}` : `a partir de ${n1(REGRA.cons)}`;
  modal(`<h2>Ajustar ${esc(sk.nome)}</h2><p>${esc(ag.nome)}: de <b>${ESTAGIOS[r.aj ? r.aj.estagio : r.est]}</b> para <b>${ESTAGIOS[est]}</b>.</p>
  <form class="form" id="fmv"><div class="fr"><label class="f">Nova nota (0 a ${MAXN})<input type="number" id="mvn" min="0" max="${MAXN}" step="0.5" value="${Math.round(def * 2) / 2}" required></label><label class="f">Justificativa<input type="text" id="mvj" required></label></div>
  <p class="sm mut" style="margin:0">${ESTAGIOS[est]}: nota ${fe}.</p><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Confirmar mudança</button></div></form>`);
  $('#fmv').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { error } = await sb.from('avaliacoes_habilidade').insert({ agente_id: ag.id, habilidade_id: sk.id, nota: +$('#mvn').value, estagio: est, justificativa: $('#mvj').value.trim(), origem: 'ajuste', data: today(), por: ctx.perfil.id });
    closeM(); if (error) return toast(error.message); render(); toast(`${sk.nome}: ${ESTAGIOS[est]}.`);
  });
}

export function acoesHabilidades(e, ctx, render) {
  const t = e.target;
  const hl = e.type === 'click' && t.closest('[data-hab]'); if (hl) { UI.ag = hl.dataset.hab; UI.tab = 'est'; return; }
  if (ctx.rota !== 'habilidades' || !D) return;
  if (e.type === 'change') { if (t.id === 'mheq') { UI.eq = t.value; return render(); } if (t.id === 'hag') { UI.ag = t.value; return render(); } return; }
  const mv = t.closest('[data-mv]'); if (mv && !t.closest('button')) { const [sk, est] = mv.dataset.mv.split('|'); return moveForm(ctx, render, sk, +est); }
  const b = t.closest('button'); if (!b) return;
  if (b.closest('#th') && b.dataset.v) { UI.tab = b.dataset.v; return render(); }
  if (b.dataset.hm) { const [ag] = b.dataset.hm.split('|'); UI.ag = ag; UI.tab = 'est'; return render(); }
  if (b.dataset.sk) return skForm(ctx, render, b.dataset.sk);
}

/* usado pela ficha do agente: abre a avaliação/ajuste de uma habilidade */
export async function abrirAvaliacao(ctx, render, agId, skId) {
  await carregar();
  UI.ag = agId;
  skForm(ctx, render, skId);
}
