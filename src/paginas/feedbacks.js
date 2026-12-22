/* Feedbacks: cards por equipe e por agente, atribuição (STO, head ou closer), prazo e confirmação */
import { sb } from '../sb.js';
import { $, esc, fdy, ini, today, addD, ic, toast, modal, closeM, lembrar } from '../ui.js';
import { dadosEquipes } from './equipes.js';
import { limpar } from './documentos.js';

const UI = lembrar('feedbacks', { team: null, open: {}, solOpen: false }, ['team']);
let D = null;
const TIPOS = ['Desenvolvimento', 'Corretivo', 'Reconhecimento', 'Acompanhamento'];
const ORIG = { sto: 'STO aplicou', sto_sol: 'STO preparou para outra pessoa aplicar', lider: 'Head aplicou', closer: 'Closer aplicou' };
const fdt = (iso) => iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';

async function carregar() {
  const [eq, ag, ld, hb, fb, so, cf] = await Promise.all([
    sb.from('equipes').select('*').eq('ativo', true).order('ordem'),
    sb.from('agentes').select('id, nome, papel, equipe_id, escopo_equipe_id, rotulo, ativo, ordem').order('ordem'),
    sb.from('liderancas').select('*').order('nome'),
    sb.from('habilidades').select('id, nome').order('ordem'),
    sb.from('feedbacks').select('*').order('criado_em', { ascending: false }),
    sb.from('solicitacoes').select('*').order('criado_em', { ascending: false }),
    sb.from('configuracoes').select('*'),
  ]);
  for (const r of [eq, ag, ld, hb, fb, so, cf]) if (r.error) throw r.error;
  D = { equipes: eq.data, agentes: ag.data, liderancas: ld.data, habilidades: hb.data, feedbacks: fb.data, solic: so.data,
    cfg: Object.fromEntries(cf.data.map((x) => [x.chave, x.valor])) };
}
const AG = (id) => D.agentes.find((a) => a.id === id);
const EQ = (id) => D.equipes.find((e) => e.id === id);
const eqDe = (a) => a?.equipe_id || a?.escopo_equipe_id || null;
const quem = (x) => !x || x === 'sto' ? 'STO' : x.startsWith('lid:') ? (D.liderancas.find((l) => 'lid:' + l.id === x)?.nome || 'Head') : x.startsWith('clo:') ? (AG(x.slice(4))?.nome || 'Closer') : x;
const status = (f) => f.status === 'cancelado' ? 'Cancelado' : f.status === 'aplicado' ? 'Aplicado' : f.prazo && new Date(f.prazo) < new Date() ? 'Vencido' : 'Pendente';
const stag = (s) => `<span class="tag ${s === 'Vencido' ? 'co' : s === 'Pendente' ? 'ln' : s === 'Aplicado' ? 'ok' : ''}">${s}</span>`;
const minha = (ctx) => ctx.perfil.perfil === 'lider' ? 'lid:' + ctx.perfil.lideranca_id : ctx.perfil.perfil === 'closer' ? 'clo:' + ctx.perfil.agente_id : null;
const podeConfirmar = (ctx, f) => ctx.perfil.perfil === 'admin' || (minha(ctx) && f.atribuido_a === minha(ctx));
const meuTime = (ctx) => ctx.perfil.perfil === 'lider' ? D.liderancas.find((l) => l.id === ctx.perfil.lideranca_id)?.equipe_id : ctx.perfil.perfil === 'closer' ? ctx.escopo : null;

const diaSP = (iso) => fdy(new Date(iso).toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' }));
const ehReg = (f) => f.conteudo?.modelo === 'registro';
const topicosHtml = (c, cls = '') => (c.topicos || []).length ? `<ul${cls ? ` class="${cls}"` : ''}>${c.topicos.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
/* registro de head/closer: texto livre formatado (novo) ou tópicos (registros antigos) */
const corpoReg = (c, cheio) => c.texto ? `<div class="fbtx${cheio ? '' : ' clamp'}">${limpar(c.texto)}</div>` : topicosHtml(c);
const BARRA = [['bold', '<b>N</b>', 'Negrito'], ['italic', '<i>I</i>', 'Itálico'], ['underline', '<u>S</u>', 'Sublinhado'], ['formatBlock:P', '¶', 'Parágrafo'], ['insertUnorderedList', '• Tópicos', 'Tópicos'], ['insertOrderedList', '1. Lista', 'Lista numerada']];
const editorHtml = (html) => `<div class="dbar fbbar" role="toolbar" aria-label="Formatação">${BARRA.map(([c, t, n]) => `<button type="button" data-fbcmd="${c}" title="${n}">${t}</button>`).join('')}</div><div class="ded fbed" id="fbed" contenteditable="true">${html || '<p><br></p>'}</div>`;
function ligarEditor() {
  document.querySelectorAll('[data-fbcmd]').forEach((b) => b.addEventListener('mousedown', (ev) => {
    ev.preventDefault(); const [c, v] = b.dataset.fbcmd.split(':'); $('#fbed').focus(); document.execCommand(c, false, v ? `<${v}>` : null);
  }));
}
const textoDoEditor = () => { const ed = $('#fbed'); return { html: limpar(ed.innerHTML), plano: ed.innerText.replace(/\s+/g, ' ').trim() }; };
const htmlInicial = (c) => c.texto || ((c.topicos || []).length ? `<ul>${c.topicos.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '');
const podeEditar = (ctx, f) => ctx.perfil.perfil === 'admin' || f.criado_por === ctx.perfil.id;

function formEditar(ctx, render, rows) {
  const f = rows[0], c = f.conteudo || {};
  modal(`<h2>Editar feedback</h2><form class="form" id="ffe">${rows.length > 1 ? `<div class="note">Muda para os ${rows.length} agentes deste ${c.grupo?.tipo === 'time' ? 'alinhamento' : 'grupo'}.</div>` : ''}
  <label class="f">Título<input type="text" id="fetit" required maxlength="120" value="${esc(f.titulo)}"></label>
  <div class="f"><span style="display:block;margin-bottom:6px">Texto</span>${editorHtml(htmlInicial(c))}</div>
  <div class="err" id="feerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`, true);
  ligarEditor();
  $('#ffe').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const t = textoDoEditor(), titulo = $('#fetit').value.trim();
    if (!t.plano) return ($('#feerr').textContent = 'Escreva o texto do feedback.');
    const conteudo = { ...c, tipo: titulo, texto: t.html, topicos: [], ideia: t.plano.slice(0, 400) };
    const { error } = await sb.from('feedbacks').update({ titulo, conteudo }).in('id', rows.map((x) => x.id));
    if (error) return ($('#feerr').textContent = error.message);
    closeM(); await render(); toast('Feedback atualizado.');
  });
}

function cardResumo(f) {
  const s = status(f), c = f.conteudo || {}, a = AG(f.agente_id);
  if (ehReg(f)) return `<button class="fbc mdl reg ${s === 'Vencido' ? 'venc' : s === 'Pendente' ? 'pend' : ''}" data-fbopen="${f.id}"><div class="fbh"><span class="av">${esc(ini(a?.nome || '?'))}</span><div><b>${esc(a?.nome || '')}</b><small>Registro · ${fdy(f.criado_em.slice(0, 10))} · por ${esc(c.reg || '')}</small></div>${stag(s)}</div>
  <div class="fs"><div class="lbl">${esc(f.titulo)}</div>${corpoReg(c)}</div>
  <div class="fbf"><span>${f.status === 'aplicado' ? 'Aplicado por ' + esc(quem(f.atribuido_a)) : 'Aplicar: ' + esc(quem(f.atribuido_a))}</span><span>${f.aplicado_em ? fdt(f.aplicado_em) : f.prazo ? 'aplicar até ' + diaSP(f.prazo) : ''}</span></div></button>`;
  return `<button class="fbc mdl ${s === 'Vencido' ? 'venc' : s === 'Pendente' ? 'pend' : ''}" data-fbopen="${f.id}"><div class="fbh"><span class="av">${esc(ini(a?.nome || '?'))}</span><div><b>${esc(a?.nome || '')}</b><small>${esc(c.tipo || f.titulo)} · ${fdy(f.criado_em.slice(0, 10))} · por ${esc(c.reg || 'STO')}</small></div>${stag(s)}</div>
  <div class="fs"><div class="lbl">Ideia central</div><p class="c4">${esc(c.ideia || '')}</p></div>
  ${c.pos ? `<div class="fs"><div class="lbl">Pontos positivos</div><p class="c3">${esc(c.pos)}</p></div>` : ''}
  ${(c.mel || []).length ? `<div class="fs"><div class="lbl">Pontos de melhoria</div>${c.mel.map((m) => `<p class="c2"><b>${esc(m.t)}:</b> ${esc(m.x)}</p>`).join('')}</div>` : ''}
  ${(c.rec || []).length ? `<div class="fs"><div class="lbl">Recomendações</div><ul>${c.rec.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div>` : ''}
  <div class="fbf"><span>${f.status === 'aplicado' ? 'Aplicado por ' + esc(quem(f.atribuido_a)) : 'Aplicar: ' + esc(quem(f.atribuido_a))}</span><span>${f.aplicado_em ? fdt(f.aplicado_em) : f.prazo ? 'prazo ' + fdt(f.prazo) : ''}</span></div></button>`;
}

/* um card por feedback em grupo / alinhamento do time (cada agente tem a sua linha no banco) */
const rotGrupo = (g) => (g?.tipo === 'time' ? 'Alinhamento do time' : `Em grupo · ${g?.n || ''} agentes`);
function cardGrupo(l) {
  const f = l[0], c = f.conteudo || {}, ab = l.filter((x) => x.status !== 'aplicado'), venc = ab.some((x) => status(x) === 'Vencido');
  const s = ab.length ? (venc ? 'Vencido' : 'Pendente') : 'Aplicado';
  const nomes = l.map((x) => AG(x.agente_id)?.nome).filter(Boolean);
  return `<button class="fbc mdl reg ${s === 'Vencido' ? 'venc' : s === 'Pendente' ? 'pend' : ''}" data-fbgrupo="${c.grupo.id}"><div class="fbh"><span class="av">${l.length}</span><div><b>${esc(rotGrupo(c.grupo))}</b><small>${fdy(f.criado_em.slice(0, 10))} · por ${esc(c.reg || '')}</small></div>${stag(s)}</div>
  <div class="fs"><div class="lbl">${esc(f.titulo)}</div>${corpoReg(c)}</div>
  <div class="fs"><p class="c2 sm mut">${esc(nomes.join(', '))}</p></div>
  <div class="fbf"><span>${ab.length ? 'Aplicar: ' + esc(quem(f.atribuido_a)) : 'Aplicado por ' + esc(quem(f.atribuido_a))}</span><span>${ab.length ? (l.length - ab.length ? `${l.length - ab.length} de ${l.length} aplicados · ` : '') + (f.prazo ? 'aplicar até ' + diaSP(f.prazo) : '') : f.aplicado_em ? fdt(f.aplicado_em) : ''}</span></div></button>`;
}
function detalheGrupo(ctx, gid) {
  const l = D.feedbacks.filter((x) => x.conteudo?.grupo?.id === gid && x.status !== 'cancelado'); if (!l.length) return;
  const f = l[0], c = f.conteudo, ab = l.filter((x) => x.status === 'pendente');
  const pode = ab.length && podeConfirmar(ctx, f), admin = ctx.perfil.perfil === 'admin';
  modal(`<div class="card fb"><div class="row" style="margin-bottom:12px"><span class="av" style="width:44px;height:44px">${l.length}</span><div><h2 style="margin:0">${esc(rotGrupo(c.grupo))}</h2><div class="sm mut">${esc(EQ(eqDe(AG(f.agente_id)))?.nome || '')}</div></div></div>
  <dl class="meta"><dt>Registrado por</dt><dd>${esc(c.reg || '')} em ${fdt(f.criado_em)}</dd><dt>${ab.length ? 'Atribuído a' : 'Aplicado por'}</dt><dd>${esc(quem(f.atribuido_a))}</dd>${ab.length && f.prazo ? `<dt>Aplicar até</dt><dd>${diaSP(f.prazo)}</dd>` : ''}</dl>
  <div style="margin-top:16px"><div class="sec"><div class="lbl">${esc(f.titulo)}</div>${corpoReg(c, true) || '<p class="sm mut">Sem texto.</p>'}</div>
  <div class="sec"><div class="lbl">Agentes</div><div class="list">${l.map((x) => `<div class="li"><span class="av">${esc(ini(AG(x.agente_id)?.nome || '?'))}</span><div class="tx"><b class="sm">${esc(AG(x.agente_id)?.nome || '')}</b>${x.observacao_aplicacao ? `<div class="sm mut">${esc(x.observacao_aplicacao)}</div>` : ''}</div>${stag(status(x))}${x.status === 'pendente' && podeConfirmar(ctx, x) ? `<button class="btn s" data-fba="${x.id}">Confirmar só este</button>` : ''}</div>`).join('')}</div></div></div>
  ${pode || (admin && ab.length) || podeEditar(ctx, f) ? `<div class="foot">${podeEditar(ctx, f) ? `<button class="btn" data-fbedg="${gid}">Editar</button>` : ''}${admin && ab.length ? `<button class="btn" data-fbgc="${gid}">Cancelar</button>` : ''}${pode ? `<button class="btn p" data-fbga="${gid}">Confirmar aplicação para todos (${ab.length})</button>` : ''}</div>` : ''}</div>`, true);
}

export async function paginaFeedbacks(ctx) {
  try { await carregar(); } catch (e) { return `<div class="card">Não foi possível carregar os feedbacks: ${esc(e.message)}</div>`; }
  const novo = ['admin', 'lider', 'closer'].includes(ctx.perfil.perfil);
  const fixo = meuTime(ctx);
  if (fixo) UI.team = fixo;
  const ativos = D.feedbacks.filter((f) => f.status !== 'cancelado');
  let EQD = null; try { EQD = await dadosEquipes(ctx); } catch { EQD = null; }
  const agentesH = (eid) => { const q = EQD?.quadros(eid) || ''; return q ? `<div><div class="sm mut" style="margin-bottom:8px">Agentes · clique para abrir a ficha</div><div class="fqg mini">${q}</div></div>` : ''; };
  if (!UI.team) {
    const cards = D.equipes.map((e) => {
      const fs = ativos.filter((f) => eqDe(AG(f.agente_id)) === e.id);
      const pend = fs.filter((f) => status(f) === 'Pendente').length, venc = fs.filter((f) => status(f) === 'Vencido').length, apl = fs.filter((f) => f.status === 'aplicado').length;
      const l = D.liderancas.find((x) => x.equipe_id === e.id); const ult = fs.filter((f) => f.aplicado_em).map((f) => f.aplicado_em).sort().pop();
      const sol = D.solic.filter((x) => x.status === 'aberta' && eqDe(AG(x.agente_id)) === e.id).length;
      return `<div class="tp ${venc || pend ? 'al' : ''}"><button class="tpb" data-fbteam="${e.id}"><div class="tph"><b>${esc(e.nome)}</b><span>${l && !EQD?.faixa(e.id) ? esc(l.nome) : ''}</span></div>
      <div class="tpn"><div class="${venc ? 'r' : ''}"><b>${venc}</b><span>vencidos</span></div><div class="${pend ? 'y' : ''}"><b>${pend}</b><span>pendentes</span></div><div><b>${apl}</b><span>aplicados</span></div></div>
      <div class="tpf">${ult ? 'Último aplicado em ' + fdt(ult) : 'Nenhum feedback aplicado ainda'}${sol ? ` · ${sol} solicitaç${sol > 1 ? 'ões' : 'ão'}` : ''}<span>Abrir painel</span></div></button>${EQD?.faixa(e.id) || ''}${agentesH(e.id)}</div>`;
    }).join('');
    return `<div class="top"><div><h1>Feedbacks</h1><div class="sub">Abra o painel da equipe para ver os cards, ou clique num agente para abrir a ficha. <span class="fqd" style="position:static;display:inline-block;vertical-align:middle;margin:0 4px 0 6px"></span>precisa de atenção.</div></div><div class="ctrls">${ctx.perfil.perfil === 'admin' ? '<button class="btn" id="novofbs" title="Feedback individual ou em grupo, sem o formato de card">Registrar feedback</button>' : ''}${novo ? `<button class="btn p" id="novofb">${ctx.perfil.perfil === 'admin' ? 'Novo card' : 'Registrar feedback'}</button>` : ''}</div></div><div class="grid g2" style="align-items:start">${cards}</div>`;
  }
  const e = EQ(UI.team);
  const fsT = ativos.filter((f) => eqDe(AG(f.agente_id)) === UI.team);
  const fs = fsT.filter((f) => !f.conteudo?.grupo);
  const pri = (f) => (status(f) === 'Vencido' ? 0 : 1);
  const grupos = {}; for (const f of fs) (grupos[f.agente_id] ??= []).push(f);
  const emGrupo = {}; for (const f of fsT.filter((x) => x.conteudo?.grupo)) (emGrupo[f.conteudo.grupo.id] ??= []).push(f);
  const gruposH = Object.values(emGrupo).sort((a, b) => b[0].criado_em.localeCompare(a[0].criado_em)).map(cardGrupo).join('');
  const blocos = Object.entries(grupos).map(([id, l]) => {
    const v = l.filter((f) => status(f) === 'Vencido').length, p = l.filter((f) => status(f) === 'Pendente').length, ap = l.filter((f) => f.status === 'aplicado').length;
    const ult = l.map((f) => f.criado_em).sort().pop();
    const lst = [...l.filter((f) => f.status !== 'aplicado').sort((a, b) => pri(a) - pri(b) || (a.prazo || '9').localeCompare(b.prazo || '9')), ...l.filter((f) => f.status === 'aplicado').sort((a, b) => (b.aplicado_em || '').localeCompare(a.aplicado_em || ''))];
    return { id, v, p, ap, ult, html: `<details class="agb ${v ? 'venc' : p ? 'pend' : ''}" data-agb="${id}" ${UI.open[id] ? 'open' : ''}><summary><span class="av">${esc(ini(AG(id)?.nome || '?'))}</span><b>${esc(AG(id)?.nome || '')}</b><span class="agc">${v ? `<span class="tag co">${v} vencido${v > 1 ? 's' : ''}</span>` : ''}${p ? `<span class="tag ln">${p} pendente${p > 1 ? 's' : ''}</span>` : ''}${ap ? `<span class="tag ok">${ap} aplicado${ap > 1 ? 's' : ''}</span>` : ''}</span><span class="sp"></span><span class="sm mut">último card em ${fdy(ult.slice(0, 10))}</span></summary><div class="fbg">${lst.map(cardResumo).join('')}</div></details>` };
  }).sort((x, y) => y.v - x.v || y.p - x.p || y.ult.localeCompare(x.ult));
  const sol = D.solic.filter((x) => x.status === 'aberta' && eqDe(AG(x.agente_id)) === UI.team);
  const admin = ctx.perfil.perfil === 'admin';
  const solH = sol.map((x) => {
    const card = x.tipo === 'card';
    const venc = x.prazo && x.prazo < today();
    return `<div class="li"><span class="av">${esc(ini(AG(x.agente_id)?.nome || '?'))}</span><div class="tx"><div class="row"><b>${esc(AG(x.agente_id)?.nome || '')}</b><span class="tag ln">${card ? 'Card pedido pelo head' : 'Acompanhamento pedido'}</span></div><div class="sm">${esc(x.texto)}</div><div class="sm mut">${card ? 'para o STO' : 'para ' + esc(quem(x.para))}${x.prazo ? ` · prazo ${fdy(x.prazo)}${venc ? ' <span class="tag co">vencido</span>' : ''}` : ''}</div></div>
    <div class="ac">${card ? (admin ? `<button class="btn s p" data-prep="${x.id}">Preparar card</button><button class="btn s" data-scancel="${x.id}">Recusar</button>` : '<span class="tag ln">Aguardando o STO</span>') : `${minha(ctx) === x.para || admin ? `<button class="btn s p" data-acomp="${x.id}">Registrar acompanhamento</button>` : ''}${admin ? `<button class="btn s" data-scancel="${x.id}">Cancelar</button>` : ''}`}</div></div>`;
  }).join('');
  const pend = fsT.filter((f) => f.status !== 'aplicado').length, apl = fsT.filter((f) => f.status === 'aplicado').length;
  return `${fixo ? '' : `<div style="margin-bottom:14px"><button class="btn s" data-fbteam="">${ic('chev', 16)} Todas as equipes</button></div>`}
  <div class="top"><div><h1>Feedbacks · ${esc(e?.nome || '')}</h1><div class="sub">${pend} em aberto · ${apl} aplicados</div></div><div class="ctrls">${novo ? `<button class="btn p" id="novofb">${ctx.perfil.perfil === 'admin' ? 'Novo card' : 'Registrar feedback'}</button>` : ''}</div></div>
  ${fixo && agentesH(UI.team) ? `<div class="card mb">${agentesH(UI.team)}</div>` : ''}
  ${gruposH ? `<details class="agb" data-agb="_grupos" ${UI.open._grupos !== false ? 'open' : ''}><summary><b>Alinhamentos do time e feedbacks em grupo</b><span class="sp"></span><span class="sm mut">${Object.keys(emGrupo).length}</span></summary><div class="fbg">${gruposH}</div></details>` : ''}
  ${blocos.length ? blocos.map((b) => b.html).join('') : gruposH ? '' : '<div class="card mb"><div class="empty">Nenhum card criado para esta equipe.</div></div>'}
  <details class="card sold" ${UI.solOpen ? 'open' : ''}><summary><b>Solicitações</b> <span class="sm mut">${sol.length ? sol.length + ' em aberto' : 'nenhuma em aberto'}</span><span class="sp"></span>${['lider', 'closer'].includes(ctx.perfil.perfil) ? '<button class="btn s" id="pedircard">Pedir card</button>' : ''}${admin || ctx.perfil.perfil === 'diretoria' ? '<button class="btn s" id="pediracomp">Pedir acompanhamento</button>' : ''}</summary>${sol.length ? `<div class="list">${solH}</div>` : '<div class="empty">Nenhuma solicitação em aberto.</div>'}</details>`;
}

async function cardCompleto(ctx, f) {
  const s = status(f), c = f.conteudo || {}, a = AG(f.agente_id);
  if (ehReg(f)) return `<div class="card fb"><div class="row" style="margin-bottom:12px"><span class="av" style="width:44px;height:44px">${esc(ini(a?.nome || '?'))}</span><div><h2 style="margin:0">${esc(a?.nome || '')}</h2><div class="sm mut">${esc(EQ(eqDe(a))?.nome || '')}</div></div><span class="sp"></span>${stag(s)}</div>
  <dl class="meta"><dt>Formato</dt><dd>Registro de feedback</dd><dt>Registrado por</dt><dd>${esc(c.reg || '')} em ${fdt(f.criado_em)}</dd><dt>${f.status === 'aplicado' ? 'Aplicado por' : 'Atribuído a'}</dt><dd>${esc(quem(f.atribuido_a))}${f.aplicado_em ? ` em ${fdt(f.aplicado_em)}` : ''}</dd>${f.prazo && f.status !== 'aplicado' ? `<dt>Aplicar até</dt><dd>${diaSP(f.prazo)}</dd>` : ''}</dl>
  <div style="margin-top:16px"><div class="sec"><div class="lbl">${esc(f.titulo)}</div>${corpoReg(c, true) || '<p class="sm mut">Sem texto.</p>'}</div>
  ${f.observacao_aplicacao ? `<div class="sec"><div class="lbl">Observação da aplicação</div><p>${esc(f.observacao_aplicacao)}</p></div>` : ''}</div>
  ${(f.status === 'pendente' && podeConfirmar(ctx, f)) || podeEditar(ctx, f) ? `<div class="foot">${podeEditar(ctx, f) ? `<button class="btn" data-fbed="${f.id}">Editar</button>` : ''}${f.status === 'pendente' && ctx.perfil.perfil === 'admin' ? `<button class="btn" data-fbc="${f.id}">Cancelar</button>` : ''}${f.status === 'pendente' && podeConfirmar(ctx, f) ? `<button class="btn p" data-fba="${f.id}">Confirmar aplicação</button>` : ''}</div>` : ''}</div>`;
  let audio = '<p class="sm mut">Nenhum áudio anexado.</p>';
  if (f.audio_path && ctx.perfil.perfil !== 'closer') {
    const { data } = await sb.storage.from('audios').createSignedUrl(f.audio_path, 3600);
    audio = data?.signedUrl ? `<audio controls src="${data.signedUrl}" style="width:100%"></audio><div class="sm mut">${esc(f.audio_path.split('/').pop().replace(/^[^-]+-/, ''))}${/\.mp2$/i.test(f.audio_path) ? ' · MP2 pode não tocar em todos os navegadores.' : ''}</div>` : '<p class="sm mut">Áudio indisponível.</p>';
  }
  const hab = (c.skills || []).map((id) => D.habilidades.find((h) => h.id === +id)?.nome).filter(Boolean);
  const admin = ctx.perfil.perfil === 'admin';
  return `<div class="card fb"><div class="row" style="margin-bottom:12px"><span class="av" style="width:44px;height:44px">${esc(ini(a?.nome || '?'))}</span><div><h2 style="margin:0">${esc(a?.nome || '')}</h2><div class="sm mut">${esc(EQ(eqDe(a))?.nome || '')}</div></div><span class="sp"></span>${stag(s)}</div>
  <dl class="meta"><dt>Tipo</dt><dd>${esc(c.tipo || f.titulo)}</dd><dt>Origem</dt><dd>${esc(ORIG[c.origem] || '')}</dd><dt>Registrado por</dt><dd>${esc(c.reg || 'STO')} em ${fdt(f.criado_em)}</dd><dt>${f.status === 'aplicado' ? 'Aplicado por' : 'Atribuído a'}</dt><dd>${esc(quem(f.atribuido_a))}${f.aplicado_em ? ` em ${fdt(f.aplicado_em)}` : ''}</dd>${f.prazo ? `<dt>Prazo</dt><dd>${fdt(f.prazo)}${f.aplicado_em ? (f.aplicado_em <= f.prazo ? ' · dentro do prazo' : ' · fora do prazo') : ''}</dd>` : ''}<dt>Habilidades</dt><dd><div class="chips">${hab.map((h) => `<span class="chip nb">${esc(h)}</span>`).join('') || '—'}</div></dd></dl>
  <div style="margin-top:16px"><div class="sec"><div class="lbl">Ideia central</div><p>${esc(c.ideia || '')}</p></div>
  ${c.pos ? `<div class="sec"><div class="lbl">Pontos positivos</div><p>${esc(c.pos)}</p></div>` : ''}
  ${(c.mel || []).length ? `<div class="sec"><div class="lbl">Pontos de melhoria</div>${c.mel.map((m) => `<p><b>${esc(m.t)}:</b> ${esc(m.x)}</p>${m.q ? `<div class="quote">“${esc(m.q)}”</div>` : ''}`).join('')}</div>` : ''}
  ${(c.rec || []).length ? `<div class="sec"><div class="lbl">Recomendações</div><ul style="margin:0;padding-left:20px">${c.rec.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div>` : ''}
  ${ctx.perfil.perfil !== 'closer' ? `<div class="sec"><div class="lbl">Áudio da ligação</div>${audio}</div>` : ''}
  ${c.coment ? `<div class="sec"><div class="lbl">Comentários</div><p>${esc(c.coment)}</p></div>` : ''}
  ${f.observacao_aplicacao ? `<div class="sec"><div class="lbl">Observação da aplicação</div><p>${esc(f.observacao_aplicacao)}</p></div>` : ''}</div>
  ${f.status === 'pendente' && podeConfirmar(ctx, f) ? `<div class="foot">${admin ? `<button class="btn" data-fbc="${f.id}">Cancelar card</button>` : ''}<button class="btn p" data-fba="${f.id}">Confirmar aplicação</button></div>` : ''}</div>`;
}

function formNovo(ctx, render, pre = {}) {
  const lid = ctx.perfil.perfil === 'lider', clo = ctx.perfil.perfil === 'closer';
  const meuEq = meuTime(ctx);
  const origs = lid ? { lider: ORIG.lider } : clo ? { closer: ORIG.closer } : { sto: ORIG.sto, sto_sol: ORIG.sto_sol, lider: ORIG.lider };
  const ags = D.agentes.filter((a) => (a.papel === 'agente' || (a.papel === 'closer' && a.escopo_equipe_id && a.id !== ctx.perfil.agente_id)) && a.ativo && (!meuEq || eqDe(a) === meuEq) && (!UI.team || eqDe(a) === UI.team || pre.ag === a.id));
  const atr = [['sto', 'STO'], ...D.liderancas.filter((l) => l.ativo).map((l) => ['lid:' + l.id, l.nome + ' (head)']), ...D.agentes.filter((a) => a.papel === 'closer' && a.ativo).map((a) => ['clo:' + a.id, a.nome + ' (closer)'])];
  const prazoH = +(D.cfg.prazo_feedback_h ?? 48);
  modal(`<h2>Novo feedback</h2><form class="form" id="ffb">
  <div class="fr"><label class="f">Agente<select id="fag" required><option value="">Escolher</option>${ags.map((a) => `<option value="${a.id}" ${pre.ag === a.id ? 'selected' : ''}>${esc(a.nome)}${a.papel === 'closer' ? ' (closer)' : ''} · ${esc(EQ(eqDe(a))?.nome || '')}</option>`).join('')}</select></label>
  <label class="f">Tipo<select id="ftipo">${TIPOS.map((t) => `<option>${t}</option>`).join('')}</select></label></div>
  <div class="fr"><label class="f">Origem<select id="forig">${Object.entries(origs).map(([k, v]) => `<option value="${k}" ${pre.orig === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
  <label class="f">Atribuir a<select id="fatr">${atr.filter(([k]) => (!lid || k === 'lid:' + ctx.perfil.lideranca_id) && (!clo || k === 'clo:' + ctx.perfil.agente_id)).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label></div>
  <div class="note" id="fsts"></div>
  <label class="f">Ideia central<textarea id="fideia" required placeholder="${esc(pre.txt || '')}"></textarea></label>
  <label class="f">Pontos positivos<textarea id="fpos"></textarea></label>
  <div id="fmel" class="form"></div><button type="button" class="btn s" id="addmel" style="justify-self:start">Adicionar ponto de melhoria</button>
  <label class="f">Recomendações (uma por linha)<textarea id="frec"></textarea></label>
  <div><div class="sm mut" style="margin-bottom:6px;font-weight:500">Habilidades relacionadas</div><div class="chips">${D.habilidades.map((s) => `<label class="chip nb"><input type="checkbox" value="${s.id}" class="fsk"> ${esc(s.nome)}</label>`).join('')}</div></div>
  <div class="fr">${lid || clo ? '' : '<label class="f">Áudio (WAV, MP2, MP3)<input type="file" id="faud" accept=".wav,.mp3,.mp2,audio/*"></label>'}<label class="f">Comentários<input type="text" id="fcom"></label></div>
  <div class="err" id="ferr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar feedback</button></div></form>`, true);
  const addMel = () => { const d = document.createElement('div'); d.className = 'fr mel'; d.innerHTML = '<label class="f">Ponto de melhoria<input type="text" class="mt"></label><label class="f">Descrição<textarea class="mx2" rows="2"></textarea></label><label class="f">Trecho da ligação<textarea class="mq" rows="2"></textarea></label>'; $('#fmel').appendChild(d); };
  addMel(); $('#addmel').onclick = addMel;
  const sts = () => {
    const o = $('#forig').value, sel = $('#fatr');
    if (o === 'sto') { sel.value = 'sto'; $('#fsts').innerHTML = 'Você aplicou: o card entra como <b>aplicado</b> agora.'; }
    else if (o === 'closer') { $('#fsts').innerHTML = 'Você aplicou: entra como <b>aplicado</b>.'; }
    else if (o === 'lider') { if (!sel.value.startsWith('lid:')) sel.value = [...sel.options].find((x) => x.value.startsWith('lid:'))?.value || sel.value; $('#fsts').innerHTML = 'O head aplicou: entra como <b>aplicado</b>.'; }
    else { if (sel.value === 'sto') sel.value = [...sel.options].find((x) => x.value !== 'sto')?.value || 'sto'; $('#fsts').innerHTML = `Entra como <b>pendente</b> para ${esc(sel.selectedOptions[0]?.textContent || '')}, com prazo de ${prazoH}h.`; }
    sel.disabled = o === 'sto' || lid || clo;
  };
  $('#forig').onchange = sts; $('#fatr').onchange = sts; sts();
  if (pre.atrib) { $('#fatr').value = pre.atrib; sts(); }
  $('#ffb').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = ev.target.querySelector('button.p'); btn.disabled = true;
    const o = $('#forig').value, aplicado = o === 'sto' || o === 'lider' || o === 'closer', agora = new Date();
    const conteudo = {
      tipo: $('#ftipo').value, origem: o, reg: ctx.perfil.nome, ideia: $('#fideia').value.trim(), pos: $('#fpos').value.trim(),
      mel: [...document.querySelectorAll('.mel')].map((d) => ({ t: d.querySelector('.mt').value.trim(), x: d.querySelector('.mx2').value.trim(), q: d.querySelector('.mq').value.trim() })).filter((m) => m.t || m.x),
      rec: $('#frec').value.split('\n').map((x) => x.trim()).filter(Boolean), skills: [...document.querySelectorAll('.fsk:checked')].map((x) => +x.value), coment: $('#fcom').value.trim(),
    };
    const reg = {
      agente_id: $('#fag').value, titulo: conteudo.tipo, conteudo, atribuido_a: $('#fatr').value,
      responsavel_tipo: $('#fatr').value === 'sto' ? 'sto' : $('#fatr').value.startsWith('lid:') ? 'lider' : 'closer',
      status: aplicado ? 'aplicado' : 'pendente', prazo: aplicado ? null : new Date(agora.getTime() + prazoH * 3600e3).toISOString(),
      aplicado_em: aplicado ? agora.toISOString() : null, aplicado_por: aplicado ? ctx.perfil.id : null, criado_por: ctx.perfil.id,
    };
    const { data, error } = await sb.from('feedbacks').insert(reg).select('id').single();
    if (error) { btn.disabled = false; return ($('#ferr').textContent = error.message); }
    const fa = $('#faud')?.files?.[0];
    if (fa) {
      const path = `${reg.agente_id}/${data.id}-${fa.name.replace(/[^\w.\-]+/g, '_')}`;
      const up = await sb.storage.from('audios').upload(path, fa, { upsert: true });
      if (up.error) toast('Card salvo, mas o áudio não subiu: ' + up.error.message);
      else await sb.from('feedbacks').update({ audio_path: path }).eq('id', data.id);
    }
    if (pre.solic) await sb.from('solicitacoes').update({ status: 'respondida', resposta: 'Card preparado para ' + quem(reg.atribuido_a) }).eq('id', pre.solic);
    closeM(); UI.open[reg.agente_id] = true; await render(); toast(pre.solic ? 'Card preparado e enviado.' : 'Card salvo.');
  });
}

/* Head e closer: registro simples do feedback (título, tópicos, já aplicado ou data a aplicar, a quem fica atribuído) */
function formRegistro(ctx, render) {
  const meuEq = meuTime(ctx), eu = minha(ctx);
  const ags = D.agentes.filter((a) => (a.papel === 'agente' || (a.papel === 'closer' && a.escopo_equipe_id && a.id !== ctx.perfil.agente_id)) && a.ativo && (!meuEq || eqDe(a) === meuEq) && (!UI.team || eqDe(a) === UI.team));
  const atr = [...D.liderancas.filter((l) => l.ativo).map((l) => ['lid:' + l.id, l.nome + ' (head)']), ...D.agentes.filter((a) => a.papel === 'closer' && a.ativo).map((a) => ['clo:' + a.id, a.nome + ' (closer)']), ['sto', 'STO']];
  modal(`<h2>Registrar feedback</h2><form class="form" id="ffr">
  <div class="f"><span style="display:block;margin-bottom:6px">Para quem</span><div class="seg" id="frpara" style="width:max-content;max-width:100%;flex-wrap:wrap"><button type="button" class="on" data-p="um">Um agente</button><button type="button" data-p="grupo">Grupo de agentes</button><button type="button" data-p="time">Time todo · alinhamento</button></div></div>
  <div class="fr"><label class="f" id="fragw">Agente<select id="frag"><option value="">Escolher</option>${ags.map((a) => `<option value="${a.id}">${esc(a.nome)}${a.papel === 'closer' ? ' (closer)' : ''}</option>`).join('')}</select></label>
  <label class="f">Atribuído a<select id="fratr">${atr.map(([k, v]) => `<option value="${k}" ${k === eu ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label></div>
  <div class="f" id="frgw" hidden><span style="display:block;margin-bottom:6px">Agentes do grupo</span><div class="chips">${ags.map((a) => `<label class="chip nb"><input type="checkbox" class="frg" value="${a.id}"> ${esc(a.nome)}${a.papel === 'closer' ? ' (closer)' : ''}</label>`).join('')}</div></div>
  <div class="note" id="frtw" hidden>Vai para os ${ags.length} agentes da equipe. Cada um vê o alinhamento nos próprios feedbacks.</div>
  <label class="f">Título<input type="text" id="frtit" required maxlength="120" placeholder="Ex.: Contorno da objeção de preço"></label>
  <div class="f"><span style="display:block;margin-bottom:6px">Texto</span>${editorHtml('')}</div>
  <div class="f"><span>Situação</span><div class="row" style="gap:16px;flex-wrap:wrap">
    <label class="row sm" style="gap:6px"><input type="radio" name="frst" value="aplicado" checked> Já foi aplicado</label>
    <label class="row sm" style="gap:6px"><input type="radio" name="frst" value="pendente"> Será aplicado</label></div></div>
  <label class="f" id="frdw" hidden>Data a aplicar<input type="date" id="frdt" value="${today()}"></label>
  <div class="err" id="frerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  ligarEditor();
  document.querySelectorAll('input[name="frst"]').forEach((r) => r.addEventListener('change', () => { $('#frdw').hidden = document.querySelector('input[name="frst"]:checked').value !== 'pendente'; }));
  let para = 'um';
  $('#frpara').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-p]'); if (!b) return; para = b.dataset.p;
    $('#frpara').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    $('#fragw').hidden = para !== 'um'; $('#frgw').hidden = para !== 'grupo'; $('#frtw').hidden = para !== 'time';
    if (para === 'time' && !$('#frtit').value) $('#frtit').placeholder = 'Ex.: Alinhamento da semana';
  });
  $('#ffr').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = ev.target.querySelector('button.p'), err = $('#frerr');
    const tx = textoDoEditor();
    if (!tx.plano) return (err.textContent = 'Escreva o texto do feedback.');
    const aplicado = document.querySelector('input[name="frst"]:checked').value === 'aplicado', dt = $('#frdt').value;
    if (!aplicado && !dt) return (err.textContent = 'Escolha a data a aplicar.');
    const titulo = $('#frtit').value.trim(), atrib = $('#fratr').value, agora = new Date();
    const ids = para === 'um' ? [$('#frag').value].filter(Boolean) : para === 'time' ? ags.map((a) => a.id) : [...document.querySelectorAll('.frg:checked')].map((x) => x.value);
    if (!ids.length) return (err.textContent = para === 'um' ? 'Escolha o agente.' : para === 'grupo' ? 'Marque pelo menos um agente.' : 'Nenhum agente ativo na equipe.');
    const grupo = para === 'um' ? null : { id: crypto.randomUUID(), tipo: para, n: ids.length, equipe: meuEq || UI.team || null };
    btn.disabled = true;
    const regs = ids.map((agente_id) => ({
      agente_id, titulo, atribuido_a: atrib,
      responsavel_tipo: atrib === 'sto' ? 'sto' : atrib.startsWith('lid:') ? 'lider' : 'closer',
      conteudo: { modelo: 'registro', tipo: titulo, texto: tx.html, topicos: [], ideia: tx.plano.slice(0, 400), origem: ctx.perfil.perfil === 'lider' ? 'lider' : 'closer', reg: ctx.perfil.nome, ...(grupo ? { grupo } : {}) },
      status: aplicado ? 'aplicado' : 'pendente', prazo: aplicado ? null : new Date(dt + 'T23:59:00-03:00').toISOString(),
      aplicado_em: aplicado ? agora.toISOString() : null, aplicado_por: aplicado ? ctx.perfil.id : null, criado_por: ctx.perfil.id,
    }));
    const { error } = await sb.from('feedbacks').insert(regs);
    if (error) { btn.disabled = false; return (err.textContent = error.message); }
    closeM(); if (!grupo) UI.open[ids[0]] = true; await render();
    const quem2 = grupo ? (grupo.tipo === 'time' ? 'Alinhamento do time' : `Feedback em grupo (${ids.length} agentes)`) : 'Feedback';
    toast(aplicado ? `${quem2} registrado como aplicado.` : `${quem2} registrado para aplicar até ${fdy(dt)}.`);
  });
}

function formSolic(ctx, render, tipo) {
  const lid = ctx.perfil.perfil === 'lider';
  const ags = D.agentes.filter((a) => (a.papel === 'agente' || (a.papel === 'closer' && a.escopo_equipe_id && a.id !== ctx.perfil.agente_id)) && a.ativo && (!UI.team || eqDe(a) === UI.team));
  modal(`<h2>${tipo === 'card' ? 'Pedir card de um agente' : 'Pedir acompanhamento ao head'}</h2><form class="form" id="fsol">
  <div class="fr"><label class="f">Agente<select id="sag" required><option value="">Escolher</option>${ags.map((a) => `<option value="${a.id}">${esc(a.nome)}${a.papel === 'closer' ? ' (closer)' : ''}</option>`).join('')}</select></label>
  ${tipo === 'acomp' ? `<label class="f">Head<select id="spara">${D.liderancas.filter((l) => l.ativo).map((l) => `<option value="lid:${l.id}" ${l.equipe_id === UI.team ? 'selected' : ''}>${esc(l.nome)}</option>`).join('')}</select></label>` : ''}
  <label class="f">Prazo<input type="date" id="spz" value="${addD(today(), 2)}"></label></div>
  <label class="f">${tipo === 'card' ? 'O que precisa ser avaliado (ligação, data, situação)' : 'O que acompanhar'}<textarea id="smot" required rows="3"></textarea></label>
  <div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Enviar pedido</button></div></form>`);
  $('#fsol').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { error } = await sb.from('solicitacoes').insert({ tipo, de: ctx.perfil.id, para: tipo === 'card' ? 'sto' : $('#spara').value, agente_id: $('#sag').value, texto: $('#smot').value.trim(), prazo: $('#spz').value });
    if (error) return toast(error.message);
    closeM(); UI.solOpen = true; render(); toast('Pedido enviado.');
  });
  if (lid) return;
}

export async function acoesFeedbacks(e, ctx, render) {
  if (ctx.rota !== 'feedbacks' || !D) return;
  const t = e.target;
  if (e.type === 'toggle') return;
  const b = t.closest('button,[data-fbteam],summary'); if (!b) return;
  if (b.tagName === 'SUMMARY') { const d = b.closest('details'); setTimeout(() => { if (d.dataset.agb) UI.open[d.dataset.agb] = d.open; else if (d.classList.contains('sold')) UI.solOpen = d.open; }, 0); if (!t.closest('button')) return; }
  const bt = t.closest('button') || b;
  if (bt.dataset.fbteam !== undefined && bt.matches('[data-fbteam]')) { UI.team = bt.dataset.fbteam || null; return render(); }
  if (bt.id === 'novofbs') return formRegistro(ctx, render);
  if (bt.id === 'novofb') return ctx.perfil.perfil === 'admin' ? formNovo(ctx, render) : formRegistro(ctx, render);
  if (bt.id === 'pedircard') { e.preventDefault(); return formSolic(ctx, render, 'card'); }
  if (bt.id === 'pediracomp') { e.preventDefault(); return formSolic(ctx, render, 'acomp'); }
  if (bt.dataset.fbgrupo) return detalheGrupo(ctx, bt.dataset.fbgrupo);
  if (bt.dataset.fbed) return formEditar(ctx, render, D.feedbacks.filter((x) => x.id === bt.dataset.fbed));
  if (bt.dataset.fbedg) return formEditar(ctx, render, D.feedbacks.filter((x) => x.conteudo?.grupo?.id === bt.dataset.fbedg && x.status !== 'cancelado'));
  if (bt.dataset.fbga || bt.dataset.fbgc) {
    const gid = bt.dataset.fbga || bt.dataset.fbgc, ids = D.feedbacks.filter((x) => x.conteudo?.grupo?.id === gid && x.status === 'pendente').map((x) => x.id);
    if (bt.dataset.fbgc) {
      modal('<h2>Cancelar para todos?</h2><p>Os registros ainda não aplicados ficam no histórico como cancelados.</p><div class="foot"><button class="btn" data-close>Voltar</button><button class="btn p" id="okgc">Cancelar</button></div>');
      $('#okgc').onclick = async () => { const { error } = await sb.from('feedbacks').update({ status: 'cancelado' }).in('id', ids); closeM(); if (error) return toast(error.message); render(); };
      return;
    }
    modal(`<h2>Confirmar aplicação</h2><p class="sm">Para os ${ids.length} agentes que ainda estão pendentes.</p><form class="form" id="fgap"><label class="f">Observação (opcional)<textarea id="gapo" rows="3"></textarea></label><div class="foot"><button type="button" class="btn" data-close>Voltar</button><button class="btn p">Confirmar</button></div></form>`);
    $('#fgap').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const { error } = await sb.from('feedbacks').update({ status: 'aplicado', aplicado_em: new Date().toISOString(), aplicado_por: ctx.perfil.id, observacao_aplicacao: $('#gapo').value.trim() || null }).in('id', ids);
      closeM(); if (error) return toast(error.message); render(); toast('Aplicação confirmada para todos.');
    });
    return;
  }
  if (bt.dataset.fbopen) { const f = D.feedbacks.find((x) => x.id === bt.dataset.fbopen); return modal(await cardCompleto(ctx, f), true); }
  if (bt.dataset.fba) {
    const f = D.feedbacks.find((x) => x.id === bt.dataset.fba);
    modal(`<h2>Confirmar aplicação</h2><p class="sm">Card de ${esc(AG(f.agente_id)?.nome || '')}.</p><form class="form" id="fap"><label class="f">Observação (opcional)<textarea id="apo" rows="3"></textarea></label><div class="foot"><button type="button" class="btn" data-close>Voltar</button><button class="btn p">Confirmar</button></div></form>`);
    $('#fap').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const { error } = await sb.from('feedbacks').update({ status: 'aplicado', aplicado_em: new Date().toISOString(), aplicado_por: ctx.perfil.id, observacao_aplicacao: $('#apo').value.trim() || null }).eq('id', f.id);
      closeM(); if (error) return toast(error.message); render(); toast('Aplicação confirmada.');
    });
    return;
  }
  if (bt.dataset.fbc) {
    modal('<h2>Cancelar card?</h2><p>O registro continua no histórico como cancelado.</p><div class="foot"><button class="btn" data-close>Voltar</button><button class="btn p" id="okc">Cancelar card</button></div>');
    $('#okc').onclick = async () => { const { error } = await sb.from('feedbacks').update({ status: 'cancelado' }).eq('id', bt.dataset.fbc); closeM(); if (error) return toast(error.message); render(); };
    return;
  }
  if (bt.dataset.prep) { const x = D.solic.find((y) => y.id === bt.dataset.prep); const de = x.de; const lidDe = D.liderancas.find((l) => l.equipe_id === eqDe(AG(x.agente_id))); closeM(); return formNovo(ctx, render, { ag: x.agente_id, orig: 'sto_sol', atrib: lidDe ? 'lid:' + lidDe.id : 'sto', solic: x.id, txt: x.texto, de }); }
  if (bt.dataset.scancel) { const { error } = await sb.from('solicitacoes').update({ status: 'encerrada' }).eq('id', bt.dataset.scancel); if (error) return toast(error.message); render(); toast('Pedido encerrado.'); return; }
  if (bt.dataset.acomp) {
    const x = D.solic.find((y) => y.id === bt.dataset.acomp);
    modal(`<h2>Acompanhamento · ${esc(AG(x.agente_id)?.nome || '')}</h2><p class="sm">${esc(x.texto)}</p><form class="form" id="fac"><label class="f">O que você observou<textarea id="acr" required rows="4"></textarea></label><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Registrar</button></div></form>`);
    $('#fac').addEventListener('submit', async (ev) => { ev.preventDefault(); const { error } = await sb.from('solicitacoes').update({ status: 'respondida', resposta: $('#acr').value.trim() }).eq('id', x.id); closeM(); if (error) return toast(error.message); render(); toast('Acompanhamento registrado.'); });
  }
}
