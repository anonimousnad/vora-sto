/* Chat (só na demonstração): conversas privadas entre amigos, grupos da gestão (auditados),
   foto e status, emojis, figurinhas, fotos/arquivos, áudio, responder/reagir, apagar para mim/todos,
   mensagens temporárias, chamadas de voz e vídeo (individuais e em grupo) e notificações.
   Tudo fica nesta aba do navegador; os textos são guardados cifrados (AES-256-GCM). As outras pessoas são simuladas. */
import { sb } from '../sb.js';
import { esc, toast, modal, closeM } from '../ui.js';

const K = 'sto.demo.chat';
const GEST = ['admin', 'lider', 'diretoria', 'suporte'];
const EXP = [[0, 'Desligado'], [60e3, '1 minuto (teste)'], [864e5, '24 horas'], [1728e5, '48 horas']];
const ST = { disponivel: ['Disponível', '#2F9E6E'], ocupado: ['Ocupado', '#E0A100'], ligacao: ['Em ligação', '#C8381C'], ausente: ['Ausente', '#9A97A3'] };
const EMO = '😀 😂 😊 😍 🥰 😎 🤩 🤔 😅 😢 😡 😴 👍 👎 👏 🙏 💪 🤝 👀 🔥 🎉 ✅ ❌ ⭐ 💯 💰 📞 ☕ 🚀 ❤️'.split(' ');
const REA = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const FIG = [['meta', 'Bateu a meta!', '#FF5A3C', '🎯'], ['bora', 'Bora, time!', '#2A2A35', '🚀'], ['cafe', 'Pausa pro café', '#8B5E3C', '☕'], ['top', 'Top demais', '#2F9E6E', '🔥'], ['ligo', 'Te ligo já', '#3D6FD8', '📞'], ['valeu', 'Valeu!', '#9B4DCA', '🤝'], ['foco', 'Foco total', '#111116', '🧠'], ['fechou', 'Fechou!', '#E0A100', '🏆']];
const RESP = ['Combinado!', 'Perfeito, já vejo isso.', 'Boa! 👏', 'Pode deixar comigo.', 'Agora não consigo, te chamo em 10 min.', 'Hahaha 😂', 'Fechado ✅', 'Vou ver com o cliente e te falo.', 'Show, obrigado!', 'Te ligo já já 📞'];
const CORES = ['#FF5A3C', '#2A2A35', '#3D6FD8', '#2F9E6E', '#9B4DCA', '#E0A100', '#8B5E3C', '#C8381C'];

let S = null, CTX = null, KEY = null, TXT = new Map(), MEM = new Map(), P = [], iniciado = false, gravando = null, chamada = null, UI = { conv: null, aba: 'conversas', painel: null, emo: false, fig: false, resp: null, rea: null, busca: '', cripto: false };
const agora = () => Date.now();
const nid = () => Math.random().toString(36).slice(2, 10);
const salvar = () => { try { sessionStorage.setItem(K, JSON.stringify(S)); } catch { /* cheio: segue só em memória */ } };
const pes = (id) => (id === 'eu' ? { id: 'eu', nome: 'Você', status: S.eu.status, msg: S.eu.msg, foto: S.eu.foto } : P.find((x) => x.id === id) || { id, nome: 'Alguém', status: 'ausente' });
const conv = (id) => S.convs.find((c) => c.id === id);
const outro = (c) => pes(c.membros.find((m) => m !== 'eu'));
const nomeConv = (c) => (c.tipo === 'g' ? c.nome : outro(c).nome);
const ehGestao = () => GEST.includes(CTX?.perfil?.perfil);
const ehAdm = (c) => c.tipo === 'g' && c.admins.includes('eu');
const hora = (t) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const tam = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const expNome = (v) => (EXP.find((x) => x[0] === v) || EXP[0])[1];

/* ---------- criptografia (AES-256-GCM, chave desta aba) ---------- */
const b64 = (u) => btoa(String.fromCharCode(...new Uint8Array(u)));
const ub64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function chave() {
  if (KEY) return KEY;
  const j = sessionStorage.getItem(K + '.k');
  if (j) KEY = await crypto.subtle.importKey('jwk', JSON.parse(j), { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
  else { KEY = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']); sessionStorage.setItem(K + '.k', JSON.stringify(await crypto.subtle.exportKey('jwk', KEY))); }
  return KEY;
}
async function cifra(t) { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv: b64(iv), ct: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chave(), new TextEncoder().encode(t))) }; }
async function decifra(o) { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64(o.iv) }, await chave(), ub64(o.ct))); }

/* ---------- avatar e figurinhas ---------- */
function av(p, s = 40, dot = true) {
  const cor = CORES[[...String(p.id)].reduce((a, c) => a + c.charCodeAt(0), 0) % CORES.length];
  const ini = String(p.nome || '?').split(' ').filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
  const st = ST[p.status] || ST.ausente;
  return `<span class="chav" style="width:${s}px;height:${s}px">${p.foto ? `<img src="${p.foto}" alt="">` : `<i style="background:${cor};font-size:${Math.round(s * 0.38)}px">${esc(ini)}</i>`}${dot && p.status ? `<b style="background:${st[1]}" title="${st[0]}"></b>` : ''}</span>`;
}
const avG = (c, s = 40) => `<span class="chav" style="width:${s}px;height:${s}px"><i style="background:#2A2A35;font-size:${Math.round(s * 0.42)}px">👥</i></span>`;
const fig = (id, s = 120) => { const f = FIG.find((x) => x[0] === id) || FIG[0]; return `<svg class="chfig" viewBox="0 0 120 120" width="${s}" height="${s}" aria-label="${esc(f[1])}"><rect x="6" y="6" width="108" height="108" rx="28" fill="${f[2]}" transform="rotate(-4 60 60)"/><text x="60" y="64" font-size="46" text-anchor="middle">${f[3]}</text><text x="60" y="98" font-size="13" font-weight="700" fill="#fff" text-anchor="middle" font-family="system-ui">${esc(f[1])}</text></svg>`; };

/* ---------- estado inicial (pessoas da demonstração) ---------- */
async function carregar() {
  const [ag, ld] = await Promise.all([sb.from('agentes').select('id, nome, papel, equipe_id, ativo'), sb.from('liderancas').select('id, nome, equipe_id')]);
  const sts = Object.keys(ST);
  P = [...(ag.data || []).filter((a) => a.ativo !== false).map((a) => ({ id: 'a' + a.id, nome: a.nome, papel: a.papel === 'closer' ? 'Closer' : 'Agente' })), ...(ld.data || []).map((l) => ({ id: 'l' + l.id, nome: l.nome, papel: 'Head' })), { id: 'sup', nome: 'Suporte', papel: 'Suporte' }, { id: 'ti', nome: 'T.I.', papel: 'T.I.' }]
    .map((p, i) => ({ ...p, status: sts[i % 4] === 'ligacao' ? 'disponivel' : sts[i % 4], msg: ['Bora bater a meta 🚀', '', 'Em atendimento', '', 'Volto às 14h'][i % 5] }));
  const raw = sessionStorage.getItem(K);
  if (raw) { S = JSON.parse(raw); for (const m of S.msgs) if (m.enc) try { TXT.set(m.id, await decifra(m.enc)); } catch { TXT.set(m.id, '🔒 (não foi possível decifrar)'); } return; }
  const ids = P.map((p) => p.id);
  S = { eu: { status: 'disponivel', msg: '', foto: null }, amigos: ids.slice(0, 5), recebidos: ids.slice(5, 7), enviados: [], convs: [], msgs: [], nl: {}, notif: true };
  const t0 = agora() - 36e5;
  const priv = (pid, linhas) => { const c = { id: nid(), tipo: 'p', membros: ['eu', pid], exp: 0, criada: t0 }; S.convs.push(c); linhas.forEach(([de, txt], i) => S.msgs.push({ id: nid(), c: c.id, de, t: t0 + i * 6e4, tipo: 'txt', _t: txt, lida: true, rea: {} })); return c; };
  if (ids[0]) priv(ids[0], [[ids[0], 'Oi! Conseguiu ver o lead de ontem?'], ['eu', 'Vi sim, retorno hoje à tarde 👍'], [ids[0], 'Fechado!']]);
  if (ids[1]) priv(ids[1], [['eu', 'Bom dia! Tudo certo para a reunião?'], [ids[1], 'Tudo certo, às 10h ☕']]);
  const head = P.find((p) => p.papel === 'Head');
  const g = { id: nid(), tipo: 'g', nome: 'Alinhamento do time', membros: ['eu', ...ids.slice(0, 4)], admins: [head && !ehGestao() ? head.id : 'eu'], criador: head && !ehGestao() ? head.id : 'eu', exp: 0, criada: t0 };
  if (head && !g.membros.includes(head.id)) g.membros.push(head.id);
  S.convs.push(g);
  S.msgs.push({ id: nid(), c: g.id, de: g.criador, t: t0, tipo: 'sis', _t: `${pes(g.criador).nome} criou o grupo` }, { id: nid(), c: g.id, de: g.criador, t: t0 + 6e4, tipo: 'txt', _t: 'Pessoal, foco em follow-up hoje! 💪', lida: true, rea: { '💪': [ids[0]] } });
  for (const m of S.msgs) if (m._t != null && m.tipo === 'txt') { m.enc = await cifra(m._t); TXT.set(m.id, m._t); delete m._t; }
  salvar();
}

/* ---------- mensagens ---------- */
async function enviar(cid, de, dados) {
  const c = conv(cid); if (!c) return;
  const m = { id: nid(), c: cid, de, t: agora(), lida: false, rea: {}, ...dados };
  if (c.exp && m.tipo !== 'sis') m.exp = m.t + c.exp;
  if (dados.texto != null) { m.enc = await cifra(dados.texto); TXT.set(m.id, dados.texto); delete m.texto; }
  S.msgs.push(m); salvar();
  if (de !== 'eu') avisar(c, m); else simular(c);
  desenhar(); return m;
}
const sis = (cid, txt) => { S.msgs.push({ id: nid(), c: cid, de: 'eu', t: agora(), tipo: 'sis', _s: txt }); salvar(); };
const resumoMsg = (m) => m.apagada ? '🚫 Mensagem apagada' : m.tipo === 'txt' ? TXT.get(m.id) || '' : m.tipo === 'fig' ? '🖼️ Figurinha' : m.tipo === 'img' ? '📷 Foto' : m.tipo === 'arq' ? '📎 ' + (m.nome || 'Arquivo') : m.tipo === 'aud' ? '🎤 Mensagem de voz' : m.tipo === 'cham' ? '📞 ' + m._s : m._s || m._t || '';
const visiveis = (cid) => S.msgs.filter((m) => m.c === cid && !(m.ocultos || []).includes('eu'));

// as outras pessoas respondem (simulado)
function simular(c) {
  const quem = c.membros.filter((x) => x !== 'eu'); if (!quem.length) return;
  const r = quem[Math.floor(Math.random() * quem.length)];
  setTimeout(() => { S.msgs.filter((m) => m.c === c.id && m.de === 'eu').forEach((m) => { m.lida = true; }); UI.dig = { c: c.id, nome: pes(r).nome }; desenhar(); }, 1200);
  setTimeout(() => { UI.dig = null; Math.random() < 0.2 ? enviar(c.id, r, { tipo: 'fig', fig: FIG[Math.floor(Math.random() * FIG.length)][0] }) : enviar(c.id, r, { tipo: 'txt', texto: RESP[Math.floor(Math.random() * RESP.length)] }); }, 3200 + Math.random() * 1800);
}

/* ---------- notificações: número no menu, aviso, som e navegador ---------- */
function avisar(c, m) {
  const vendo = CTX?.rota === 'chat' && UI.conv === c.id && !document.hidden;
  if (vendo) { m.lida = true; salvar(); return; }
  S.nl[c.id] = (S.nl[c.id] || 0) + 1; salvar(); selo();
  if (S.notif) som();
  const tit = c.tipo === 'g' ? `${pes(m.de).nome} · ${c.nome}` : pes(m.de).nome, txt = resumoMsg(m);
  if ('Notification' in window && Notification.permission === 'granted' && (document.hidden || CTX?.rota !== 'chat')) { try { const n = new Notification(tit, { body: txt, tag: c.id }); n.onclick = () => { window.focus(); UI.conv = c.id; location.hash = '#chat'; }; } catch { /* sem suporte */ } }
  if (!document.hidden) toast(`💬 ${tit}: ${txt}`);
}
function som() { try { const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; o.type = 'sine'; g.gain.setValueAtTime(0.12, a.currentTime); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.35); o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + 0.35); } catch { /* sem áudio */ } }
export const chatNaoLidas = () => (S ? Object.values(S.nl).reduce((a, b) => a + b, 0) : 0);
function selo() {
  const n = chatNaoLidas(); if (CTX) CTX.chatNL = n;
  document.querySelectorAll('a[href="#chat"]').forEach((a) => { let b = a.querySelector('.bd'); if (!n) { b?.remove(); return; } if (!b) { b = document.createElement('span'); b.className = 'bd'; a.appendChild(b); } b.textContent = n; });
}

/* ---------- início (uma vez por aba) ---------- */
export async function iniciarChat(ctx) {
  CTX = ctx; if (iniciado) { selo(); return; }
  iniciado = true; await carregar(); selo();
  // mensagens temporárias vencidas somem
  setInterval(() => { const n = S.msgs.length; S.msgs = S.msgs.filter((m) => !m.exp || m.exp > agora()); if (S.msgs.length !== n) { salvar(); if (CTX.rota === 'chat') desenhar(); } }, 1000);
  // uma mensagem chega sozinha para testar as notificações
  setTimeout(() => { const c = S.convs.find((x) => x.tipo === 'p'); if (c) enviar(c.id, outro(c).id, { tipo: 'txt', texto: 'Ei, tem um minuto? Queria tirar uma dúvida 🙂' }); }, 20000);
}

/* ---------- tela ---------- */
export async function paginaChat(ctx) {
  await iniciarChat(ctx);
  setTimeout(montar, 0);
  return `<div class="top"><div><h1>Chat</h1><div class="sub">Demonstração: as outras pessoas são simuladas e nada sai desta aba.</div></div></div><div id="chatapp" class="chat"></div>`;
}
function montar(n = 0) {
  const r = document.getElementById('chatapp'); if (!r) { if (n < 60) setTimeout(() => montar(n + 1), 50); return; } if (r._ok) return; r._ok = true;
  r.addEventListener('click', clique); r.addEventListener('keydown', tecla); r.addEventListener('change', mudou); r.addEventListener('input', (e) => { if (e.target.id === 'chbusca') { UI.busca = e.target.value; desenharLista(); } });
  desenhar();
}
function desenhar() {
  const r = document.getElementById('chatapp'); if (!r) return;
  const msgs = r.querySelector('.chmsgs'), noFim = !msgs || msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 80, txt = r.querySelector('#chtxt')?.value;
  if (UI.conv && !conv(UI.conv)) UI.conv = null;
  if (UI.conv && CTX.rota === 'chat') { S.msgs.forEach((m) => { if (m.c === UI.conv && m.de !== 'eu') m.lida = true; }); if (S.nl[UI.conv]) { delete S.nl[UI.conv]; salvar(); selo(); } }
  r.innerHTML = `<aside class="chside"></aside><section class="chmain">${UI.conv ? telaConversa(conv(UI.conv)) : `<div class="chvazio"><div style="font-size:42px">💬</div><b>Escolha uma conversa</b><p class="sm mut">Conversas privadas só com amigos e com criptografia de ponta a ponta. Grupos são criados pela gestão e auditados.</p></div>`}</section>${UI.painel ? `<aside class="chinfo">${painel()}</aside>` : ''}`;
  desenharLista();
  const t = r.querySelector('#chtxt'); if (t && txt) t.value = txt;
  const m2 = r.querySelector('.chmsgs'); if (m2 && noFim) m2.scrollTop = m2.scrollHeight;
  if (t && !UI.emo && !UI.fig) t.focus({ preventScroll: true });
}
function desenharLista() {
  const s = document.querySelector('#chatapp .chside'); if (!s) return;
  const eu = pes('eu'), bq = UI.busca.toLowerCase();
  const topo = `<div class="chme">${av(eu, 38)}<div class="chmen"><b>Você</b><button class="chlink" data-ch="perfil">${ST[eu.status][0]}${eu.msg ? ' · ' + esc(eu.msg) : ''} ▾</button></div>${ehGestao() ? '<button class="chic" data-ch="novogrupo" title="Novo grupo">👥＋</button>' : ''}</div>
  <div class="seg chabas"><button class="${UI.aba === 'conversas' ? 'on' : ''}" data-chaba="conversas">Conversas${chatNaoLidas() ? ` (${chatNaoLidas()})` : ''}</button><button class="${UI.aba === 'amigos' ? 'on' : ''}" data-chaba="amigos">Amigos${S.recebidos.length ? ` (${S.recebidos.length})` : ''}</button></div>
  <input id="chbusca" placeholder="Buscar" value="${esc(UI.busca)}">`;
  let corpo = '';
  if (UI.aba === 'conversas') {
    const ls = S.convs.map((c) => ({ c, u: visiveis(c.id).slice(-1)[0] })).filter((x) => nomeConv(x.c).toLowerCase().includes(bq)).sort((a, b) => (b.u?.t || b.c.criada) - (a.u?.t || a.c.criada));
    corpo = ls.map(({ c, u }) => `<button class="chit ${UI.conv === c.id ? 'on' : ''}" data-conv="${c.id}">${c.tipo === 'g' ? avG(c, 42) : av(outro(c), 42)}<span class="chitx"><b>${esc(nomeConv(c))}${c.exp ? ' <small title="Mensagens temporárias">⏱</small>' : ''}</b><small>${u ? (u.de === 'eu' && u.tipo !== 'sis' ? 'Você: ' : c.tipo === 'g' && u.tipo !== 'sis' ? esc(pes(u.de).nome.split(' ')[0]) + ': ' : '') + esc(resumoMsg(u)).slice(0, 60) : 'Sem mensagens'}</small></span><span class="chitm">${u ? `<small>${hora(u.t)}</small>` : ''}${S.nl[c.id] ? `<em>${S.nl[c.id]}</em>` : ''}</span></button>`).join('') || '<p class="sm mut" style="padding:12px">Nenhuma conversa.</p>';
  } else {
    const L = (ids, f) => ids.map(pes).filter((p) => p.nome.toLowerCase().includes(bq)).map(f).join('');
    const outros = P.filter((p) => ![...S.amigos, ...S.recebidos, ...S.enviados].includes(p.id) && p.nome.toLowerCase().includes(bq));
    corpo = `${S.recebidos.length ? `<div class="chsec">Pedidos de amizade</div>${L(S.recebidos, (p) => `<div class="chit">${av(p, 38)}<span class="chitx"><b>${esc(p.nome)}</b><small>${esc(p.papel || '')}</small></span><span class="chitm"><button class="btn s p" data-aceitar="${p.id}">Aceitar</button><button class="btn s" data-recusar="${p.id}">Recusar</button></span></div>`)}` : ''}
    <div class="chsec">Amigos · ${S.amigos.length}</div>${L(S.amigos, (p) => `<div class="chit">${av(p, 38)}<span class="chitx"><b>${esc(p.nome)}</b><small>${ST[p.status]?.[0] || ''}${p.msg ? ' · ' + esc(p.msg) : ''}</small></span><span class="chitm"><button class="btn s" data-conversar="${p.id}">Conversar</button></span></div>`) || '<p class="sm mut" style="padding:0 12px">Nenhum amigo ainda.</p>'}
    ${S.enviados.length ? `<div class="chsec">Pedidos enviados</div>${L(S.enviados, (p) => `<div class="chit">${av(p, 38)}<span class="chitx"><b>${esc(p.nome)}</b><small>aguardando aceitar</small></span></div>`)}` : ''}
    <div class="chsec">Adicionar amigos</div>${outros.map((p) => `<div class="chit">${av(p, 38, false)}<span class="chitx"><b>${esc(p.nome)}</b><small>${esc(p.papel || '')}</small></span><span class="chitm"><button class="btn s" data-adicionar="${p.id}">＋ Adicionar</button></span></div>`).join('') || '<p class="sm mut" style="padding:0 12px">Ninguém para adicionar.</p>'}`;
  }
  s.innerHTML = topo + `<div class="chlist">${corpo}</div>`;
}
function telaConversa(c) {
  const o = c.tipo === 'p' ? outro(c) : null, vs = visiveis(c.id);
  const sub = c.tipo === 'g' ? `${c.membros.length} participantes · <span title="Todo grupo é auditado pela gestão">🔎 auditado</span>` : `${ST[o.status]?.[0] || ''}${o.msg ? ' · ' + esc(o.msg) : ''}`;
  const lock = c.tipo === 'p' ? '🔒 Criptografia de ponta a ponta: só vocês dois leem estas mensagens.' : '🔒 Mensagens cifradas. Grupo de trabalho: a gestão pode auditar.';
  let dia = '';
  const corpo = vs.map((m) => {
    const d = new Date(m.t).toLocaleDateString('pt-BR'); const sep = d !== dia ? `<div class="chdia">${(dia = d) === new Date().toLocaleDateString('pt-BR') ? 'Hoje' : d}</div>` : '';
    if (m.tipo === 'sis' || m.tipo === 'cham') return sep + `<div class="chsis">${esc(m._s || m._t || '')}</div>`;
    const eu = m.de === 'eu', q = m.resp ? S.msgs.find((x) => x.id === m.resp) : null, mid = MEM.get(m.id);
    let cont = m.apagada ? '<i class="mut">🚫 Mensagem apagada</i>'
      : m.tipo === 'txt' ? (UI.cripto && m.enc ? `<code class="chct">${esc(m.enc.ct)}</code>` : esc(TXT.get(m.id) || '').replace(/\n/g, '<br>'))
      : m.tipo === 'fig' ? fig(m.fig)
      : m.tipo === 'img' ? (mid ? `<img class="chimg" src="${mid}" alt="">` : '<i class="mut">📷 Foto (disponível só na aba em que foi enviada)</i>')
      : m.tipo === 'arq' ? `<a class="charq" ${mid ? `href="${mid}" download="${esc(m.nome)}"` : ''}>📎 <span><b>${esc(m.nome)}</b><small>${tam(m.tam || 0)}</small></span></a>`
      : m.tipo === 'aud' ? (mid ? `<audio controls src="${mid}"></audio>` : '<i class="mut">🎤 Mensagem de voz</i>') : '';
    const rea = Object.entries(m.rea || {}).filter(([, l]) => l.length);
    return sep + `<div class="chm ${eu ? 'eu' : ''} ${m.tipo === 'fig' && !m.apagada ? 'semfundo' : ''}" data-msg="${m.id}">${!eu && c.tipo === 'g' ? av(pes(m.de), 28, false) : ''}<div class="chb">${!eu && c.tipo === 'g' ? `<div class="chau">${esc(pes(m.de).nome)}</div>` : ''}${q ? `<div class="chq"><b>${q.de === 'eu' ? 'Você' : esc(pes(q.de).nome)}</b>${esc(resumoMsg(q)).slice(0, 80)}</div>` : ''}${cont}<div class="chmeta">${m.exp ? '⏱ ' : ''}${hora(m.t)}${eu && !m.apagada ? ` <span class="${m.lida ? 'lida' : ''}">✓✓</span>` : ''}</div>${rea.length ? `<div class="chrea">${rea.map(([e, l]) => `<button data-reagir="${m.id}|${e}" class="${l.includes('eu') ? 'on' : ''}">${e} ${l.length}</button>`).join('')}</div>` : ''}</div>
      ${m.apagada ? '' : `<div class="chact"><button data-responder="${m.id}" title="Responder">↩</button><button data-reagirm="${m.id}" title="Reagir">😊</button><button data-apagar="${m.id}" title="Apagar">🗑</button></div>`}
      ${UI.rea === m.id ? `<div class="chreap">${REA.map((e) => `<button data-reagir="${m.id}|${e}">${e}</button>`).join('')}</div>` : ''}</div>`;
  }).join('');
  const q = UI.resp ? S.msgs.find((x) => x.id === UI.resp) : null;
  return `<header class="chhead"><button class="chic chback" data-ch="voltar" title="Voltar">←</button>${c.tipo === 'g' ? avG(c, 40) : av(o, 40)}<button class="chhn" data-ch="info"><b>${esc(nomeConv(c))}</b><small>${sub}${c.exp ? ` · ⏱ ${expNome(c.exp)}` : ''}</small></button>
    <button class="chic" data-ligar="voz" title="Ligação de voz">📞</button><button class="chic" data-ligar="video" title="Chamada de vídeo">🎥</button><button class="chic" data-ch="info" title="Detalhes">ⓘ</button></header>
  <div class="chlock">${lock} <button class="chlink" data-ch="cripto">${UI.cripto ? 'ver texto' : 'ver como fica guardado'}</button></div>
  <div class="chmsgs">${corpo || '<p class="sm mut" style="text-align:center;margin-top:30px">Nenhuma mensagem ainda. Diga oi! 👋</p>'}${UI.dig?.c === c.id ? `<div class="chdig">${esc(UI.dig.nome.split(' ')[0])} está digitando<i>.</i><i>.</i><i>.</i></div>` : ''}</div>
  ${UI.emo ? `<div class="chpick">${EMO.map((e) => `<button data-emo="${e}">${e}</button>`).join('')}</div>` : ''}
  ${UI.fig ? `<div class="chpick fig">${FIG.map((f) => `<button data-fig="${f[0]}" title="${esc(f[1])}">${fig(f[0], 72)}</button>`).join('')}</div>` : ''}
  ${q ? `<div class="chrespq"><span><b>Respondendo ${q.de === 'eu' ? 'a você' : esc(pes(q.de).nome)}</b>${esc(resumoMsg(q)).slice(0, 90)}</span><button data-ch="semresp">✕</button></div>` : ''}
  <footer class="chcomp">${gravando ? `<span class="chgrav">● Gravando <b id="chgt">0:00</b></span><button class="btn s" data-ch="audcancelar">Cancelar</button><button class="btn s p" data-ch="audparar">Enviar áudio</button>`
    : `<button class="chic" data-ch="emo" title="Emojis">😊</button><button class="chic" data-ch="fig" title="Figurinhas">🖼️</button><label class="chic" title="Foto ou arquivo">📎<input type="file" id="charq" hidden></label>
    <textarea id="chtxt" rows="1" placeholder="Mensagem"></textarea><button class="chic" data-ch="audio" title="Mensagem de voz">🎤</button><button class="btn p" data-ch="enviar">Enviar</button>`}</footer>`;
}
function painel() {
  if (UI.painel === 'perfil') {
    const eu = pes('eu');
    return `<div class="chph"><b>Meu perfil</b><button class="chic" data-ch="fechar">✕</button></div>
    <div style="text-align:center;margin:10px 0">${av(eu, 96)}<div style="margin-top:8px"><label class="btn s">Trocar foto<input type="file" id="chfoto" accept="image/*" hidden></label>${eu.foto ? ' <button class="btn s" data-ch="semfoto">Remover</button>' : ''}</div></div>
    <label class="f">Status<select id="chst">${Object.entries(ST).map(([k, [n]]) => `<option value="${k}" ${S.eu.status === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="f">Recado<input id="chrec" maxlength="60" value="${esc(S.eu.msg)}" placeholder="Ex.: volto às 14h"></label>
    <h4>Notificações</h4><label class="row" style="gap:8px"><input type="checkbox" id="chsom" ${S.notif ? 'checked' : ''} style="width:auto"> Som de mensagem nova</label>
    <p class="sm">${'Notification' in window ? (Notification.permission === 'granted' ? '✅ Notificações do navegador ativas.' : Notification.permission === 'denied' ? 'Notificações bloqueadas no navegador. Libere nas configurações do site.' : '<button class="btn s" data-ch="permitir">Permitir notificações do navegador</button>') : 'Este navegador não tem notificações.'}</p>`;
  }
  const c = conv(UI.conv); if (!c) return '';
  if (c.tipo === 'p') {
    const o = outro(c);
    return `<div class="chph"><b>Detalhes</b><button class="chic" data-ch="fechar">✕</button></div><div style="text-align:center;margin:10px 0">${av(o, 96)}<h3 style="margin:8px 0 2px">${esc(o.nome)}</h3><div class="sm mut">${ST[o.status]?.[0] || ''}${o.msg ? ' · ' + esc(o.msg) : ''}</div></div>
    <label class="f">Mensagens temporárias<select id="chexp">${EXP.map(([v, n]) => `<option value="${v}" ${c.exp === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label><p class="sm mut">Qualquer um dos dois pode mudar. Vale para as mensagens enviadas depois.</p>
    <p class="sm">🔒 Conversa privada com criptografia de ponta a ponta. Ninguém da empresa consegue ler.</p><button class="btn d s" data-ch="desfazer">Desfazer amizade</button>`;
  }
  const adm = ehAdm(c), fora = P.filter((p) => !c.membros.includes(p.id));
  return `<div class="chph"><b>Grupo</b><button class="chic" data-ch="fechar">✕</button></div><div style="text-align:center;margin:10px 0">${avG(c, 80)}<h3 style="margin:8px 0 2px">${esc(c.nome)}</h3><div class="sm mut">Criado por ${esc(pes(c.criador).nome)} · 🔎 auditado pela gestão</div></div>
  <label class="f">Mensagens temporárias<select id="chexp" ${adm ? '' : 'disabled'}>${EXP.map(([v, n]) => `<option value="${v}" ${c.exp === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>${adm ? '' : '<p class="sm mut">Só os administradores do grupo mudam.</p>'}
  <h4>${c.membros.length} participantes</h4><div class="chmemb">${c.membros.map(pes).map((p) => `<div class="chit">${av(p, 32)}<span class="chitx"><b>${esc(p.nome)}</b>${c.admins.includes(p.id) ? '<small>admin</small>' : ''}</span>${adm && p.id !== 'eu' ? `<span class="chitm"><button class="btn s" data-admin="${p.id}">${c.admins.includes(p.id) ? 'Tirar admin' : 'Tornar admin'}</button><button class="btn s" data-remover="${p.id}">Remover</button></span>` : ''}</div>`).join('')}</div>
  ${adm && fora.length ? `<label class="f" style="margin-top:10px">Adicionar pessoa<select id="chadd"><option value="">Escolha…</option>${fora.map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')}</select></label>` : ''}
  <button class="btn s" data-ch="sairgrupo" style="margin-top:10px">Sair do grupo</button>`;
}

/* ---------- ações ---------- */
async function clique(e) {
  if (e.target.closest('label')) return;   // rótulo do arquivo/foto: deixa o navegador abrir o seletor
  const b = e.target.closest('button, [data-conv]'); if (!b) { if (UI.emo || UI.fig || UI.rea) { UI.emo = UI.fig = false; UI.rea = null; desenhar(); } return; }
  const d = b.dataset, c = conv(UI.conv);
  if (d.conv) { UI.conv = d.conv; UI.painel = null; UI.resp = null; UI.emo = UI.fig = false; return desenhar(); }
  if (d.chaba) { UI.aba = d.chaba; return desenharLista(); }
  if (d.aceitar) { S.recebidos = S.recebidos.filter((x) => x !== d.aceitar); S.amigos.push(d.aceitar); salvar(); toast(`Agora vocês são amigos: ${pes(d.aceitar).nome}`); return desenharLista(); }
  if (d.recusar) { S.recebidos = S.recebidos.filter((x) => x !== d.recusar); salvar(); return desenharLista(); }
  if (d.adicionar) { const id = d.adicionar; S.enviados.push(id); salvar(); toast('Pedido de amizade enviado.'); desenharLista();
    return setTimeout(() => { if (!S.enviados.includes(id)) return; S.enviados = S.enviados.filter((x) => x !== id); S.amigos.push(id); salvar(); toast(`🤝 ${pes(id).nome} aceitou seu pedido de amizade.`); if (S.notif) som(); if (CTX.rota === 'chat') desenharLista(); }, 6000); }
  if (d.conversar) { let x = S.convs.find((k) => k.tipo === 'p' && k.membros.includes(d.conversar)); if (!x) { x = { id: nid(), tipo: 'p', membros: ['eu', d.conversar], exp: 0, criada: agora() }; S.convs.push(x); salvar(); } UI.conv = x.id; UI.aba = 'conversas'; return desenhar(); }
  if (d.emo) { const t = document.getElementById('chtxt'); if (t) { t.value += d.emo; t.focus(); } return; }
  if (d.fig) { UI.fig = false; enviar(c.id, 'eu', { tipo: 'fig', fig: d.fig, resp: UI.resp }); UI.resp = null; return; }
  if (d.responder) { UI.resp = d.responder; return desenhar(); }
  if (d.reagirm) { UI.rea = UI.rea === d.reagirm ? null : d.reagirm; return desenhar(); }
  if (d.reagir) { const [id, em] = d.reagir.split('|'), m = S.msgs.find((x) => x.id === id); if (m) { const l = (m.rea[em] ||= []); m.rea[em] = l.includes('eu') ? l.filter((x) => x !== 'eu') : [...l, 'eu']; salvar(); } UI.rea = null; return desenhar(); }
  if (d.apagar) return apagar(d.apagar);
  if (d.ligar) return ligar(c, d.ligar);
  if (d.admin) { c.admins = c.admins.includes(d.admin) ? c.admins.filter((x) => x !== d.admin) : [...c.admins, d.admin]; sis(c.id, `${c.admins.includes(d.admin) ? 'Você tornou' : 'Você tirou'} ${pes(d.admin).nome} ${c.admins.includes(d.admin) ? 'admin' : 'de admin'}`); return desenhar(); }
  if (d.remover) { c.membros = c.membros.filter((x) => x !== d.remover); c.admins = c.admins.filter((x) => x !== d.remover); sis(c.id, `Você removeu ${pes(d.remover).nome}`); return desenhar(); }
  switch (d.ch) {
    case 'enviar': return mandarTexto();
    case 'emo': UI.emo = !UI.emo; UI.fig = false; return desenhar();
    case 'fig': UI.fig = !UI.fig; UI.emo = false; return desenhar();
    case 'semresp': UI.resp = null; return desenhar();
    case 'info': UI.painel = UI.painel === 'info' ? null : 'info'; return desenhar();
    case 'perfil': UI.painel = UI.painel === 'perfil' ? null : 'perfil'; return desenhar();
    case 'fechar': UI.painel = null; return desenhar();
    case 'voltar': UI.conv = null; UI.painel = null; return desenhar();
    case 'cripto': UI.cripto = !UI.cripto; return desenhar();
    case 'semfoto': S.eu.foto = null; salvar(); return desenhar();
    case 'permitir': if ('Notification' in window) Notification.requestPermission().then(() => desenhar()); return;
    case 'novogrupo': return novoGrupo();
    case 'audio': return gravar();
    case 'audparar': return pararGravacao(true);
    case 'audcancelar': return pararGravacao(false);
    case 'desfazer': { const o = outro(c); S.amigos = S.amigos.filter((x) => x !== o.id); S.convs = S.convs.filter((x) => x.id !== c.id); S.msgs = S.msgs.filter((m) => m.c !== c.id); UI.conv = null; UI.painel = null; salvar(); return desenhar(); }
    case 'sairgrupo': { c.membros = c.membros.filter((x) => x !== 'eu'); S.convs = S.convs.filter((x) => x.id !== c.id); UI.conv = null; UI.painel = null; salvar(); toast('Você saiu do grupo.'); return desenhar(); }
  }
}
function tecla(e) { if (e.target.id === 'chtxt' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); mandarTexto(); } }
async function mudou(e) {
  const t = e.target, c = conv(UI.conv);
  if (t.id === 'charq' && t.files[0]) {
    const f = t.files[0]; if (f.size > 15 * 1048576) return toast('Arquivo acima de 15 MB.');
    const url = URL.createObjectURL(f), m = await enviar(c.id, 'eu', { tipo: f.type.startsWith('image/') ? 'img' : 'arq', nome: f.name, tam: f.size, resp: UI.resp }); MEM.set(m.id, url); UI.resp = null; desenhar();
  }
  if (t.id === 'chfoto' && t.files[0]) { S.eu.foto = await reduzir(t.files[0]); salvar(); desenhar(); }
  if (t.id === 'chst') { S.eu.status = t.value; salvar(); desenhar(); }
  if (t.id === 'chrec') { S.eu.msg = t.value.trim(); salvar(); desenhar(); }
  if (t.id === 'chsom') { S.notif = t.checked; salvar(); }
  if (t.id === 'chexp') { c.exp = +t.value; sis(c.id, c.exp ? `Você ativou mensagens temporárias: ${expNome(c.exp)}` : 'Você desligou as mensagens temporárias'); desenhar(); }
  if (t.id === 'chadd' && t.value) { c.membros.push(t.value); sis(c.id, `Você adicionou ${pes(t.value).nome}`); desenhar(); }
}
async function mandarTexto() { const t = document.getElementById('chtxt'), v = t?.value.trim(); if (!v) return; t.value = ''; UI.emo = false; const r = UI.resp; UI.resp = null; await enviar(UI.conv, 'eu', { tipo: 'txt', texto: v, resp: r }); }
function apagar(id) {
  const m = S.msgs.find((x) => x.id === id); if (!m) return;
  modal(`<h2>Apagar mensagem?</h2><div class="foot" style="flex-wrap:wrap;gap:8px"><button class="btn" data-close>Cancelar</button><button class="btn" id="apmim">Apagar para mim</button>${m.de === 'eu' ? '<button class="btn d" id="aptodos">Apagar para todos</button>' : ''}</div>`);
  document.getElementById('apmim').onclick = () => { (m.ocultos ||= []).push('eu'); salvar(); closeM(); desenhar(); };
  const at = document.getElementById('aptodos'); if (at) at.onclick = () => { m.apagada = true; delete m.enc; TXT.delete(m.id); MEM.delete(m.id); m.tipo = 'txt'; salvar(); closeM(); desenhar(); };
}
function novoGrupo() {
  if (!ehGestao()) return toast('Só a gestão cria grupos.');
  modal(`<h2>Novo grupo</h2><form class="form" id="fng"><label class="f">Nome do grupo<input id="ngn" required maxlength="40"></label>
  <label class="f">Mensagens temporárias<select id="nge">${EXP.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label>
  <div class="f"><span>Participantes</span><div class="chips" style="max-height:220px;overflow:auto;margin-top:6px">${P.map((p) => `<label class="chip"><input type="checkbox" value="${p.id}"> ${esc(p.nome)}</label>`).join('')}</div></div>
  <p class="sm mut">Todo grupo é de trabalho e pode ser auditado pela gestão. Os participantes veem esse aviso.</p>
  <div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Criar grupo</button></div></form>`, true);
  document.getElementById('fng').onsubmit = (ev) => {
    ev.preventDefault(); const ms = [...document.querySelectorAll('#fng input[type=checkbox]:checked')].map((x) => x.value); if (!ms.length) return toast('Escolha pelo menos uma pessoa.');
    const c = { id: nid(), tipo: 'g', nome: document.getElementById('ngn').value.trim(), membros: ['eu', ...ms], admins: ['eu'], criador: 'eu', exp: +document.getElementById('nge').value, criada: agora() };
    S.convs.push(c); sis(c.id, 'Você criou o grupo. Grupo de trabalho: a gestão pode auditar as mensagens.'); if (c.exp) sis(c.id, `Mensagens temporárias: ${expNome(c.exp)}`);
    UI.conv = c.id; UI.aba = 'conversas'; closeM(); desenhar();
  };
}
function reduzir(f) { return new Promise((ok) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'), s = 160, r = Math.min(i.width, i.height); c.width = c.height = s; c.getContext('2d').drawImage(i, (i.width - r) / 2, (i.height - r) / 2, r, r, 0, 0, s, s); ok(c.toDataURL('image/jpeg', 0.8)); }; i.src = URL.createObjectURL(f); }); }

/* ---------- áudio ---------- */
async function gravar() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast('Este navegador não grava áudio.');
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: true }), rec = new MediaRecorder(st), partes = [];
    rec.ondataavailable = (e) => partes.push(e.data);
    gravando = { rec, st, partes, ini: agora(), tm: setInterval(() => { const s = Math.floor((agora() - gravando.ini) / 1000), el = document.getElementById('chgt'); if (el) el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, 500) };
    rec.start(); desenhar();
  } catch { toast('Sem permissão para usar o microfone.'); }
}
function pararGravacao(env) {
  const g = gravando; if (!g) return; gravando = null; clearInterval(g.tm);
  g.rec.onstop = async () => { g.st.getTracks().forEach((t) => t.stop()); if (env && g.partes.length) { const url = URL.createObjectURL(new Blob(g.partes, { type: g.rec.mimeType })), m = await enviar(UI.conv, 'eu', { tipo: 'aud', resp: UI.resp }); MEM.set(m.id, url); UI.resp = null; } desenhar(); };
  g.rec.stop();
}

/* ---------- chamadas de voz e vídeo (as outras pessoas são simuladas) ---------- */
async function ligar(c, tipo) {
  if (chamada) return toast('Já existe uma chamada em andamento.');
  const ps = c.membros.filter((x) => x !== 'eu');
  chamada = { c, tipo, ps, con: {}, ini: null, mic: true, cam: tipo === 'video', st: null, antes: S.eu.status };
  S.eu.status = 'ligacao'; salvar();
  const ov = document.createElement('div'); ov.id = 'chcall'; ov.className = 'chcall'; document.body.appendChild(ov);
  try { chamada.st = await navigator.mediaDevices.getUserMedia({ audio: true, video: tipo === 'video' }); } catch { toast(tipo === 'video' ? 'Sem acesso à câmera/microfone: a chamada segue sem sua imagem.' : 'Sem acesso ao microfone.'); }
  ps.forEach((p, i) => setTimeout(() => { if (!chamada) return; chamada.con[p] = true; if (!chamada.ini) chamada.ini = agora(); telaChamada(); }, 1800 + i * 900));
  chamada.tm = setInterval(() => { if (!chamada) return; chamada.fala = ps[Math.floor(Math.random() * ps.length)]; telaChamada(); }, 1500);
  ov.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.cc === 'mic') { chamada.mic = !chamada.mic; chamada.st?.getAudioTracks().forEach((t) => { t.enabled = chamada.mic; }); }
    if (b.dataset.cc === 'cam') { chamada.cam = !chamada.cam; chamada.st?.getVideoTracks().forEach((t) => { t.enabled = chamada.cam; }); }
    if (b.dataset.cc === 'fim') return encerrar();
    telaChamada(); });
  ov.addEventListener('change', (e) => { if (e.target.id === 'ccadd' && e.target.value) { const id = e.target.value; chamada.ps.push(id); setTimeout(() => { if (chamada) { chamada.con[id] = true; telaChamada(); } }, 1500); telaChamada(); } });
  telaChamada();
}
function telaChamada() {
  const ov = document.getElementById('chcall'); if (!ov || !chamada) return;
  const k = chamada, dur = k.ini ? Math.floor((agora() - k.ini) / 1000) : 0, tt = k.ini ? `${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, '0')}` : 'Chamando…';
  const v = ov.querySelector('video'), fora = S.amigos.filter((x) => !k.ps.includes(x));
  const tiles = k.ps.map((id) => `<div class="cctile ${k.fala === id && k.con[id] ? 'fala' : ''}">${av(pes(id), 84, false)}<b>${esc(pes(id).nome)}</b><small>${k.con[id] ? (k.tipo === 'video' ? 'câmera desligada (simulado)' : 'conectado') : 'chamando…'}</small></div>`).join('');
  if (!v || ov.dataset.n !== String(k.ps.length)) {
    ov.dataset.n = String(k.ps.length);
    ov.innerHTML = `<div class="cctop"><b>${k.c.tipo === 'g' ? esc(k.c.nome) : esc(outro(k.c).nome)}</b><span id="cctempo">${tt}</span><small>${k.tipo === 'video' ? 'Chamada de vídeo' : 'Ligação de voz'} · 🔒 criptografada · demonstração</small></div>
    <div class="ccgrid" id="ccgrid">${tiles}</div>
    <div class="ccme">${k.tipo === 'video' && k.st?.getVideoTracks().length ? '<video autoplay muted playsinline></video>' : av(pes('eu'), 64, false)}<small>Você</small></div>
    <div class="ccbar"><button data-cc="mic" class="${k.mic ? '' : 'off'}">${k.mic ? '🎙️' : '🔇'}<small>${k.mic ? 'Mudo' : 'Ativar som'}</small></button>${k.tipo === 'video' ? `<button data-cc="cam" class="${k.cam ? '' : 'off'}">${k.cam ? '📷' : '🚫'}<small>Câmera</small></button>` : ''}
    ${fora.length ? `<label class="ccadd">➕<select id="ccadd"><option value="">Adicionar</option>${fora.map((id) => `<option value="${id}">${esc(pes(id).nome)}</option>`).join('')}</select></label>` : ''}<button data-cc="fim" class="fim">📵<small>Encerrar</small></button></div>`;
    const vv = ov.querySelector('video'); if (vv && k.st) vv.srcObject = k.st;
  } else { ov.querySelector('#ccgrid').innerHTML = tiles; ov.querySelector('#cctempo').textContent = tt; ov.querySelectorAll('[data-cc]').forEach((b) => { b.classList.toggle('off', (b.dataset.cc === 'mic' && !k.mic) || (b.dataset.cc === 'cam' && !k.cam)); }); }
}
function encerrar() {
  const k = chamada; if (!k) return; chamada = null; clearInterval(k.tm);
  k.st?.getTracks().forEach((t) => t.stop()); document.getElementById('chcall')?.remove();
  S.eu.status = k.antes === 'ligacao' ? 'disponivel' : k.antes;
  const dur = k.ini ? Math.floor((agora() - k.ini) / 1000) : 0;
  S.msgs.push({ id: nid(), c: k.c.id, de: 'eu', t: agora(), tipo: 'cham', _s: `${k.tipo === 'video' ? 'Chamada de vídeo' : 'Ligação de voz'}${k.ps.length > 1 ? ' em grupo' : ''} · ${dur ? `${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, '0')}` : 'não atendida'}` });
  salvar(); desenhar();
}
