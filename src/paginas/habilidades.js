/* Habilidades: mapa por equipe (com gaps); avaliação por indicadores de 0 a 5 e ajuste manual (também pela ficha do agente) */
import { sb } from '../sb.js';
import { $, esc, fd, fdy, n1, ini, today, toast, modal, closeM, lembrar, ic } from '../ui.js';

const UI = lembrar('habilidades', { ag: null }, ['ag']);
let D = null;
export const ESCALA = ['Não observado', 'Muito fraco', 'Fraco', 'Regular', 'Bom', 'Excelente'];
export const ESTAGIOS = ['Não avaliada', 'Em desenvolvimento', 'Em evolução', 'Consolidada'];
export const REGRA = { dev: 2.5, cons: 4 };
/* critério extra, igual para todas as habilidades: entra na média e impede "Consolidada" quando fica abaixo de 4 */
export const CONSTANCIA = 'Constância: aplica a habilidade em todas as ligações, não só de vez em quando';
export const comConstancia = (h) => ({ ...h, ind: [...(h.criterios || []), CONSTANCIA] });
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
  D = { equipes: eq.data, agentes: ag.data, hab: hb.data.map(comConstancia), av: av.data, liderancas: ld.data };
}

/* interpretação (mesma regra da prévia) — exportada para Relatórios e Ficha */
export function interp(avals, agId, sk) {
  const lst = avals.filter((a) => a.agente_id === agId && a.habilidade_id === sk.id);
  const av = lst.filter((a) => a.origem === 'rubrica');
  const aj = lst.filter((a) => a.origem === 'ajuste').pop() || null;
  const na = lst.filter((a) => a.origem === 'na').pop() || null;   // "não avaliar": fica fora das médias e dos gaps
  if (na) return { est: 0, aj: null, na, txt: `Não avaliada para este agente: ${na.justificativa || 'sem justificativa'}.`, av, m: null };
  if (!av.length) return { est: aj ? aj.estagio : 0, aj, txt: 'Ainda sem pontuação.', av, m: aj ? +aj.nota : null };
  const notas = (a) => (a.indicadores?.length ? a.indicadores.map(Number) : [+a.nota]);
  const L = av[av.length - 1], m = media(notas(L)), P = av.length > 1 ? media(notas(av[av.length - 2])) : null;
  const nL = notas(L), temC = (sk.criterios?.length ?? -1) + 1 === nL.length, cst = temC ? nL[nL.length - 1] : null;
  let est = m < REGRA.dev ? 1 : m < REGRA.cons ? 2 : P != null && P >= REGRA.cons ? 3 : 2;
  if (est === 3 && cst != null && cst < REGRA.cons) est = 2;
  let txt = `Média ${n1(m)} de ${MAXN} na última avaliação (${fd(L.data)})`;
  if (P != null) { const df = m - P; txt += df > 0.05 ? `, subindo ${n1(df)} desde ${fd(av[av.length - 2].data)}` : df < -0.05 ? `, caindo ${n1(-df)} desde ${fd(av[av.length - 2].data)}` : ', estável'; }
  txt += '.';
  if (cst != null && cst < REGRA.cons && m >= REGRA.dev) txt += ` Sabe fazer, mas aplica sem constância (${cst} de ${MAXN}).`;
  else if (m >= REGRA.cons && est === 2) txt += ` Precisa de mais uma avaliação a partir de ${n1(REGRA.cons)} para consolidar.`;
  const n = notas(L);
  const ind = sk.ind || (temC ? [...sk.criterios, CONSTANCIA] : null);
  if (ind?.length === n.length && Math.min(...n) < Math.max(...n)) { const nm = (i) => (ind[i] === CONSTANCIA ? 'constância' : ind[i].toLowerCase()); txt += ` Mais forte: ${nm(n.indexOf(Math.max(...n)))}. A trabalhar: ${nm(n.indexOf(Math.min(...n)))}.`; }
  return { est, aj, txt, av, m, ult: n, cst };
}
const notaDe = (r) => (r.aj ? +r.aj.nota : r.m ?? null);

/* ---------- anotações do closer: só o closer e o head da equipe veem (regra no banco) ---------- */
export async function carregarAnotacoes(ids) {
  if (!ids.length) return [];
  const { data } = await sb.from('habilidade_anotacoes').select('*').in('agente_id', ids).order('criado_em', { ascending: false }).then((r) => r, () => ({ data: [] }));
  return data || [];
}
const quando = (iso) => { const d = new Date(iso); return `${fdy(d.toLocaleDateString('sv'))} ${d.toTimeString().slice(0, 5)}`; };
const itemAnot = (n, meu) => `<div class="anoi" data-anoi="${n.id}"><div class="sm mut">${quando(n.criado_em)} · ${esc(n.autor_nome || 'Closer')}${n.atualizado_em ? ' · editada' : ''}</div>
  <div class="anotx">${esc(n.texto)}</div>${n.autor_id === meu ? `<div class="anoa"><button class="lk" data-anoed="${n.id}">Editar</button><button class="lk" data-anodel="${n.id}">Apagar</button></div>` : ''}</div>`;
export function cardAnotacoes(ctx, agId, lista, nomeAg = '') {
  const escreve = ctx.perfil.perfil === 'closer';
  const minhas = lista.filter((n) => n.agente_id === agId);
  return `<div class="card anot" data-anocard="${agId}"><div class="row" style="align-items:baseline"><h2 style="margin:0">Anotações do closer</h2><span class="sp"></span><span class="sm mut">${ic('lock', 13)} só o closer e o head da equipe veem</span></div>
  ${escreve ? `<form class="anof" data-anof="${agId}"><textarea rows="3" maxlength="4000" placeholder="O que você observou${nomeAg ? ' em ' + esc(nomeAg.split(' ')[0]) : ''}, o que combinou e o que acompanhar na próxima ligação…" required></textarea><div class="foot" style="margin-top:6px"><button class="btn p s">Salvar anotação</button></div></form>` : ''}
  <div class="anol">${minhas.map((n) => itemAnot(n, ctx.perfil.id)).join('') || `<p class="sm mut anovz" style="margin:8px 0 0">${escreve ? 'Nenhuma anotação ainda. Escreva a primeira acima.' : 'O closer ainda não fez anotações sobre este agente.'}</p>`}</div></div>`;
}
if (!window.__anotLig) {
  window.__anotLig = true;
  document.addEventListener('submit', async (ev) => {
    const f = ev.target.closest?.('[data-anof]'); if (!f) return;
    ev.preventDefault(); const ta = f.querySelector('textarea'), txt = ta.value.trim(); if (!txt) return;
    const b = f.querySelector('button'); b.disabled = true;
    const { data, error } = await sb.from('habilidade_anotacoes').insert({ agente_id: f.dataset.anof, texto: txt }).select().single();
    b.disabled = false; if (error) return toast(error.message);
    ta.value = ''; const l = f.closest('.anot').querySelector('.anol'); l.querySelector('.anovz')?.remove();
    l.insertAdjacentHTML('afterbegin', itemAnot(data, data.autor_id)); toast('Anotação salva. O head da equipe foi avisado.');
  });
  document.addEventListener('click', async (ev) => {
    const del = ev.target.closest?.('[data-anodel]'), ed = ev.target.closest?.('[data-anoed]'), sv = ev.target.closest?.('[data-anosv]');
    if (del) {
      if (!confirm('Apagar esta anotação?')) return;
      const { error } = await sb.from('habilidade_anotacoes').delete().eq('id', del.dataset.anodel); if (error) return toast(error.message);
      del.closest('.anoi').remove(); toast('Anotação apagada.');
    } else if (ed) {
      const it = ed.closest('.anoi'), tx = it.querySelector('.anotx');
      tx.outerHTML = `<textarea class="anoedt" rows="3" maxlength="4000">${esc(tx.textContent)}</textarea>`;
      it.querySelector('.anoa').innerHTML = `<button class="lk" data-anosv="${ed.dataset.anoed}">Salvar</button>`;
      it.querySelector('.anoedt').focus();
    } else if (sv) {
      const it = sv.closest('.anoi'), txt = it.querySelector('.anoedt').value.trim(); if (!txt) return toast('Escreva a anotação ou apague.');
      const { data, error } = await sb.from('habilidade_anotacoes').update({ texto: txt, atualizado_em: new Date().toISOString() }).eq('id', sv.dataset.anosv).select().single();
      if (error) return toast(error.message);
      it.outerHTML = itemAnot(data, data.autor_id);
    }
  });
}

/* ---------- visão do closer: um agente por vez, com notas, gaps e as anotações em destaque ---------- */
async function paginaCloser(ctx) {
  const ags = D.agentes.filter((a) => a.papel === 'agente' && a.ativo && (!ctx.escopo || a.equipe_id === ctx.escopo));
  if (!ags.length) return `<div class="top"><div><h1>Habilidades</h1></div></div><div class="card"><div class="empty">Nenhum agente no seu escopo.</div></div>`;
  if (!ags.some((a) => a.id === UI.ag)) UI.ag = ags[0].id;
  const AN = await carregarAnotacoes(ags.map((a) => a.id));
  const resumo = (a) => { const rs = D.hab.map((k) => ({ k, r: interp(D.av, a.id, k) })).filter((x) => !x.r.na); return { rs, gaps: rs.filter((x) => notaDe(x.r) != null && notaDe(x.r) < REGRA.cons).sort((p, q) => notaDe(p.r) - notaDe(q.r)) }; };
  const a = ags.find((x) => x.id === UI.ag), { rs, gaps } = resumo(a);
  const ultAn = (id) => AN.find((n) => n.agente_id === id);
  const chips = `<div class="hcag mb">${ags.map((x) => { const g = resumo(x).gaps.length, u = ultAn(x.id); return `<button class="${x.id === a.id ? 'on' : ''}" data-hcag="${x.id}"><b>${esc(x.nome)}</b><span class="sm ${g ? '' : 'mut'}">${g ? `${g} gap${g > 1 ? 's' : ''}` : 'sem gaps'}${u ? ' · anotado ' + fd(new Date(u.criado_em).toLocaleDateString('sv')) : ''}</span></button>`; }).join('')}</div>`;
  const notas = `<div class="card mb"><div class="row" style="align-items:baseline"><h2 style="margin:0">Notas</h2><span class="sp"></span><a class="sm" href="#agente" data-fa="${a.id}">Abrir a ficha</a></div><div class="list hl2" style="margin-top:8px">${rs.map(({ k, r }) => { const n = notaDe(r); return `<div class="li"><div class="tx"><b class="sm">${esc(k.nome)}</b><div class="sm mut">${r.est ? ESTAGIOS[r.est] : 'Não avaliada'}</div></div><button class="hcn ${cor(n)}" data-hm="${a.id}|${k.id}" title="Ver as avaliações">${n == null ? '·' : n1(n)}</button></div>`; }).join('')}</div></div>`;
  const gapC = `<div class="card"><h2>Gaps</h2>${gaps.length ? `<div class="list">${gaps.map(({ k, r }) => `<div class="li" style="display:block"><div class="row" style="align-items:baseline"><b class="sm">${esc(k.nome)}</b><span class="sp"></span><span class="hcn ${cor(notaDe(r))}">${n1(notaDe(r))}</span></div><div class="sm mut" style="margin-top:4px">${esc(r.txt)}</div></div>`).join('')}</div>` : `<p class="sm mut">Nenhuma habilidade abaixo de ${n1(REGRA.cons)}${rs.some((x) => notaDe(x.r) != null) ? '.' : ' — ainda sem avaliações.'}</p>`}</div>`;
  return `<div class="top"><div><h1>Habilidades</h1><div class="sub">Notas, gaps e suas anotações de cada agente. As anotações só você e o head da equipe veem.</div></div></div>
  ${chips}<div class="grid hcg"><div>${cardAnotacoes(ctx, a.id, AN, a.nome)}</div><div>${notas}${gapC}</div></div>
  <div class="legend"><span><i class="h1"></i>abaixo de ${n1(REGRA.dev)}</span><span><i class="h2"></i>${n1(REGRA.dev)} a ${n1(REGRA.cons)}</span><span><i class="h3"></i>a partir de ${n1(REGRA.cons)}</span><span>Gap: habilidade com nota abaixo de ${n1(REGRA.cons)}.</span></div>`;
}
const cor = (n) => (n == null ? '' : n < REGRA.dev ? 'h1' : n < REGRA.cons ? 'h2' : 'h3');

export async function paginaHabilidades(ctx) {
  try { await carregar(); } catch (e) { return `<div class="card">Não foi possível carregar as habilidades: ${esc(e.message)}</div>`; }
  const admin = ctx.perfil.perfil === 'admin';
  const meuEq = ctx.perfil.perfil === 'lider' ? D.liderancas.find((l) => l.id === ctx.perfil.lideranca_id)?.equipe_id : ctx.perfil.perfil === 'closer' ? ctx.escopo : null;
  const ags = D.agentes.filter((a) => a.papel === 'agente' && a.ativo && (!meuEq || a.equipe_id === meuEq));
  if (!D.hab.length) return `<div class="top"><div><h1>Desenvolvimento de habilidades</h1></div></div><div class="card"><div class="empty">Nenhuma habilidade cadastrada.</div></div>`;
  if (ctx.perfil.perfil === 'closer') return paginaCloser(ctx);
  {
    const mapa = (e) => {
      const lista = ags.filter((a) => a.equipe_id === e.id); if (!lista.length) return '';
      const col = D.hab.map((k) => { const v = lista.map((a) => notaDe(interp(D.av, a.id, k))).filter((x) => x != null); return v.length ? media(v) : null; });
      const gaps = col.map((m, i) => [m, i]).filter((x) => x[0] != null && x[0] < REGRA.cons).sort((a, b) => a[0] - b[0]).slice(0, 3).map((x) => x[1]);
      return `<div class="card mb"><div class="row mb"><h2 style="margin:0">${esc(e.nome)}</h2><span class="sp"></span><span class="sm mut">${lista.length} agente${lista.length !== 1 ? 's' : ''}</span></div>
      <div class="scroll"><table class="t hm"><thead><tr><th class="sticky">Agente</th>${D.hab.map((k, i) => `<th class="${gaps.includes(i) ? 'gap' : ''}" title="${esc(k.nome)}">${esc(k.nome)}${gaps.includes(i) ? '<em>gap</em>' : ''}</th>`).join('')}</tr></thead><tbody>${lista.map((a) => `<tr><td class="sticky"><a href="#agente" data-fa="${a.id}">${esc(a.nome)}</a></td>${D.hab.map((k) => { const n = notaDe(interp(D.av, a.id, k)); const r0 = interp(D.av, a.id, k); return `<td class="c ${cor(n)}"><button data-hm="${a.id}|${k.id}" title="${esc(a.nome)} · ${esc(k.nome)}${r0.na ? ' · não avaliada: ' + esc(r0.na.justificativa || '') : ''}">${r0.na ? '<span class="mut sm">n/a</span>' : n == null ? '·' : n1(n)}</button></td>`; }).join('')}</tr>`).join('')}</tbody>
      <tfoot><tr><td class="sticky">Média</td>${col.map((m, i) => `<td class="c ${cor(m)} ${gaps.includes(i) ? 'gap' : ''}"><b>${m == null ? '—' : n1(m)}</b></td>`).join('')}</tr></tfoot></table></div></div>`;
    };
    const blocos = D.equipes.filter((e) => !meuEq || e.id === meuEq).map(mapa).join('');
    return `<div class="top"><div><h1>Desenvolvimento de habilidades</h1><div class="sub">Notas de 0 a ${MAXN} por agente. Clique numa nota para ${admin || ctx.perfil.perfil === 'lider' ? 'avaliar ou ajustar' : 'ver as avaliações'}; no nome, para abrir a ficha.</div></div></div>
    ${blocos || '<div class="card"><div class="empty">Nenhum agente no seu escopo.</div></div>'}
    <div class="legend"><span><i class="h1"></i>abaixo de ${n1(REGRA.dev)}</span><span><i class="h2"></i>${n1(REGRA.dev)} a ${n1(REGRA.cons)}</span><span><i class="h3"></i>a partir de ${n1(REGRA.cons)}</span><span>· sem avaliação</span><span>n/a não avaliada (justificada, fica fora das médias)</span><span>Gap: as até 3 habilidades com média mais baixa da equipe, abaixo de ${n1(REGRA.cons)}.</span></div>`;
  }
}

function skForm(ctx, render, skId) {
  const admin = ['admin', 'lider'].includes(ctx.perfil.perfil);   // o head avalia os agentes da própria equipe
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
  <div class="foot">${r.aj ? '<button type="button" class="btn" id="ajx">Voltar para a sugestão</button>' : ''}<button class="btn d">Aplicar ajuste</button></div></form>
  <form class="form" id="fna" style="border-top:1px solid var(--ln);padding-top:16px;margin-top:16px"><h3>Não avaliar esta habilidade</h3>
  ${r.na ? `<p class="sm">Fora das médias desde ${fdy(r.na.data)}: ${esc(r.na.justificativa || '')}</p><div class="foot"><button type="button" class="btn" id="nax">Voltar a avaliar</button></div>` : `<p class="sm mut" style="margin-top:0">Para quando a habilidade ainda não se aplica ao agente (ex.: novato que ainda não chegou nessa etapa). Ela sai das médias, dos gaps e dos relatórios até ser avaliada.</p><label class="f">Justificativa<input type="text" id="naj" required placeholder="Ex.: novato, ainda em treinamento inicial"></label><div class="foot"><button class="btn">Não avaliar</button></div>`}</form>`, true);
  const tirarNa = () => sb.from('avaliacoes_habilidade').delete().eq('agente_id', ag.id).eq('habilidade_id', sk.id).eq('origem', 'na');
  $('#fna').addEventListener('submit', async (ev) => {
    ev.preventDefault(); if (r.na) return;
    const { error } = await sb.from('avaliacoes_habilidade').insert({ agente_id: ag.id, habilidade_id: sk.id, nota: 0, justificativa: $('#naj').value.trim(), origem: 'na', data: today(), por: ctx.perfil.id });
    closeM(); if (error) return toast(error.message); render(); toast('Habilidade fora da avaliação deste agente.');
  });
  $('#nax')?.addEventListener('click', async () => { const { error } = await tirarNa(); closeM(); if (error) return toast(error.message); render(); });
  $('#fsk').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const ind = [...document.querySelectorAll('.skn')].map((x) => +x.value); if (r.na) await tirarNa();
    const { error } = await sb.from('avaliacoes_habilidade').insert({ agente_id: ag.id, habilidade_id: sk.id, nota: Math.round(media(ind) * 10) / 10, indicadores: ind, observacao: $('#sko').value.trim() || null, origem: 'rubrica', data: $('#skd').value, por: ctx.perfil.id });
    closeM(); if (error) return toast(error.message); render(); toast('Avaliação registrada.');
  });
  $('#faj').addEventListener('submit', async (ev) => {
    ev.preventDefault(); if (r.na) await tirarNa();
    const { error } = await sb.from('avaliacoes_habilidade').insert({ agente_id: ag.id, habilidade_id: sk.id, nota: +$('#ajn').value, estagio: +$('#aje').value, justificativa: $('#ajj').value.trim(), origem: 'ajuste', data: today(), por: ctx.perfil.id });
    closeM(); if (error) return toast(error.message); render(); toast('Estágio ajustado.');
  });
  $('#ajx')?.addEventListener('click', async () => { const { error } = await sb.from('avaliacoes_habilidade').delete().eq('agente_id', ag.id).eq('habilidade_id', sk.id).eq('origem', 'ajuste'); closeM(); if (error) return toast(error.message); render(); });
}

export function acoesHabilidades(e, ctx, render) {
  const t = e.target;
  if (ctx.rota !== 'habilidades' || !D || e.type !== 'click') return;
  const b = t.closest('button'); if (!b) return;
  if (b.dataset.hcag) { UI.ag = b.dataset.hcag; return render(); }
  if (b.dataset.hm) { const [ag, sk] = b.dataset.hm.split('|'); UI.ag = ag; return skForm(ctx, render, sk); }
}

/* usado pela ficha do agente: abre a avaliação/ajuste de uma habilidade */
export async function abrirAvaliacao(ctx, render, agId, skId) {
  await carregar();
  UI.ag = agId;
  skForm(ctx, render, skId);
}
