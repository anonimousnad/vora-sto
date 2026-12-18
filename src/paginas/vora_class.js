/* Vora Class: ambiente de treinamento.
   Vitrine de cursos (obrigatórios com prazo, continuar de onde parou, pontos) → curso com as aulas na lateral e o conteúdo no centro.
   A aula só conta quando o vídeo termina ou quando a pessoa chega ao fim do PDF, da apresentação ou do texto.
   Quiz: o sistema sorteia perguntas do banco da aula a cada tentativa; precisa de 70% e pode refazer.
   Pontos: +10 por aula concluída e +5 por acerto (melhor tentativa de cada quiz).
   Quem cria (STO, suporte, heads, diretoria) monta cursos, aulas e perguntas, atribui com prazo e acompanha. */
import { sb } from '../sb.js';
import { $, esc, fdy, toast, modal, closeM, lembrar, today } from '../ui.js';
import { comBloqueio } from './treinamento.js';
import { mostrarHtml } from '../visor.js';

const UI = lembrar('class', { curso: '', aula: '', aba: 'cursos', acomp: '' }, ['curso', 'aula', 'aba', 'acomp']);
const CORES = ['#FF5A3C', '#2A2A35', '#2F6B55', '#3B5BA9', '#8A4FBF', '#C8381C', '#B7791F', '#0F766E'];
const PERFIS = [['agente', 'Agentes'], ['closer', 'Closers'], ['lider', 'Heads'], ['suporte', 'Suporte'], ['financeiro', 'Financeiro'], ['admin', 'STO'], ['diretoria', 'Diretoria']];
const TIPOS = [['video', 'Vídeo'], ['pdf', 'PDF'], ['apresentacao', 'Apresentação (.html)'], ['texto', 'Texto'], ['arquivo', 'Outro arquivo']];
let CUR = [], AUL = [], PROG = {}, QTD = {}, TENT = {}, MEU = { pontos: 0, obrigatorios: [] }, EQ = [], CRIA = false, EU = null, LIB = [], MINHA_EQ = null;
let limpar = null;   // desliga ouvintes do player ao trocar de aula

const ehVid = (n) => /\.(mp4|webm|mov|m4v)$/i.test(n || ''), ehAud = (n) => /\.(mp3|m4a|wav|ogg|opus|aac)$/i.test(n || '');
const ehPdf = (n) => /\.pdf$/i.test(n || ''), ehImg = (n) => /\.(png|jpe?g|gif|webp)$/i.test(n || '');
const linkDe = (t) => (String(t || '').match(/https?:\/\/\S+/) || [])[0];
function ytId(u) { const m = String(u || '').match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/); return m && m[1]; }
function vimeoId(u) { const m = String(u || '').match(/vimeo\.com\/(?:video\/)?(\d+)/); return m && m[1]; }
function tipoDe(a) {
  if (a.html) return 'apresentacao';
  if (a.arquivo) return ehVid(a.nome_arquivo) ? 'video' : ehPdf(a.nome_arquivo) ? 'pdf' : ehAud(a.nome_arquivo) ? 'audio' : ehImg(a.nome_arquivo) ? 'imagem' : 'arquivo';
  const lk = linkDe(a.texto); if (ytId(lk) || vimeoId(lk)) return 'video';
  return 'texto';
}
const ICO = { video: '▶', pdf: '📄', apresentacao: '▦', texto: '≡', audio: '♪', imagem: '▣', arquivo: '📎' };
const NOME_T = { video: 'Vídeo', pdf: 'PDF', apresentacao: 'Apresentação', texto: 'Texto', audio: 'Áudio', imagem: 'Imagem', arquivo: 'Arquivo' };
const aulasDe = (c) => AUL.filter((a) => a.curso_id === c.id).sort((a, b) => a.secao - b.secao || a.ordem - b.ordem);
const pctAula = (a) => PROG[a.id]?.pct || 0, feita = (a) => !!PROG[a.id]?.concluido_em;
const MIN_Q = 20, POR_Q = 10, temQuiz = (a) => (QTD[a.id] || 0) >= MIN_Q;
const quizOk = (a) => !temQuiz(a) || (TENT[a.id] && TENT[a.id].melhor * 100 >= TENT[a.id].total * 70);
function resumo(c) {
  const au = aulasDe(c), ok = au.filter(feita).length, qz = au.filter(temQuiz), qok = qz.filter(quizOk).length;
  const pct = au.length ? Math.round(au.reduce((s, a) => s + pctAula(a), 0) / au.length) : 0;
  return { au, ok, pct, qz: qz.length, qok, concluido: au.length > 0 && ok === au.length && qok === qz.length, comecou: au.some((a) => pctAula(a) > 0) };
}
const obrig = (c) => MEU.obrigatorios.find((o) => o.curso_id === c.id);
const atrasado = (o) => o?.prazo && o.prazo < today();

async function carregar(ctx) {
  EU = ctx.perfil; CRIA = ['admin', 'suporte', 'lider', 'diretoria'].includes(EU.perfil);
  const [c, m, p, q, t, me, eq] = await Promise.all([
    sb.from('treino_cursos').select('*').eq('inicial', false).order('ordem').order('criado_em'),
    sb.from('treino_materiais').select('id, curso_id, secao, tipo, titulo, arquivo, nome_arquivo, texto, ordem, html').order('secao').order('ordem'),
    sb.from('class_progresso').select('material_id, pct, concluido_em').eq('perfil_id', EU.id),
    sb.rpc('class_quiz_qtd').then((r) => r, () => ({ data: [] })),
    sb.from('class_tentativas').select('material_id, acertos, total').eq('perfil_id', EU.id).not('acertos', 'is', null),
    sb.rpc('class_meus').then((r) => r, () => ({ data: null })),
    sb.from('equipes').select('id, nome').eq('ativo', true).order('ordem').then((r) => r, () => ({ data: [] })),
  ]);
  // liberação para os agentes: o head libera o curso para a própria equipe (STO e diretoria, para qualquer equipe)
  const [lb, le] = await Promise.all([sb.from('class_liberacoes').select('curso_id, equipe_id').then((r) => r, () => ({ data: [] })),
    EU.perfil === 'lider' && EU.lideranca_id ? sb.from('liderancas').select('equipe_id').eq('id', EU.lideranca_id).maybeSingle().then((r) => r, () => ({ data: null })) : Promise.resolve({ data: null })]);
  LIB = lb.data || []; MINHA_EQ = le.data?.equipe_id || null;
  if (c.error) throw c.error;
  CUR = (c.data || []).filter((x) => x.publicado || CRIA);
  const ids = new Set(CUR.map((x) => x.id)); AUL = (m.data || []).filter((a) => ids.has(a.curso_id));
  PROG = Object.fromEntries((p.data || []).map((x) => [x.material_id, x]));
  QTD = Object.fromEntries((q.data || []).map((x) => [x.material_id, x.qtd]));
  TENT = {}; for (const x of t.data || []) { const o = TENT[x.material_id] || { melhor: 0, total: x.total, n: 0 }; o.n++; if (x.acertos >= o.melhor) { o.melhor = x.acertos; o.total = x.total; } TENT[x.material_id] = o; }
  MEU = me.data || { pontos: 0, obrigatorios: [] }; EQ = eq.data || [];
}

/* ---------------- vitrine ---------------- */
function capa(c, grande) {
  return `<div class="vcap ${grande ? 'g' : ''}" style="background:${esc(c.cor || CORES[0])}"><b>${esc(c.nome)}</b></div>`;
}
function cardCurso(c) {
  const r = resumo(c), o = obrig(c);
  const lib = CRIA && c.publicado ? liberadoPara(c) : null;
  const tag = (lib && !lib.length ? '<span class="tag yl">não liberado aos agentes</span> ' : '') + (!c.publicado ? '<span class="tag ln">rascunho</span>' : r.concluido ? '<span class="tag ok">concluído</span>' : o ? `<span class="tag ${atrasado(o) ? 'co' : 'yl'}">obrigatório${o.prazo ? ` · ${atrasado(o) ? 'venceu' : 'até'} ${fdy(o.prazo)}` : ''}</span>` : !r.comecou ? '<span class="tag ln">novo</span>' : '');
  return `<button class="vcc" data-vcurso="${c.id}">${capa(c)}<div class="vcb"><div>${tag}</div><div class="vbar"><i style="width:${r.pct}%"></i></div>
    <div class="sm mut">${r.pct}% · ${r.au.length} aula${r.au.length === 1 ? '' : 's'}${r.qz ? ` · ${r.qz} quiz${r.qz > 1 ? 'zes' : ''}` : ''}</div></div></button>`;
}
function vitrine(soTopo) {
  const pend = CUR.filter((c) => obrig(c) && !resumo(c).concluido);
  const cont = CUR.filter((c) => { const r = resumo(c); return r.comecou && !r.concluido; })[0];
  const prox = cont && aulasDe(cont).find((a) => !feita(a) || !quizOk(a));
  const abas = CRIA ? `<div class="tabs mb">${[['cursos', 'Cursos'], ['acomp', 'Acompanhamento']].map(([k, n]) => `<button data-vaba="${k}" class="${UI.aba === k ? 'on' : ''}">${n}</button>`).join('')}</div>` : '';
  const topo = `<div class="top"><div><h1>Vora Class</h1><div class="sub">Olá, ${esc(String(EU.avatar || EU.nome || '').split(' ')[0])}! ${pend.length ? `Você tem ${pend.length} curso${pend.length > 1 ? 's' : ''} obrigatório${pend.length > 1 ? 's' : ''} para concluir.` : 'Escolha um curso e siga no seu ritmo.'}</div></div>
    <div class="ctrls"><span class="vpts" title="+10 por aula concluída e +5 por acerto no quiz">★ ${MEU.pontos || 0} pontos</span>${CRIA ? '<button class="btn p" id="vnovo">Novo curso</button>' : ''}</div></div>${abas}`;
  if (soTopo) return topo;
  return topo + `${cont && prox ? `<button class="card mb vcont" data-vcurso="${cont.id}" data-vaula="${prox.id}">${capa(cont)}<div class="tx"><div class="sm mut">Continuar de onde parou</div><b>${esc(cont.nome)}</b><div class="sm">${esc(prox.titulo)}</div><div class="vbar"><i style="width:${resumo(cont).pct}%"></i></div></div><span class="btn p s">Continuar</span></button>` : ''}
    ${pend.length ? `<h2 class="vh">Obrigatórios</h2><div class="vgrid mb">${pend.map(cardCurso).join('')}</div>` : ''}
    <h2 class="vh">${pend.length ? 'Todos os cursos' : 'Cursos'}</h2>
    ${CUR.length ? `<div class="vgrid">${CUR.filter((c) => !pend.includes(c)).map(cardCurso).join('') || '<div class="sm mut">Todos os cursos estão acima.</div>'}</div>` : `<div class="card"><div class="empty">${CRIA ? 'Nenhum curso ainda. Crie o primeiro em "Novo curso".' : 'Nenhum curso publicado ainda.'}</div></div>`}`;
}

/* ---------------- liberação para os agentes ---------------- */
const liberadoPara = (c) => LIB.filter((l) => l.curso_id === c.id).map((l) => l.equipe_id);
function botaoLiberar(c) {
  if (!c.publicado) return '';
  if (EU.perfil === 'lider') {
    if (!MINHA_EQ) return '';
    return liberadoPara(c).includes(MINHA_EQ) ? `<button class="btn s" id="vlib" data-v="0" title="Os agentes da sua equipe já veem este curso">✓ Liberado para a equipe</button>` : `<button class="btn p s" id="vlib" data-v="1">Liberar para a equipe</button>`;
  }
  if (['admin', 'diretoria'].includes(EU.perfil)) return `<button class="btn s" id="vlibs">Liberar para equipes${liberadoPara(c).length ? ` (${liberadoPara(c).length})` : ''}</button>`;
  return '';
}
function formLiberar(c, render) {
  const on = liberadoPara(c);
  modal(`<h2>Liberar para os agentes · ${esc(c.nome)}</h2><p class="sm mut" style="margin-top:0">Os agentes só veem o curso depois de liberado para a equipe deles. O head também pode liberar para a própria equipe.</p>
    <form class="form" id="fvlib"><div class="chips">${EQ.map((e) => `<label class="chip"><input type="checkbox" value="${e.id}" ${on.includes(e.id) ? 'checked' : ''}> ${esc(e.nome)}</label>`).join('')}</div>
    <div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#fvlib').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const quer = [...document.querySelectorAll('#fvlib input:checked')].map((x) => x.value);
    const tira = on.filter((x) => !quer.includes(x)), poe = quer.filter((x) => !on.includes(x));
    if (tira.length) { const { error } = await sb.from('class_liberacoes').delete().eq('curso_id', c.id).in('equipe_id', tira); if (error) return toast(error.message); }
    if (poe.length) { const { error } = await sb.from('class_liberacoes').insert(poe.map((equipe_id) => ({ curso_id: c.id, equipe_id }))); if (error) return toast(error.message); }
    closeM(); toast('Liberação salva.'); render();
  });
}

/* ---------------- curso ---------------- */
function telaCurso(c) {
  const r = resumo(c), au = r.au, secs = c.secoes?.length ? c.secoes : ['Aulas'];
  let a = au.find((x) => x.id === UI.aula) || au.find((x) => !feita(x) || !quizOk(x)) || au[0];
  if (a) UI.aula = a.id;
  const o = obrig(c);
  const lado = secs.map((nm, i) => {
    const l = au.filter((x) => x.secao === i);
    if (!l.length && !CRIA) return '';
    return `<div class="vmod"><div class="vmh"><span>${esc(nm)}</span>${CRIA ? `<button class="lgh" data-vnovaaula="${i}" title="Nova aula nesta seção">+</button>` : ''}</div>
      ${l.map((x) => `<button class="vau ${a && x.id === a.id ? 'on' : ''}" data-vaula="${x.id}"><i class="${feita(x) ? 'ok' : pctAula(x) ? 'meio' : ''}">${feita(x) ? '✓' : ICO[tipoDe(x)]}</i><span>${esc(x.titulo)}${temQuiz(x) ? `<small>${quizOk(x) ? 'quiz ✓' : 'quiz'}</small>` : ''}</span></button>`).join('') || '<div class="sm mut" style="padding:4px 10px">Sem aulas.</div>'}</div>`;
  }).join('');
  return `<div class="vtopo"><button class="lgh" id="vvolta">‹ Vora Class</button>
    <div class="row" style="gap:10px;align-items:flex-start;flex-wrap:wrap"><div style="flex:1;min-width:240px"><h1 style="margin:4px 0">${esc(c.nome)}</h1>
      ${c.descricao ? `<div class="sub">${esc(c.descricao)}</div>` : ''}
      <div class="row sm" style="gap:8px;margin-top:6px;flex-wrap:wrap">${!c.publicado ? '<span class="tag ln">rascunho · só quem cria vê</span>' : ''}${o ? `<span class="tag ${atrasado(o) ? 'co' : 'yl'}">obrigatório${o.prazo ? ` · ${atrasado(o) ? 'venceu' : 'até'} ${fdy(o.prazo)}` : ''}</span>` : ''}${r.concluido ? '<span class="tag ok">curso concluído</span>' : ''}<span class="mut">${r.ok} de ${au.length} aulas · ${r.qok} de ${r.qz} quizzes</span></div></div>
      ${CRIA ? `<div class="row" style="gap:6px;flex-wrap:wrap">${botaoLiberar(c)}<button class="btn s" id="vedit">Editar curso</button><button class="btn s" id="vatrib">Atribuir</button><button class="btn s" id="vacomp">Acompanhar</button></div>` : ''}</div>
    <div class="vbar" style="margin-top:10px"><i style="width:${r.pct}%"></i></div></div>
    <div class="vcur"><aside class="vlado">${lado || '<div class="sm mut">Sem aulas ainda.</div>'}</aside>
      <section class="vmain">${a ? aulaHtml(a) : `<div class="card"><div class="empty">${CRIA ? 'Adicione a primeira aula no + da lateral.' : 'Este curso ainda não tem aulas.'}</div></div>`}</section></div>`;
}

function aulaHtml(a) {
  const t = tipoDe(a), lk = linkDe(a.texto), txt = (a.texto || '').replace(lk || '', '').trim();
  const p = pctAula(a), f = feita(a);
  const regra = { video: 'Conta quando o vídeo termina.', pdf: 'Conta quando você chega à última página.', apresentacao: 'Conta quando você chega ao último slide.', texto: 'Conta quando você lê até o fim.', audio: 'Conta quando o áudio termina.', imagem: 'Conta ao abrir.', arquivo: 'Conta ao abrir o arquivo.' }[t];
  let corpo = '';
  // vídeo com marca d'água (nome no sistema, data e hora) que muda de lugar; tela cheia só pelo botão do sistema, para a marca ir junto
  const tc = '<div class="row" style="margin-top:6px"><span class="sp"></span><button class="btn s" id="vtcv">Tela cheia</button></div>';
  if (t === 'video' && a.arquivo) corpo = `<div class="vvid vwrap"><video id="vplay" controls controlsList="nodownload nofullscreen noremoteplayback" disablePictureInPicture disableRemotePlayback oncontextmenu="return false"></video><div class="vwm" aria-hidden="true"></div></div>${tc}`;
  else if (t === 'video' && ytId(lk)) corpo = `<div class="vvid vwrap"><iframe id="vyt" src="https://www.youtube-nocookie.com/embed/${ytId(lk)}?enablejsapi=1&rel=0&modestbranding=1&fs=0&disablekb=0&origin=${encodeURIComponent(location.origin)}" title="${esc(a.titulo)}" allow="autoplay"></iframe><div class="vwm" aria-hidden="true"></div></div>${tc}`;
  else if (t === 'video' && vimeoId(lk)) corpo = `<div class="vvid vwrap"><iframe id="vvm" src="https://player.vimeo.com/video/${vimeoId(lk)}?dnt=1&fullscreen=0" title="${esc(a.titulo)}" allow="autoplay"></iframe><div class="vwm" aria-hidden="true"></div></div>${tc}`;
  else if (t === 'pdf') corpo = `<div class="vpdf" id="vpdf"><div class="vpdfbar"><span id="vpdfpg">Carregando…</span><span class="sp"></span><button class="btn s" id="vpdfmenos" aria-label="Diminuir">−</button><button class="btn s" id="vpdfmais" aria-label="Aumentar">+</button></div><div class="vpdfpg" id="vpdfs"></div></div>`;
  else if (t === 'apresentacao') corpo = `<div class="vvid vapr"><iframe id="vapr" title="${esc(a.titulo)}" sandbox="allow-scripts" allow="fullscreen" allowfullscreen></iframe></div><div class="row" style="margin-top:6px"><span class="sp"></span><button class="btn s" id="vtela">Tela cheia</button></div>`;
  else if (t === 'audio') corpo = `<audio id="vplay" controls controlsList="nodownload" oncontextmenu="return false" style="width:100%"></audio>`;
  else if (t === 'imagem') corpo = `<img id="vimg" alt="${esc(a.titulo)}" style="max-width:100%;border-radius:12px" oncontextmenu="return false">`;
  else if (t === 'arquivo') corpo = `<div class="card"><p class="sm" style="margin-top:0">${esc(a.nome_arquivo || 'Arquivo')}</p><button class="btn p" id="varq">Abrir arquivo</button></div>`;
  else corpo = `<div class="card vtxt" id="vtxt"><div style="white-space:pre-wrap">${esc(a.texto || '')}</div><div id="vfim" style="height:1px"></div></div>`;
  const tq = TENT[a.id], q = QTD[a.id] || 0, lib = q >= MIN_Q;
  const cab = `<div class="row" style="gap:8px;align-items:center;margin-bottom:10px"><div style="flex:1"><div class="sm mut">${NOME_T[t]}</div><h2 style="margin:0">${esc(a.titulo)}</h2></div>
      <span class="tag ${f ? 'ok' : 'ln'}" id="vst">${f ? 'concluída · +10' : `${p}%`}</span>${CRIA ? `<button class="btn s" data-vedaula="${a.id}">Editar aula</button>` : ''}</div>`;
  const quiz = lib ? `<div class="card vquiz" id="vquiz"><div class="row" style="gap:8px"><div style="flex:1"><h2 style="margin:0">Quiz da aula</h2><div class="sm mut">${POR_Q} perguntas por tentativa · precisa de 70% · +5 pontos por acerto · cada tentativa traz primeiro as perguntas que você ainda não viu</div></div>
      ${tq ? `<span class="tag ${quizOk(a) ? 'ok' : 'yl'}">melhor: ${tq.melhor}/${tq.total}</span>` : ''}<button class="btn ${tq ? '' : 'p'}" id="vqini">${tq ? 'Refazer quiz' : 'Começar quiz'}</button></div><div id="vqcorpo"></div></div>`
    : CRIA ? `<div class="card vquiz"><div class="row" style="gap:8px"><div style="flex:1"><h2 style="margin:0">Quiz da aula</h2><div class="sm mut">${q ? `${q} de ${MIN_Q} perguntas. O quiz libera para as pessoas com ${MIN_Q} ou mais (o ideal é de ${MIN_Q} a 30).` : `Sem perguntas ainda. O quiz libera com ${MIN_Q} perguntas (o ideal é de ${MIN_Q} a 30); cada tentativa sorteia ${POR_Q}.`}</div></div><span class="tag yl">não liberado</span></div></div>` : '';
  return `${cab}
    ${corpo}
    ${txt && t !== 'texto' ? `<div class="lobs" style="margin-top:10px;white-space:pre-wrap">${esc(txt)}</div>` : ''}
    <p class="sm mut" style="margin:8px 0 0">${regra}</p>
    ${quiz}
    ${CRIA ? `<div class="row" style="margin-top:6px"><span class="sp"></span><button class="btn s" data-vperg="${a.id}">${q ? `Perguntas do quiz (${q})` : 'Criar perguntas do quiz'}</button></div>` : ''}`;
}

/* progresso: guarda o maior % e marca concluída em 100 */
let salvo = 0, envio = null;
function progresso(a, pct, render) {
  pct = Math.max(0, Math.min(100, Math.round(pct)));
  if (feita(a) || pct <= Math.max(salvo, pctAula(a))) return;
  salvo = pct;
  const st = document.getElementById('vst'); if (st) st.textContent = pct >= 100 ? 'concluída · +10' : pct + '%';
  clearTimeout(envio);
  const manda = async () => {
    const { error } = await sb.rpc('class_marcar', { p_material: a.id, p_pct: salvo });
    if (error) return;
    PROG[a.id] = { ...(PROG[a.id] || {}), pct: Math.max(salvo, pctAula(a)), concluido_em: salvo >= 100 ? new Date().toISOString() : PROG[a.id]?.concluido_em };
    if (salvo >= 100) {
      // atualiza na tela sem recarregar o conteúdo (o vídeo ou a apresentação continuam onde estão)
      toast('Aula concluída · +10 pontos'); MEU.pontos = (MEU.pontos || 0) + 10;
      const i = document.querySelector(`.vau[data-vaula="${a.id}"] i`); if (i) { i.className = 'ok'; i.textContent = '✓'; }
      const c = CUR.find((x) => x.id === a.curso_id), r = c && resumo(c), bar = document.querySelector('.vtopo .vbar i'); if (bar && r) bar.style.width = r.pct + '%';
    }
  };
  if (pct >= 100) manda(); else envio = setTimeout(manda, 1500);
}

async function urlArq(a) { const { data } = await sb.storage.from('treinamento').createSignedUrl(a.arquivo, 3600); return data?.signedUrl; }

async function ligarAula(a, render) {
  limpar?.(); limpar = null; salvo = 0;
  const t = tipoDe(a), off = [];
  const on = (el, ev, fn) => { el.addEventListener(ev, fn); off.push(() => el.removeEventListener(ev, fn)); };
  limpar = () => off.forEach((f) => f());
  const wm = document.querySelector('.vwm');
  if (wm) {
    const nome = String(EU?.avatar || EU?.nome || '').trim();
    const move = () => {
      const d = new Date(), dt = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' }) + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      wm.textContent = `${nome} · ${dt} · VORA`;
      wm.style.left = (5 + Math.random() * 55) + '%'; wm.style.top = (8 + Math.random() * 72) + '%';
    };
    move(); const iv = setInterval(move, 7000); off.push(() => clearInterval(iv));
    const bt = document.getElementById('vtcv'), box = wm.parentElement;
    if (bt) on(bt, 'click', () => (document.fullscreenElement ? document.exitFullscreen() : box.requestFullscreen?.())?.catch?.(() => {}));
  }
  if ((t === 'video' || t === 'audio') && a.arquivo) {
    const v = document.getElementById('vplay'); const u = await urlArq(a); if (!u || !v) return; v.src = u;
    on(v, 'timeupdate', () => v.duration && progresso(a, (v.currentTime / v.duration) * 99, render));
    on(v, 'ended', () => progresso(a, 100, render));
  } else if (t === 'video') {
    const yt = document.getElementById('vyt'), vm = document.getElementById('vvm');
    const fr = yt || vm; if (!fr) return;
    on(fr, 'load', () => {
      if (yt) yt.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
      if (vm) for (const ev of ['ended', 'timeupdate']) vm.contentWindow.postMessage(JSON.stringify({ method: 'addEventListener', value: ev }), '*');
    });
    on(window, 'message', (e) => {
      if (e.source !== fr.contentWindow) return;
      let d = e.data; try { d = typeof d === 'string' ? JSON.parse(d) : d; } catch { return; }
      if (yt && d?.event === 'infoDelivery' && d.info) {
        if (d.info.playerState === 0) progresso(a, 100, render);
        else if (d.info.currentTime && d.info.duration) progresso(a, (d.info.currentTime / d.info.duration) * 99, render);
      }
      if (yt && d?.event === 'onStateChange' && d.info === 0) progresso(a, 100, render);
      if (vm && d?.event === 'ended') progresso(a, 100, render);
      if (vm && d?.event === 'timeupdate' && d.data?.percent) progresso(a, d.data.percent * 99, render);
    });
  } else if (t === 'pdf') await leitorPdf(a, render, on);
  else if (t === 'apresentacao') {
    const f = document.getElementById('vapr');
    mostrarHtml(f, comBloqueio(a.html).replace(/<\/body>/i, `${PROG_SCRIPT}</body>`));
    on(window, 'message', (e) => { if (e.source === f.contentWindow && e.data?.vora === 'progresso') progresso(a, e.data.pct, render); });
    document.getElementById('vtela')?.addEventListener('click', () => f.requestFullscreen?.()?.catch?.(() => {}));
  } else if (t === 'imagem') { const u = await urlArq(a); const im = document.getElementById('vimg'); if (u && im) { im.src = u; progresso(a, 100, render); } }
  else if (t === 'arquivo') document.getElementById('varq')?.addEventListener('click', async () => { const u = await urlArq(a); if (u) { window.open(u, '_blank', 'noopener'); progresso(a, 100, render); } });
  else if (t === 'texto') {
    const fim = document.getElementById('vfim'); if (!fim) return;
    const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { progresso(a, 100, render); io.disconnect(); } }, { threshold: 1 });
    io.observe(fim); off.push(() => io.disconnect());
  }
}

/* dentro da apresentação: avisa o % (slides do deck ou rolagem da página) */
const PROG_SCRIPT = `<script>(function(){function env(p){try{parent.postMessage({vora:'progresso',pct:p},'*')}catch(e){}}
var max=0;function deck(){var s=document.querySelectorAll('.deck-slide');if(!s.length)return false;var palco=document.querySelector('.deck-slide[data-off]');for(var i=0;i<s.length;i++){var vis;if(palco)vis=!s[i].hasAttribute('data-off');else{var r=s[i].getBoundingClientRect();vis=s[i].offsetWidth&&getComputedStyle(s[i]).display!=='none'&&r.bottom>innerHeight*0.35&&r.top<innerHeight*0.65;}if(vis&&i+1>max)max=i+1;if(vis&&palco)break;}if(max)env(max>=s.length?100:Math.floor(max/s.length*99));return true}
function rola(){var h=document.documentElement,d=h.scrollHeight-innerHeight;env(d<=4?100:Math.min(100,Math.round(scrollY/d*100)))}
setInterval(function(){if(!deck())rola()},1000);addEventListener('scroll',function(){if(!document.querySelector('.deck-slide'))rola()},{passive:true});})();<\/script>`;

/* leitor de PDF: página por página, sem baixar; guarda a página mais longe que a pessoa viu */
let ZOOM = 1;
async function leitorPdf(a, render, on) {
  const box = document.getElementById('vpdfs'), pgi = document.getElementById('vpdfpg'); if (!box) return;
  const u = await urlArq(a); if (!u) { pgi.textContent = 'Não foi possível abrir o PDF.'; return; }
  const pdfjs = await import('pdfjs-dist'); const w = await import('pdfjs-dist/build/pdf.worker.min.mjs?url'); pdfjs.GlobalWorkerOptions.workerSrc = w.default;
  const doc = await pdfjs.getDocument(u).promise, n = doc.numPages;
  let maior = Math.round((pctAula(a) / 100) * n), atual = 1;
  const marca = () => { pgi.textContent = `Página ${atual} de ${n} · leu até a página ${Math.max(maior, atual)}`; };
  const desenhar = async () => {
    box.innerHTML = ''; const larg = Math.min(box.clientWidth || 800, 900) * ZOOM;
    for (let i = 1; i <= n; i++) {
      const pg = await doc.getPage(i), v0 = pg.getViewport({ scale: 1 }), esc0 = larg / v0.width, v = pg.getViewport({ scale: esc0 * (window.devicePixelRatio || 1) });
      const cv = document.createElement('canvas'); cv.width = v.width; cv.height = v.height; cv.style.width = larg + 'px'; cv.dataset.pg = i; cv.oncontextmenu = () => false;
      box.append(cv); await pg.render({ canvasContext: cv.getContext('2d'), viewport: v }).promise;
      io.observe(cv); if (!document.body.contains(box)) return;
    }
  };
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting && e.intersectionRatio > 0.5) {
      atual = +e.target.dataset.pg; if (atual > maior) { maior = atual; progresso(a, maior >= n ? 100 : (maior / n) * 99, render); } marca();
    }
  }, { root: box, threshold: [0.5] });
  on(document.getElementById('vpdfmais'), 'click', () => { ZOOM = Math.min(2, ZOOM + 0.2); desenhar(); });
  on(document.getElementById('vpdfmenos'), 'click', () => { ZOOM = Math.max(0.6, ZOOM - 0.2); desenhar(); });
  marca(); await desenhar();
}

/* ---------------- quiz ---------------- */
let QZ = null;
async function iniciarQuiz(a) {
  const box = document.getElementById('vqcorpo'); box.innerHTML = '<div class="sm mut" style="margin-top:10px">Sorteando perguntas…</div>';
  const { data, error } = await sb.rpc('class_quiz_iniciar', { p_material: a.id });
  if (error) { box.innerHTML = ''; return toast(error.message); }
  QZ = { a, ...data };
  box.innerHTML = `<form id="vqform" class="vqf">${data.perguntas.map((p, i) => `<fieldset class="vq" data-q="${p.id}"><legend><b>${i + 1}.</b> ${esc(p.enunciado)}</legend>
    ${(p.opcoes || []).map((o, j) => `<label class="vqo"><input type="radio" name="q${p.id}" value="${j}"> <span>${esc(o)}</span></label>`).join('')}</fieldset>`).join('')}
    <div class="err" id="vqerr"></div><div class="row"><span class="sp"></span><button class="btn p">Enviar respostas</button></div></form>`;
  document.getElementById('vqbtn')?.remove();
}
async function responderQuiz(render) {
  const resp = {}; let falta = 0;
  for (const p of QZ.perguntas) { const r = document.querySelector(`input[name="q${p.id}"]:checked`); if (r) resp[p.id] = +r.value; else falta++; }
  if (falta) return (document.getElementById('vqerr').textContent = `Responda todas as perguntas (falta${falta > 1 ? 'm' : ''} ${falta}).`);
  const { data, error } = await sb.rpc('class_quiz_responder', { p_tentativa: QZ.tentativa, p_respostas: resp });
  if (error) return toast(error.message);
  for (const c of data.correcao) {
    const fs = document.querySelector(`.vq[data-q="${c.id}"]`); if (!fs) continue;
    fs.querySelectorAll('.vqo').forEach((l, j) => { l.classList.toggle('certa', j === c.correta); l.classList.toggle('errada', j === c.resposta && j !== c.correta); l.querySelector('input').disabled = true; });
  }
  const a = QZ.a, ant = TENT[a.id]?.melhor || 0, ganho = Math.max(0, data.acertos - ant) * 5;
  const o = TENT[a.id] || { melhor: 0, total: data.total, n: 0 }; o.n++; if (data.acertos >= o.melhor) { o.melhor = data.acertos; o.total = data.total; } TENT[a.id] = o;
  MEU.pontos = (MEU.pontos || 0) + ganho;
  const f = document.getElementById('vqform'); f.querySelector('.row').innerHTML = `<div class="vqres ${data.aprovado ? 'ok' : 'no'}"><b>${data.acertos} de ${data.total}</b> · ${data.aprovado ? 'Aprovado!' : 'Ainda não chegou em 70%.'}${ganho ? ` +${ganho} pontos` : ''}</div><span class="sp"></span><button type="button" class="btn" id="vqnovo">Refazer com outras perguntas</button>`;
  QZ = { ...QZ, feito: true };
  document.getElementById('vqnovo').onclick = () => iniciarQuiz(a);
  if (data.aprovado) toast(`Quiz aprovado: ${data.acertos}/${data.total}`);
}

/* ---------------- editor (quem cria) ---------------- */
function formCurso(c, render) {
  let cor = c?.cor || CORES[0];
  modal(`<h2>${c ? 'Editar curso' : 'Novo curso'}</h2><form class="form" id="vfc">
    <label class="f">Nome<input id="vcn" required maxlength="80" value="${esc(c?.nome || '')}" placeholder="Contorno de objeções"></label>
    <label class="f">Descrição (opcional)<textarea id="vcd" rows="2" maxlength="300" placeholder="O que a pessoa vai aprender">${esc(c?.descricao || '')}</textarea></label>
    <div class="f"><span>Cor da capa</span><div class="row" style="gap:6px;flex-wrap:wrap" id="vccor">${CORES.map((x) => `<button type="button" class="vcor ${x === cor ? 'on' : ''}" data-cor="${x}" style="background:${x}" aria-label="Cor ${x}"></button>`).join('')}</div></div>
    <label class="f">Módulos (um por linha)<textarea id="vcs" rows="3" placeholder="Módulo 1&#10;Módulo 2">${esc((c?.secoes || ['Módulo 1']).join('\n'))}</textarea><small class="mut">Tirar um módulo não apaga as aulas, mas elas somem da tela.</small></label>
    <div class="fr"><label class="f">Situação<select id="vcp"><option value="0" ${!c?.publicado ? 'selected' : ''}>Rascunho (só quem cria vê)</option><option value="1" ${c?.publicado ? 'selected' : ''}>Publicado</option></select></label></div>
    <div class="err" id="vcerr"></div><div class="foot">${c ? '<button type="button" class="btn dng" id="vcdel">Excluir curso</button>' : ''}<button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#vccor').addEventListener('click', (e) => { const b = e.target.closest('[data-cor]'); if (!b) return; cor = b.dataset.cor; $('#vccor').querySelectorAll('.vcor').forEach((x) => x.classList.toggle('on', x === b)); });
  $('#vcdel')?.addEventListener('click', async () => {
    if (!confirm(`Excluir o curso ${c.nome}, com todas as aulas, perguntas e o progresso das pessoas?`)) return;
    const arqs = AUL.filter((x) => x.curso_id === c.id && x.arquivo).map((x) => x.arquivo);
    const { error } = await sb.from('treino_cursos').delete().eq('id', c.id); if (error) return toast(error.message);
    if (arqs.length) await sb.storage.from('treinamento').remove(arqs);
    UI.curso = ''; closeM(); toast('Curso excluído.'); render();
  });
  $('#vfc').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const secoes = $('#vcs').value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 20);
    if (!secoes.length) return ($('#vcerr').textContent = 'Informe pelo menos um módulo.');
    const dados = { nome: $('#vcn').value.trim(), descricao: $('#vcd').value.trim() || null, cor, secoes, publicado: $('#vcp').value === '1' };
    const r = c ? await sb.from('treino_cursos').update(dados).eq('id', c.id) : await sb.from('treino_cursos').insert({ ...dados, inicial: false, ordem: CUR.length }).select('id').single();
    if (r.error) return ($('#vcerr').textContent = r.error.message);
    if (!c) { UI.curso = r.data.id; UI.aula = ''; }
    closeM(); toast(c ? 'Curso salvo.' : 'Curso criado. Agora adicione as aulas no + da lateral.'); render();
  });
}

function formAula(c, secao, render, A) {
  const t0 = A ? tipoDe(A) : 'video';
  modal(`<h2>${A ? 'Editar aula' : 'Nova aula'} · ${esc(c.nome)}</h2><form class="form" id="vfa">
    <label class="f">Título<input id="van" required maxlength="120" value="${esc(A?.titulo || '')}"></label>
    <div class="fr"><label class="f">Módulo<select id="vas">${(c.secoes || []).map((s, i) => `<option value="${i}" ${(A ? A.secao : secao) === i ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
    <label class="f">Tipo<select id="vat">${TIPOS.map(([k, n]) => `<option value="${k}" ${(t0 === k || (t0 === 'audio' || t0 === 'imagem') && k === 'arquivo') ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <label class="f" id="vaarqw">Arquivo<input type="file" id="vaa"><small class="mut" id="vaah"></small></label>
    <label class="f" id="valkw">Link do vídeo (YouTube ou Vimeo)<input id="valk" value="${esc(linkDe(A?.texto) || '')}" placeholder="https://youtu.be/…"></label>
    <label class="f">${'Texto da aula ou instruções'}<textarea id="vax" rows="5" maxlength="20000">${esc((A?.texto || '').replace(linkDe(A?.texto) || '', '').trim())}</textarea></label>
    <div class="err" id="vaerr"></div><div class="foot">${A ? '<button type="button" class="btn dng" id="vadel">Excluir aula</button>' : ''}<button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  const ajusta = () => {
    const t = $('#vat').value, inp = $('#vaa');
    $('#valkw').hidden = t !== 'video'; $('#vaarqw').hidden = t === 'texto';
    inp.accept = { video: 'video/*', pdf: '.pdf,application/pdf', apresentacao: '.html,.htm,text/html', arquivo: '*/*' }[t] || '';
    $('#vaah').textContent = t === 'video' ? 'Envie o vídeo (até 50 MB) ou cole o link do YouTube/Vimeo abaixo. Vídeo grande: use o link.' : t === 'pdf' ? 'O PDF abre num leitor do sistema, sem baixar, e mostra até onde cada pessoa leu.' : t === 'apresentacao' ? 'O arquivo .html vai para dentro do sistema; conta ao chegar no último slide.' : 'Áudio, imagem, Word, Excel ou PowerPoint (até 50 MB).';
    if (A?.arquivo || A?.html) $('#vaah').textContent += ` Atual: ${A.nome_arquivo || 'apresentação'}. Escolha outro só para trocar.`;
  };
  $('#vat').addEventListener('change', ajusta); ajusta();
  $('#vadel')?.addEventListener('click', async () => {
    if (!confirm(`Excluir a aula ${A.titulo}?`)) return;
    const { error } = await sb.from('treino_materiais').delete().eq('id', A.id); if (error) return toast(error.message);
    if (A.arquivo) await sb.storage.from('treinamento').remove([A.arquivo]);
    UI.aula = ''; closeM(); toast('Aula excluída.'); render();
  });
  $('#vfa').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const t = $('#vat').value, f = $('#vaa').files[0], lk = $('#valk').value.trim(), txt = $('#vax').value.trim(), err = $('#vaerr');
    if (lk && !(ytId(lk) || vimeoId(lk))) return (err.textContent = 'Use um link do YouTube ou do Vimeo.');
    if (f && f.size > 50 * 1024 * 1024) return (err.textContent = 'O arquivo passa de 50 MB.' + (t === 'video' ? ' Use o link do YouTube ou Vimeo.' : ''));
    if (t === 'pdf' && f && !ehPdf(f.name)) return (err.textContent = 'Escolha um arquivo PDF.');
    if (t === 'apresentacao' && f && !/\.html?$/i.test(f.name)) return (err.textContent = 'Escolha o arquivo .html da apresentação.');
    const dados = { titulo: $('#van').value.trim(), secao: +$('#vas').value, tipo: 'material', texto: [txt, t === 'video' ? lk : ''].filter(Boolean).join('\n') || null };
    const temArq = f || (A && (A.arquivo || A.html) && t !== 'texto' && !(t === 'video' && lk));
    if (t === 'texto' && !txt) return (err.textContent = 'Escreva o texto da aula.');
    if (t === 'video' && !lk && !temArq) return (err.textContent = 'Envie o vídeo ou cole o link.');
    if (['pdf', 'apresentacao', 'arquivo'].includes(t) && !temArq) return (err.textContent = 'Escolha o arquivo.');
    err.textContent = 'Salvando…';
    const velho = A?.arquivo;
    if (t === 'texto' || (t === 'video' && lk && !f)) Object.assign(dados, { arquivo: null, nome_arquivo: null, html: null });
    if (f && t === 'apresentacao') { const h = await f.text(); Object.assign(dados, { html: h, arquivo: null, nome_arquivo: f.name }); }
    else if (f) {
      const arquivo = `${c.id}/${crypto.randomUUID()}-${f.name.normalize('NFD').replace(/[^\w.-]+/g, '_')}`;
      const up = await sb.storage.from('treinamento').upload(arquivo, f, { contentType: f.type || undefined });
      if (up.error) return (err.textContent = up.error.message);
      Object.assign(dados, { arquivo, nome_arquivo: f.name, html: null });
    }
    const r = A ? await sb.from('treino_materiais').update(dados).eq('id', A.id) : await sb.from('treino_materiais').insert({ ...dados, curso_id: c.id, ordem: AUL.filter((x) => x.curso_id === c.id).length }).select('id').single();
    if (r.error) return (err.textContent = r.error.message);
    if (velho && dados.arquivo !== undefined && dados.arquivo !== velho) await sb.storage.from('treinamento').remove([velho]);
    if (!A) UI.aula = r.data.id;
    closeM(); toast('Aula salva.'); render();
  });
}

async function formPerguntas(a, render) {
  const { data, error } = await sb.from('class_perguntas').select('*').eq('material_id', a.id).order('criado_em');
  if (error) return toast(error.message);
  let P = data || [];
  const lista = () => P.map((p, i) => `<div class="li" style="align-items:flex-start"><div class="tx"><b class="sm">${i + 1}. ${esc(p.enunciado)}</b><div class="sm mut">${(p.opcoes || []).map((o, j) => j === p.correta ? `<b style="color:var(--ok)">✓ ${esc(o)}</b>` : esc(o)).join(' · ')}</div></div><button class="btn s" data-pdel="${p.id}">Excluir</button></div>`).join('') || '<div class="empty">Nenhuma pergunta ainda.</div>';
  const conta = () => `<span class="tag ${P.length >= MIN_Q ? 'ok' : 'yl'}">${P.length} pergunta${P.length === 1 ? '' : 's'} · ${P.length >= MIN_Q ? 'quiz liberado' : `faltam ${MIN_Q - P.length} para liberar`}</span>`;
  modal(`<h2>Perguntas do quiz · ${esc(a.titulo)}</h2><p class="sm mut" style="margin-top:0">Padrão: de ${MIN_Q} a 30 perguntas por aula. Cada tentativa sorteia ${POR_Q}, começando pelas que a pessoa ainda não viu. <span id="vpcont">${conta()}</span></p>
    <div class="list mb" id="vplist">${lista()}</div>
    <form class="form" id="vfp"><label class="f">Pergunta<textarea id="vpe" rows="2" maxlength="500" required></textarea></label>
    ${[0, 1, 2, 3].map((j) => `<label class="row sm" style="gap:8px"><input type="radio" name="vpc" value="${j}" ${j === 0 ? 'checked' : ''} aria-label="Marcar como certa"><input id="vpo${j}" placeholder="Opção ${j + 1}${j < 2 ? '' : ' (opcional)'}" style="flex:1" maxlength="200"></label>`).join('')}
    <small class="mut">Marque a bolinha da resposta certa.</small><div class="err" id="vperr"></div>
    <div class="foot"><button type="button" class="btn" data-close>Fechar</button><button class="btn p">Adicionar pergunta</button></div></form>`, true);
  const atualiza = () => { $('#vplist').innerHTML = lista(); $('#vpcont').innerHTML = conta(); };
  $('#vplist').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pdel]'); if (!b) return;
    const { error: er } = await sb.from('class_perguntas').delete().eq('id', b.dataset.pdel); if (er) return toast(er.message);
    P = P.filter((x) => x.id !== b.dataset.pdel); QTD[a.id] = P.length; atualiza();
  });
  $('#vfp').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const ops = [0, 1, 2, 3].map((j) => $('#vpo' + j).value.trim()), cor = +document.querySelector('input[name="vpc"]:checked').value;
    const validas = ops.map((o, j) => [o, j]).filter(([o]) => o);
    if (validas.length < 2) return ($('#vperr').textContent = 'Preencha pelo menos duas opções.');
    if (!ops[cor]) return ($('#vperr').textContent = 'A resposta certa está vazia.');
    const opcoes = validas.map(([o]) => o), correta = validas.findIndex(([, j]) => j === cor);
    const { data: n, error: er } = await sb.from('class_perguntas').insert({ material_id: a.id, enunciado: $('#vpe').value.trim(), opcoes, correta }).select('*').single();
    if (er) return ($('#vperr').textContent = er.message);
    P.push(n); QTD[a.id] = P.length; atualiza(); ev.target.reset(); $('#vperr').textContent = ''; $('#vpe').focus();
  });
  document.getElementById('ov').addEventListener('click', function fecha(e) { if (e.target.id === 'ov' || e.target.closest('[data-close]')) { document.getElementById('ov').removeEventListener('click', fecha); render(); } });
}

async function formAtribuir(c, render) {
  const { data: pes } = await sb.rpc('class_pessoas').then((r) => r, () => ({ data: [] }));
  const P = pes || [];
  const chk = (nome, v, on, lb) => `<label class="chip"><input type="checkbox" name="${nome}" value="${esc(v)}" ${on ? 'checked' : ''}> ${esc(lb)}</label>`;
  modal(`<h2>Atribuir · ${esc(c.nome)}</h2><p class="sm mut" style="margin-top:0">Quem estiver marcado aqui vê o curso como obrigatório, com o prazo. Quem não estiver ainda pode fazer o curso se ele estiver publicado. Agentes só veem depois que o curso é liberado para a equipe deles.</p>
    <form class="form" id="vfat"><div class="f"><span>Perfis</span><div class="chips">${PERFIS.map(([k, n]) => chk('ap', k, c.obrig_perfis?.includes(k), n)).join('')}</div></div>
    ${EQ.length ? `<div class="f"><span>Equipes</span><div class="chips">${EQ.map((e) => chk('ae', e.id, c.obrig_equipes?.includes(e.id), e.nome)).join('')}</div></div>` : ''}
    <div class="f"><span>Pessoas</span><input id="vabus" placeholder="Buscar pelo nome"><div class="chips vapes" id="vapes">${P.map((p) => `<span data-pn="${esc(String(p.nome).toLowerCase())}">${chk('apx', p.id, c.obrig_pessoas?.includes(p.id), p.nome)}</span>`).join('')}</div></div>
    <label class="f">Prazo (opcional)<input type="date" id="vapr" value="${c.prazo || ''}"></label>
    <div class="err" id="vaterr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`, true);
  $('#vabus').addEventListener('input', (e) => { const q = e.target.value.trim().toLowerCase(); document.querySelectorAll('#vapes [data-pn]').forEach((x) => { x.hidden = q && !x.dataset.pn.includes(q); }); });
  $('#vfat').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const val = (n) => [...document.querySelectorAll(`input[name="${n}"]:checked`)].map((x) => x.value);
    const dados = { obrig_perfis: val('ap'), obrig_equipes: val('ae'), obrig_pessoas: val('apx'), prazo: $('#vapr').value || null };
    const { error } = await sb.from('treino_cursos').update(dados).eq('id', c.id); if (error) return ($('#vaterr').textContent = error.message);
    closeM(); toast(c.publicado ? 'Atribuição salva.' : 'Atribuição salva. Publique o curso para as pessoas verem.'); render();
  });
}

/* ---------------- acompanhamento ---------------- */
async function acompanhamento() {
  if (!CUR.length) return '<div class="card"><div class="empty">Nenhum curso ainda.</div></div>';
  if (!CUR.some((c) => c.id === UI.acomp)) UI.acomp = CUR[0].id;
  const c = CUR.find((x) => x.id === UI.acomp), au = aulasDe(c);
  const { data, error } = await sb.rpc('class_acompanhamento', { p_curso: c.id });
  if (error) return `<div class="card">Não foi possível carregar: ${esc(error.message)}</div>`;
  const L = data || [], eqn = (id) => EQ.find((e) => e.id === id)?.nome || '—';
  const st = (r) => r.aulas && r.concluidas === r.aulas && r.aprovados === r.quizzes ? ['concluído', 'ok'] : r.obrigatorio && c.prazo && c.prazo < today() ? ['atrasado', 'co'] : r.pct > 0 ? ['em andamento', 'yl'] : ['não começou', 'ln'];
  const conc = L.filter((r) => st(r)[0] === 'concluído').length, atr = L.filter((r) => st(r)[0] === 'atrasado').length;
  return `<div class="row mb" style="gap:8px;flex-wrap:wrap"><select id="vacsel">${CUR.map((x) => `<option value="${x.id}" ${x.id === c.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select><span class="sp"></span>
      <span class="sm">${L.length} pessoa${L.length === 1 ? '' : 's'} · ${conc} concluíram${atr ? ` · <b style="color:var(--cot)">${atr} atrasada${atr > 1 ? 's' : ''}</b>` : ''}${c.prazo ? ` · prazo ${fdy(c.prazo)}` : ''}</span></div>
    <div class="card"><div class="scroll"><table class="t stack"><thead><tr><th>Pessoa</th><th>Equipe</th><th>Progresso</th><th>Aulas</th><th>Quizzes</th><th>Último acesso</th><th>Situação</th></tr></thead><tbody>
    ${L.map((r) => { const s = st(r); return `<tr class="vacl" data-vdet="${r.perfil_id}"><td><b>${esc(r.nome)}</b>${r.obrigatorio ? ' <span class="tag yl">obrig.</span>' : ''}</td><td>${esc(eqn(r.equipe))}</td>
      <td style="min-width:120px"><div class="vbar"><i style="width:${r.pct}%"></i></div><span class="sm">${r.pct}%</span></td><td>${r.concluidas}/${r.aulas}</td><td>${r.quizzes ? `${r.aprovados}/${r.quizzes}` : '—'}</td>
      <td>${r.ultimo ? fdy(r.ultimo) : '—'}</td><td><span class="tag ${s[1]}">${s[0]}</span></td></tr>
      <tr class="vdet" data-vdetl="${r.perfil_id}" hidden><td colspan="7"><div class="vdetg">${au.map((a) => { const d = r.detalhe?.[a.id] || {}; return `<div><span class="sm">${ICO[tipoDe(a)]} ${esc(a.titulo)}</span><div class="vbar"><i style="width:${d.pct || 0}%"></i></div><span class="sm mut">${d.pct || 0}%${tipoDe(a) === 'pdf' && d.pct && d.pct < 100 ? ' lido' : ''}${QTD[a.id] ? ` · quiz ${d.quiz != null ? `${d.quiz}/${d.total} (${d.tentativas}×)` : 'não fez'}` : ''}</span></div>`; }).join('')}</div></td></tr>`; }).join('') || '<tr><td colspan="7" class="sr">Ninguém atribuído ou com progresso neste curso ainda.</td></tr>'}</tbody></table></div>
    <p class="sm mut" style="margin:10px 0 0">Clique numa pessoa para ver aula por aula (no PDF, o % é até onde ela leu).</p></div>`;
}

/* ---------------- página ---------------- */
export async function paginaClass(ctx) {
  await carregar(ctx);
  const c = CUR.find((x) => x.id === UI.curso);
  if (c) return telaCurso(c);
  UI.curso = '';
  if (CRIA && UI.aba === 'acomp') return vitrine(true) + await acompanhamento();
  return vitrine();
}
export function posClass(ctx, render) {
  if (ctx.rota !== 'class') { limpar?.(); limpar = null; return; }
  const c = CUR.find((x) => x.id === UI.curso), a = c && AUL.find((x) => x.id === UI.aula);
  if (a) ligarAula(a, render); else { limpar?.(); limpar = null; }
}

export async function acoesClass(e, ctx, render) {
  if (ctx.rota !== 'class') return;
  const t = e.target;
  if (e.type === 'change' && t.id === 'vacsel') { UI.acomp = t.value; return render(); }
  if (e.type === 'submit' && t.id === 'vqform') { e.preventDefault(); if (!QZ?.feito) responderQuiz(render); return; }
  if (e.type !== 'click') return;
  const tr = t.closest('[data-vdet]'); if (tr) { const d = document.querySelector(`[data-vdetl="${tr.dataset.vdet}"]`); if (d) d.hidden = !d.hidden; return; }
  const b = t.closest('button'); if (!b) return;
  const c = CUR.find((x) => x.id === UI.curso);
  if (b.dataset.vaba) { UI.aba = b.dataset.vaba; return render(); }
  if (b.dataset.vcurso) { UI.curso = b.dataset.vcurso; UI.aula = b.dataset.vaula || ''; window.scrollTo(0, 0); return render(); }
  if (b.id === 'vvolta') { UI.curso = ''; UI.aula = ''; limpar?.(); return render(); }
  if (b.dataset.vaula) { UI.aula = b.dataset.vaula; QZ = null; return render(); }
  if (b.id === 'vnovo') return formCurso(null, render);
  if (b.id === 'vedit' && c) return formCurso(c, render);
  if (b.id === 'vatrib' && c) return formAtribuir(c, render);
  if (b.id === 'vlibs' && c) return formLiberar(c, render);
  if (b.id === 'vlib' && c && MINHA_EQ) {
    const { error } = b.dataset.v === '1' ? await sb.from('class_liberacoes').insert({ curso_id: c.id, equipe_id: MINHA_EQ }) : await sb.from('class_liberacoes').delete().eq('curso_id', c.id).eq('equipe_id', MINHA_EQ);
    if (error) return toast(error.message);
    toast(b.dataset.v === '1' ? 'Curso liberado para os agentes da sua equipe.' : 'O curso não aparece mais para os agentes da sua equipe.'); return render();
  }
  if (b.id === 'vacomp' && c) { UI.acomp = c.id; UI.aba = 'acomp'; UI.curso = ''; return render(); }
  if (b.dataset.vnovaaula != null && c) return formAula(c, +b.dataset.vnovaaula, render);
  if (b.dataset.vedaula && c) return formAula(c, 0, render, AUL.find((x) => x.id === b.dataset.vedaula));
  if (b.dataset.vperg) return formPerguntas(AUL.find((x) => x.id === b.dataset.vperg), render);
  if (b.id === 'vqini') { const a = AUL.find((x) => x.id === UI.aula); if (a) iniciarQuiz(a); }
}
