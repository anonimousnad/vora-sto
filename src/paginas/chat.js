/* Chat estilo Messenger (só na demonstração).
   Tela própria + janelinhas flutuantes em qualquer tela; amigos; conversas privadas cifradas (AES-256-GCM);
   grupos criados pela gestão (auditados); fixar/arquivar/silenciar/apagar conversas; responder, reagir, encaminhar, fixar,
   buscar e apagar mensagens; emojis, figurinhas, fotos, arquivos, áudio, enquetes e menções (@); mensagens temporárias;
   tema por conversa; chamadas de voz e vídeo; notificações (número, som, aviso e navegador).
   Segurança: conversas entre agentes ficam guardadas mesmo apagadas (recuperáveis em suspeita de vazamento);
   conversas com Diretoria, Heads, Suporte ou STO apagadas de propósito não voltam.
   As outras pessoas são simuladas e tudo fica nesta aba. */
import { sb } from '../sb.js';
import { esc, toast, modal, closeM } from '../ui.js';

const K = 'sto.demo.chat2';
const GEST = ['admin', 'lider', 'diretoria', 'suporte'];          // criam grupos
const ADM_PERFIS = ['admin', 'lider', 'diretoria', 'suporte'];    // setores administrativos: STO, Heads, Diretoria, Suporte
const ADM_PAPEIS = ['Head', 'Suporte'];
const EXP = [[0, 'Desligado'], [60e3, '1 minuto (teste)'], [864e5, '24 horas'], [1728e5, '48 horas']];
const ST = { disponivel: ['Ativo agora', '#31A24C'], ocupado: ['Ocupado', '#E0A100'], ligacao: ['Em ligação', '#E41E3F'], ausente: ['Ausente', '#9A97A3'] };
const TEMAS = [['coral', 'Coral VORA', '#FF5A3C', '#FF8A5B'], ['azul', 'Azul', '#0A7CFF', '#A033FF'], ['verde', 'Verde', '#0FA968', '#43C59E'], ['roxo', 'Roxo', '#7B2FF7', '#F107A3'], ['grafite', 'Grafite', '#2A2A35', '#55556A'], ['sol', 'Pôr do sol', '#FF7A00', '#FFB800']];
const EMO = '😀 😂 🤣 😊 😍 🥰 😘 😎 🤩 🥳 🤔 🙄 😅 😢 😭 😡 😴 🤯 👍 👎 👏 🙌 🙏 💪 🤝 👀 🔥 ✨ 🎉 ✅ ❌ ⭐ 💯 💰 📞 ☕ 🚀 ❤️ 💔 🎯'.split(' ');
const REA = ['❤️', '😂', '😮', '😢', '😡', '👍'];
const FIG = [['meta', 'Bateu a meta!', '#FF5A3C', '🎯'], ['bora', 'Bora, time!', '#2A2A35', '🚀'], ['cafe', 'Pausa pro café', '#8B5E3C', '☕'], ['top', 'Top demais', '#0FA968', '🔥'], ['ligo', 'Te ligo já', '#0A7CFF', '📞'], ['valeu', 'Valeu!', '#7B2FF7', '🤝'], ['foco', 'Foco total', '#111116', '🧠'], ['fechou', 'Fechou!', '#E0A100', '🏆']];
const RESP = ['Combinado!', 'Perfeito, já vejo isso.', 'Boa! 👏', 'Pode deixar comigo.', 'Agora não consigo, te chamo em 10 min.', 'Hahaha 😂', 'Fechado ✅', 'Vou ver com o cliente e te falo.', 'Show, obrigado!', 'Te ligo já já 📞'];
const CORES = ['#FF5A3C', '#2A2A35', '#0A7CFF', '#0FA968', '#7B2FF7', '#E0A100', '#8B5E3C', '#E41E3F'];

let S = null, CTX = null, KEY = null, P = [], pronto = null, gravando = null, chamada = null;
const TXT = new Map(), MEM = new Map();
const UI = { conv: null, filtro: 'tudo', busca: '', painel: false, amigos: false, mini: [], minimiz: [], lanc: false, pick: null, resp: {}, rea: null, menu: null, rasc: {}, dig: null, cripto: false, achar: '', pesq: false, foco: null, mencao: null };
const agora = () => Date.now();
const nid = () => Math.random().toString(36).slice(2, 10);
const salvar = () => { try { sessionStorage.setItem(K, JSON.stringify(S)); } catch { /* cheio: segue em memória */ } };
const pes = (id) => (id === 'eu' ? { id: 'eu', nome: 'Você', status: S.eu.status, msg: S.eu.msg, foto: S.eu.foto } : P.find((x) => x.id === id) || { id, nome: 'Alguém', status: 'ausente' });
const conv = (id) => S.convs.find((c) => c.id === id);
const outro = (c) => pes(c.membros.find((m) => m !== 'eu'));
const nomeConv = (c) => (c.tipo === 'g' ? c.nome : outro(c).nome);
const prim = (n) => String(n).split(' ')[0];
const ehGestao = () => GEST.includes(CTX?.perfil?.perfil);
const ehAdm = (c) => c.tipo === 'g' && c.admins.includes('eu');
const pessoaAdm = (id) => (id === 'eu' ? ADM_PERFIS.includes(CTX?.perfil?.perfil) : ADM_PAPEIS.includes(pes(id).papel));
const recuperavel = (c) => c.tipo === 'p' && c.membros.every((id) => !pessoaAdm(id));   // agente com agente
const hora = (t) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const quando = (t) => { const d = new Date(t), h = new Date(); if (d.toDateString() === h.toDateString()) return hora(t); const m = Math.round((h - d) / 864e5); return m < 7 ? ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][d.getDay()] : d.toLocaleDateString('pt-BR'); };
const tam = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const expNome = (v) => (EXP.find((x) => x[0] === v) || EXP[0])[1];
const tema = (c) => TEMAS.find((t) => t[0] === (c?.tema || 'coral')) || TEMAS[0];
const grad = (c) => `linear-gradient(135deg,${tema(c)[2]},${tema(c)[3]})`;
const mudo = (c) => c.mudo && (c.mudo === -1 || c.mudo > agora());
const avisoSeg = (c) => c.tipo === 'g' ? '🔎 Grupo de trabalho: as mensagens são cifradas e a gestão pode auditar.'
  : recuperavel(c) ? '🔒 Mensagens cifradas. Por segurança, conversas entre agentes ficam guardadas e podem ser recuperadas pela empresa em caso de suspeita de vazamento de dados.'
  : '🔒 Criptografia de ponta a ponta: só vocês dois leem estas mensagens.';

/* ---------- criptografia ---------- */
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

/* ---------- peças visuais ---------- */
function av(p, s = 40, dot = true) {
  const cor = CORES[[...String(p.id)].reduce((a, c) => a + c.charCodeAt(0), 0) % CORES.length];
  const ini = String(p.nome || '?').split(' ').filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
  return `<span class="mav" style="width:${s}px;height:${s}px">${p.foto ? `<img src="${p.foto}" alt="">` : `<i style="background:${cor};font-size:${Math.round(s * 0.38)}px">${esc(ini)}</i>`}${dot && p.status === 'disponivel' ? '<b></b>' : ''}</span>`;
}
function avConv(c, s = 40) {
  if (c.tipo === 'p') return av(outro(c), s);
  const ms = c.membros.filter((x) => x !== 'eu').slice(0, 2).map(pes);
  return `<span class="mav dupla" style="width:${s}px;height:${s}px">${ms.map((p, i) => `<span style="${i ? 'right:0;bottom:0' : 'left:0;top:0'}">${av(p, Math.round(s * 0.68), false)}</span>`).join('')}</span>`;
}
const fig = (id, s = 120) => { const f = FIG.find((x) => x[0] === id) || FIG[0]; return `<svg class="mfig" viewBox="0 0 120 120" width="${s}" height="${s}" aria-label="${esc(f[1])}"><rect x="6" y="6" width="108" height="108" rx="28" fill="${f[2]}" transform="rotate(-4 60 60)"/><text x="60" y="64" font-size="46" text-anchor="middle">${f[3]}</text><text x="60" y="98" font-size="13" font-weight="700" fill="#fff" text-anchor="middle" font-family="system-ui">${esc(f[1])}</text></svg>`; };
const I = {
  fone: '<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z"/></svg>',
  video: '<svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M15 8v8H5V8h10m1-2H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3.5l4 4v-11l-4 4V7a1 1 0 0 0-1-1z"/></svg>',
  info: '<svg viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="12" r="10" fill="currentColor"/><path fill="#fff" d="M11 10h2v7h-2zm0-4h2v2h-2z"/></svg>',
  mais: '<svg viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="12" r="10" fill="currentColor"/><path fill="#fff" d="M11 7h2v4h4v2h-4v4h-2v-4H7v-2h4z"/></svg>',
  emo: '<svg viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="12" r="10" fill="currentColor"/><circle cx="9" cy="10" r="1.3" fill="#fff"/><circle cx="15" cy="10" r="1.3" fill="#fff"/><path d="M8 14c1 1.6 2.3 2.4 4 2.4s3-.8 4-2.4" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>',
  enviar: '<svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M3 20.5 21 12 3 3.5v6.6L15 12 3 13.9z"/></svg>',
  mic: '<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11z"/></svg>',
  min: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M5 11h14v2H5z"/></svg>',
  x: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7l1.4-1.4 6.3 6.3 6.3-6.3z"/></svg>',
  msg: '<svg viewBox="0 0 24 24" width="26" height="26"><path fill="currentColor" d="M12 2C6.4 2 2 6.1 2 11.4c0 2.9 1.4 5.4 3.6 7.1V22l3.3-1.8c1 .3 2 .4 3.1.4 5.6 0 10-4.1 10-9.4S17.6 2 12 2zm1 12.6-2.6-2.7-5 2.7 5.5-5.8 2.6 2.7 5-2.7z"/></svg>',
  dots: '<svg viewBox="0 0 24 24" width="18" height="18"><circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/></svg>',
  editar: '<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M3 17.3V21h3.7l11-11-3.7-3.7zM20.7 7a1 1 0 0 0 0-1.4l-2.3-2.3a1 1 0 0 0-1.4 0l-1.8 1.8 3.7 3.7z"/></svg>',
};

/* ---------- dados iniciais ---------- */
async function carregar() {
  const [ag, ld] = await Promise.all([sb.from('agentes').select('id, nome, papel, ativo'), sb.from('liderancas').select('id, nome')]);
  const sts = ['disponivel', 'disponivel', 'ocupado', 'ausente'];
  P = [...(ag.data || []).filter((a) => a.ativo !== false).map((a) => ({ id: 'a' + a.id, nome: a.nome, papel: a.papel === 'closer' ? 'Closer' : 'Agente' })), ...(ld.data || []).map((l) => ({ id: 'l' + l.id, nome: l.nome, papel: 'Head' })), { id: 'sup', nome: 'Suporte VORA', papel: 'Suporte' }, { id: 'ti', nome: 'T.I. VORA', papel: 'T.I.' }]
    .map((p, i) => ({ ...p, status: sts[i % 4], msg: ['Bora bater a meta 🚀', '', 'Em atendimento', '', 'Volto às 14h'][i % 5] }));
  const raw = sessionStorage.getItem(K);
  if (raw) { S = JSON.parse(raw); S.cofre ||= []; for (const m of S.msgs) if (m.enc) try { TXT.set(m.id, await decifra(m.enc)); } catch { TXT.set(m.id, '🔒'); } return; }
  const ids = P.map((p) => p.id), t0 = agora() - 5 * 36e5;
  const head = P.find((p) => p.papel === 'Head');
  S = { eu: { status: 'disponivel', msg: '', foto: null }, amigos: [...new Set([...ids.slice(0, 5), ...(head ? [head.id] : [])])], recebidos: ids.slice(6, 8), enviados: [], convs: [], msgs: [], nl: {}, som: true, cofre: [] };
  const nova = (o) => { const c = { id: nid(), exp: 0, criada: t0, fix: false, arq: false, mudo: 0, tema: 'coral', emoji: '👍', fixadas: [], ...o }; S.convs.push(c); return c; };
  const add = (c, de, dt, x) => { const m = { id: nid(), c: c.id, de, t: t0 + dt, lida: true, rea: {}, ...x }; S.msgs.push(m); return m; };
  if (ids[0]) { const c = nova({ tipo: 'p', membros: ['eu', ids[0]], fix: true }); add(c, ids[0], 0, { tipo: 'txt', _t: 'Oi! Conseguiu ver o lead de ontem?' }); add(c, ids[0], 2e4, { tipo: 'txt', _t: 'Ele pediu retorno depois das 15h' }); add(c, 'eu', 6e5, { tipo: 'txt', _t: 'Vi sim, retorno hoje à tarde 👍' }); add(c, ids[0], 9e5, { tipo: 'fig', fig: 'top' }); }
  if (ids[1]) { const c = nova({ tipo: 'p', membros: ['eu', ids[1]], tema: 'azul', emoji: '☕' }); add(c, 'eu', 36e5, { tipo: 'txt', _t: 'Bom dia! Tudo certo para a reunião?' }); add(c, ids[1], 37e5, { tipo: 'txt', _t: 'Tudo certo, às 10h ☕' }); }
  if (ids[2]) { const c = nova({ tipo: 'p', membros: ['eu', ids[2]], arq: true }); add(c, ids[2], 1e5, { tipo: 'txt', _t: 'Valeu pela ajuda de ontem!' }); }
  if (head) { const c = nova({ tipo: 'p', membros: ['eu', head.id], tema: 'grafite' }); add(c, head.id, 2e6, { tipo: 'txt', _t: 'Passa aqui depois do almoço pra gente alinhar?' }); }
  const dono = head && !ehGestao() ? head.id : 'eu';
  const g = nova({ tipo: 'g', nome: 'Alinhamento do time', membros: ['eu', ...ids.slice(0, 4), ...(head && !ids.slice(0, 4).includes(head.id) ? [head.id] : [])], admins: [dono], criador: dono, tema: 'roxo', emoji: '🔥' });
  add(g, dono, 0, { tipo: 'sis', _s: `${dono === 'eu' ? 'Você' : pes(dono).nome} criou o grupo` });
  const fx = add(g, dono, 6e4, { tipo: 'txt', _t: 'Pessoal, foco em follow-up hoje! 💪 Meta do dia: 3 contas por equipe.', rea: { '💪': [ids[0], ids[1]], '🔥': [ids[2]] } });
  g.fixadas.push(fx.id);
  add(g, ids[1], 9e4, { tipo: 'txt', _t: 'Bora! 🚀' });
  add(g, dono, 12e4, { tipo: 'enq', pergunta: 'Melhor horário para o treino de objeções?', multi: false, opcoes: [{ t: 'Segunda 9h', v: [ids[0], ids[2]] }, { t: 'Terça 14h', v: [ids[1]] }, { t: 'Quarta 9h', v: [] }] });
  for (const m of S.msgs) if (m._t != null) { m.enc = await cifra(m._t); TXT.set(m.id, m._t); delete m._t; }
  salvar();
}

/* ---------- mensagens ---------- */
const visiveis = (cid) => S.msgs.filter((m) => m.c === cid && !(m.ocultos || []).includes('eu'));
const ultima = (cid) => visiveis(cid).filter((m) => m.tipo !== 'sis').slice(-1)[0] || visiveis(cid).slice(-1)[0];
const resumoMsg = (m) => !m ? '' : m.apagada ? 'Mensagem apagada' : m.tipo === 'txt' ? TXT.get(m.id) || '' : m.tipo === 'fig' ? 'enviou uma figurinha' : m.tipo === 'img' ? 'enviou uma foto' : m.tipo === 'arq' ? 'enviou um arquivo' : m.tipo === 'aud' ? 'enviou um áudio' : m.tipo === 'enq' ? '📊 ' + m.pergunta : m._s || '';
// guarda uma cópia cifrada do que foi apagado numa conversa entre agentes (cofre de segurança)
const guardar = (c, ms) => { if (!recuperavel(c)) return; ms.forEach((m) => S.cofre.push({ ...m, apagadaEm: agora() })); };
async function enviar(cid, de, dados) {
  const c = conv(cid); if (!c) return;
  const m = { id: nid(), c: cid, de, t: agora(), lida: false, rea: {}, ...dados };
  if (c.exp && m.tipo !== 'sis') m.exp = m.t + c.exp;
  if (dados.texto != null) { m.enc = await cifra(dados.texto); TXT.set(m.id, dados.texto); delete m.texto; }
  S.msgs.push(m); if (c.arq) c.arq = false; if (c.oculta) c.oculta = false; salvar();
  if (de !== 'eu') avisar(c, m); else simular(c, m);
  desenharTudo(); return m;
}
const sis = (cid, txt) => { S.msgs.push({ id: nid(), c: cid, de: 'eu', t: agora(), tipo: 'sis', _s: txt }); salvar(); };
function simular(c, mm) {
  const quem = c.membros.filter((x) => x !== 'eu'); if (!quem.length || mm.tipo === 'sis') return;
  const r = quem[Math.floor(Math.random() * quem.length)];
  setTimeout(() => { S.msgs.filter((m) => m.c === c.id && m.de === 'eu').forEach((m) => { m.lida = true; }); UI.dig = { c: c.id, id: r }; desenharTudo(); }, 1100);
  setTimeout(() => {
    UI.dig = null;
    if (mm.tipo === 'enq') { mm.opcoes[Math.floor(Math.random() * mm.opcoes.length)].v.push(r); salvar(); return desenharTudo(); }
    const x = Math.random();
    if (x < 0.15) enviar(c.id, r, { tipo: 'fig', fig: FIG[Math.floor(Math.random() * FIG.length)][0] });
    else if (c.tipo === 'g' && x < 0.35) enviar(c.id, r, { tipo: 'txt', texto: `@Você ${RESP[Math.floor(Math.random() * RESP.length)]}`, mencoes: ['eu'] });
    else { enviar(c.id, r, { tipo: 'txt', texto: RESP[Math.floor(Math.random() * RESP.length)] }); if (Math.random() < 0.4) { const ult = S.msgs.filter((m) => m.c === c.id && m.de === 'eu').pop(); if (ult) { (ult.rea['❤️'] ||= []).push(r); salvar(); } } }
  }, 3000 + Math.random() * 1800);
}

/* ---------- notificações ---------- */
const abertaNaTela = (cid) => !document.hidden && ((CTX?.rota === 'chat' && UI.conv === cid) || (UI.mini.includes(cid) && !UI.minimiz.includes(cid)));
function avisar(c, m) {
  if (abertaNaTela(c.id)) { m.lida = true; salvar(); return; }
  S.nl[c.id] = (S.nl[c.id] || 0) + 1; salvar();
  const mencao = (m.mencoes || []).includes('eu');
  if (mudo(c) && !mencao) return selo();
  if (CTX?.rota !== 'chat' && !UI.mini.includes(c.id)) { UI.mini = [c.id, ...UI.mini].slice(0, 3); UI.minimiz = [...new Set([c.id, ...UI.minimiz])]; }   // aparece como "bolinha" no canto
  selo(); if (S.som) som();
  const tit = mencao ? `${pes(m.de).nome} mencionou você${c.tipo === 'g' ? ' em ' + c.nome : ''}` : c.tipo === 'g' ? `${pes(m.de).nome} · ${c.nome}` : pes(m.de).nome, txt = resumoMsg(m);
  if ('Notification' in window && Notification.permission === 'granted' && (document.hidden || CTX?.rota !== 'chat')) { try { const n = new Notification(tit, { body: txt, tag: c.id }); n.onclick = () => { window.focus(); abrirMini(c.id); }; } catch { /* sem suporte */ } }
}
function som() { try { const a = new (window.AudioContext || window.webkitAudioContext)(); [0, 0.12].forEach((d, i) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = i ? 1180 : 880; g.gain.setValueAtTime(0.1, a.currentTime + d); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + d + 0.25); o.connect(g); g.connect(a.destination); o.start(a.currentTime + d); o.stop(a.currentTime + d + 0.25); }); } catch { /* sem áudio */ } }
export const chatNaoLidas = () => (S ? S.convs.filter((c) => !mudo(c) && !c.oculta).reduce((a, c) => a + (S.nl[c.id] || 0), 0) : 0);
function selo() {
  const n = chatNaoLidas(); if (CTX) CTX.chatNL = n;
  document.querySelectorAll('a[href="#chat"]').forEach((a) => { let b = a.querySelector('.bd'); if (!n) { b?.remove(); return; } if (!b) { b = document.createElement('span'); b.className = 'bd'; a.appendChild(b); } b.textContent = n; });
  desenharDock();
}
function lerConv(cid) { let mud = false; S.msgs.forEach((m) => { if (m.c === cid && m.de !== 'eu' && !m.lida) { m.lida = true; mud = true; } }); if (S.nl[cid]) { delete S.nl[cid]; mud = true; } if (mud) { salvar(); selo(); } }

/* ---------- início ---------- */
export function iniciarChat(ctx) {
  CTX = ctx; if (pronto) return pronto.then(() => { selo(); });
  pronto = (async () => {
    await carregar();
    document.addEventListener('click', clique); document.addEventListener('keydown', tecla); document.addEventListener('input', digitou); document.addEventListener('change', mudou);
    document.addEventListener('toggle', (e) => { if (e.target.dataset?.sec) UI['ab' + e.target.dataset.sec] = e.target.open; }, true);
    setInterval(() => { const n = S.msgs.length; S.msgs = S.msgs.filter((m) => !m.exp || m.exp > agora()); if (S.msgs.length !== n) { salvar(); desenharTudo(); } }, 1000);
    setTimeout(() => { const c = S.convs.find((x) => x.tipo === 'p' && !x.arq && !x.oculta); if (c) enviar(c.id, outro(c).id, { tipo: 'txt', texto: 'Ei, tem um minuto? Queria tirar uma dúvida 🙂' }); }, 20000);
    window.addEventListener('hashchange', () => setTimeout(desenharDock, 50));
    selo();
  })();
  return pronto;
}
export async function paginaChat(ctx) {
  await iniciarChat(ctx);
  setTimeout(montar, 0);
  return `<div id="chatapp" class="ms"></div>`;
}
function montar(n = 0) { const r = document.getElementById('chatapp'); if (!r) { if (n < 60) setTimeout(() => montar(n + 1), 50); return; } desenharTudo(); }

/* ---------- desenho ---------- */
function desenharTudo() { desenharPagina(); desenharDock(); }
function guardarRolagem() { const o = {}; document.querySelectorAll('.mmsgs[data-cv]').forEach((e) => { o[e.dataset.cv + (e.closest('#chatapp') ? 'p' : 'm')] = { fim: e.scrollHeight - e.scrollTop - e.clientHeight < 90, top: e.scrollTop }; }); return o; }
function restaurarRolagem(o) { document.querySelectorAll('.mmsgs[data-cv]').forEach((e) => { const k = o[e.dataset.cv + (e.closest('#chatapp') ? 'p' : 'm')]; e.scrollTop = !k || k.fim ? e.scrollHeight : k.top; }); }
function desenharPagina() {
  const r = document.getElementById('chatapp'); if (!r || !S) return;
  if (UI.conv && (!conv(UI.conv) || conv(UI.conv).oculta)) UI.conv = null;
  if (UI.conv) lerConv(UI.conv);
  const ro = guardarRolagem(), foco = document.activeElement?.closest?.('#chatapp') ? document.activeElement.dataset.txt : null;
  const c = conv(UI.conv);
  r.className = 'ms' + (c ? ' aberta' : '') + (UI.painel && c ? ' info' : '');
  r.innerHTML = `<aside class="mlado">${lista()}</aside><section class="mcentro">${c ? cabecalho(c, false) + fixadas(c) + `<div class="mmsgs" data-cv="${c.id}">${bolhas(c, false)}</div>` + compositor(c, false) : vazio()}</section>${c && UI.painel ? `<aside class="minfo">${infoConv(c)}</aside>` : ''}`;
  restaurarRolagem(ro); if (foco) document.querySelector(`#chatapp [data-txt="${foco}"]`)?.focus();
  if (UI.foco) { const e = r.querySelector(`[data-msg="${UI.foco}"]`); if (e) { e.scrollIntoView({ block: 'center' }); e.classList.add('brilho'); } UI.foco = null; }
}
const vazio = () => `<div class="mvazio">${I.msg}<b>Suas mensagens</b><p>Converse com seus amigos no privado ou com o time nos grupos.</p><button class="mbtn" data-a="amigos">Ver amigos</button></div>`;

function lista() {
  const eu = pes('eu'), bq = UI.busca.toLowerCase();
  const topo = `<div class="mltop"><button class="mme" data-a="perfil" title="Meu perfil">${av(eu, 36)}</button><h2>Chats</h2><span class="sp"></span>
    <button class="mcirc" data-a="amigos" title="Amigos">👥${S.recebidos.length ? `<em>${S.recebidos.length}</em>` : ''}</button>${ehGestao() ? `<button class="mcirc" data-a="novogrupo" title="Novo grupo">${I.editar}</button>` : ''}</div>
    <div class="mbusca"><input placeholder="Pesquisar no Chat" data-in="busca" value="${esc(UI.busca)}"></div>
    <div class="mfil">${[['tudo', 'Tudo'], ['naolidas', 'Não lidas'], ['grupos', 'Grupos'], ['arq', 'Arquivadas']].map(([k, n]) => `<button class="${UI.filtro === k && !UI.amigos ? 'on' : ''}" data-filtro="${k}">${n}</button>`).join('')}</div>`;
  if (UI.amigos) return topo + `<div class="mlist">${amigos(bq)}</div>`;
  let ls = S.convs.filter((c) => !c.oculta && (UI.filtro === 'arq' ? c.arq : !c.arq) && (UI.filtro !== 'grupos' || c.tipo === 'g') && (UI.filtro !== 'naolidas' || S.nl[c.id]) && nomeConv(c).toLowerCase().includes(bq));
  ls = ls.map((c) => ({ c, u: ultima(c.id) })).sort((a, b) => (b.c.fix - a.c.fix) || ((b.u?.t || b.c.criada) - (a.u?.t || a.c.criada)));
  const novas = bq ? S.amigos.map(pes).filter((p) => p.nome.toLowerCase().includes(bq) && !S.convs.some((c) => c.tipo === 'p' && !c.oculta && c.membros.includes(p.id))) : [];
  return topo + `<div class="mlist">${ls.map(({ c, u }) => linhaConv(c, u)).join('')}${novas.map((p) => `<button class="mrow" data-conversar="${p.id}">${av(p, 52)}<span class="mrt"><b>${esc(p.nome)}</b><small>Começar conversa</small></span></button>`).join('')}${!ls.length && !novas.length ? `<p class="mnada">${UI.filtro === 'arq' ? 'Nenhuma conversa arquivada.' : UI.filtro === 'naolidas' ? 'Tudo lido por aqui ✨' : 'Nenhuma conversa.'}</p>` : ''}</div>`;
}
function linhaConv(c, u) {
  const nl = S.nl[c.id], de = !u ? '' : u.tipo === 'sis' ? '' : u.de === 'eu' ? 'Você: ' : c.tipo === 'g' ? prim(pes(u.de).nome) + ': ' : '';
  return `<div class="mrow ${UI.conv === c.id ? 'on' : ''} ${nl ? 'nl' : ''}" data-conv="${c.id}">${avConv(c, 52)}<span class="mrt"><b>${esc(nomeConv(c))}</b><small><span>${esc(de + resumoMsg(u))}</span>${u ? ` · ${quando(u.t)}` : ''}</small></span>
    <span class="mrr">${c.fix ? '<i title="Fixada">📌</i>' : ''}${mudo(c) ? '<i title="Silenciada">🔕</i>' : ''}${c.exp ? '<i title="Mensagens temporárias">⏱</i>' : ''}${nl ? '<em></em>' : ''}</span>
    <button class="mrmenu" data-menuconv="${c.id}" title="Opções">${I.dots}</button>${UI.menu === 'c' + c.id ? menuConv(c) : ''}</div>`;
}
function menuConv(c) {
  const it = [['fixar', c.fix ? '📌 Desafixar' : '📌 Fixar conversa'], ['naolida', S.nl[c.id] ? '✓ Marcar como lida' : '● Marcar como não lida'], ...(mudo(c) ? [['reativar', '🔔 Reativar notificações']] : [['mudo1', '🔕 Silenciar por 1 hora'], ['mudo8', '🔕 Silenciar por 8 horas'], ['mudosempre', '🔕 Silenciar até eu reativar']]), ['arquivar', c.arq ? '📤 Desarquivar' : '🗄 Arquivar conversa'], ['apagarconv', '🗑 Apagar conversa']];
  return `<div class="mmenu">${it.map(([k, n]) => `<button data-acconv="${c.id}|${k}" ${k === 'apagarconv' ? 'class="perigo"' : ''}>${n}</button>`).join('')}</div>`;
}
function amigos(bq) {
  const L = (ids, f) => ids.map(pes).filter((p) => p.nome.toLowerCase().includes(bq)).map(f).join('');
  const outros = P.filter((p) => ![...S.amigos, ...S.recebidos, ...S.enviados].includes(p.id) && p.nome.toLowerCase().includes(bq));
  return `<div class="msec"><button class="mvolta" data-a="amigos">← Voltar aos chats</button></div>
  ${S.recebidos.length ? `<div class="msec">Pedidos de amizade</div>${L(S.recebidos, (p) => `<div class="mrow">${av(p, 52)}<span class="mrt"><b>${esc(p.nome)}</b><small>${esc(p.papel || '')}</small><span class="mrb"><button class="mbtn" data-aceitar="${p.id}">Confirmar</button><button class="mbtn cinza" data-recusar="${p.id}">Excluir</button></span></span></div>`)}` : ''}
  <div class="msec">Amigos · ${S.amigos.length}</div>${L(S.amigos, (p) => `<button class="mrow" data-conversar="${p.id}">${av(p, 44)}<span class="mrt"><b>${esc(p.nome)}</b><small>${ST[p.status]?.[0] || ''}${p.msg ? ' · ' + esc(p.msg) : ''}</small></span></button>`) || '<p class="mnada">Nenhum amigo ainda.</p>'}
  ${S.enviados.length ? `<div class="msec">Pedidos enviados</div>${L(S.enviados, (p) => `<div class="mrow">${av(p, 44, false)}<span class="mrt"><b>${esc(p.nome)}</b><small>Aguardando confirmação</small></span></div>`)}` : ''}
  <div class="msec">Pessoas que você talvez conheça</div>${outros.map((p) => `<div class="mrow">${av(p, 44, false)}<span class="mrt"><b>${esc(p.nome)}</b><small>${esc(p.papel || '')}</small></span><button class="mbtn suave" data-adicionar="${p.id}">Adicionar amigo</button></div>`).join('') || '<p class="mnada">Ninguém para adicionar.</p>'}`;
}
function cabecalho(c, mini) {
  const o = c.tipo === 'p' ? outro(c) : null, cor = tema(c)[2];
  const sub = c.tipo === 'g' ? `${c.membros.length} participantes` : ST[o.status]?.[0] || '';
  return `<header class="mhead" style="--tc:${cor}">${!mini ? '<button class="mcirc mback" data-a="voltar" title="Voltar">←</button>' : ''}<button class="mhn" data-a="${mini ? 'expandir' : 'info'}" data-cv="${c.id}">${avConv(c, mini ? 32 : 40)}<span><b>${esc(nomeConv(c))}${mudo(c) ? ' 🔕' : ''}</b><small>${sub}${c.exp ? ` · ⏱ ${expNome(c.exp)}` : ''}</small></span></button>
    <button class="mic" data-ligar="voz" data-cv="${c.id}" title="Ligação de voz">${I.fone}</button><button class="mic" data-ligar="video" data-cv="${c.id}" title="Chamada de vídeo">${I.video}</button>
    ${mini ? `<button class="mic" data-a="minimizar" data-cv="${c.id}" title="Minimizar">${I.min}</button><button class="mic" data-a="fecharmini" data-cv="${c.id}" title="Fechar">${I.x}</button>` : `<button class="mic" data-a="info" title="Informações">${I.info}</button>`}</header>`;
}
function fixadas(c) {
  const f = (c.fixadas || []).map((id) => S.msgs.find((m) => m.id === id)).filter((m) => m && !m.apagada); if (!f.length) return '';
  const m = f[f.length - 1];
  return `<button class="mfix" data-irpara="${m.id}" data-cv="${c.id}">📌 <span><b>${f.length > 1 ? `${f.length} mensagens fixadas` : 'Mensagem fixada'}</b>${esc(resumoMsg(m)).slice(0, 90)}</span></button>`;
}
function realce(c, txt) {
  let h = esc(txt).replace(/\n/g, '<br>');
  h = h.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
  const nomes = c.membros.map(pes).map((p) => (p.id === 'eu' ? 'Você' : p.nome));
  nomes.sort((a, b) => b.length - a.length).forEach((n) => { h = h.split('@' + esc(n)).join(`<span class="mmen">@${esc(n)}</span>`); });
  if (UI.achar && UI.painel) { const q = esc(UI.achar); h = h.split(q).join(`<mark>${q}</mark>`); }
  return h;
}
function bolhas(c, mini) {
  const vs = visiveis(c.id), corG = grad(c);
  const intro = `<div class="mini0">${avConv(c, 64)}<b>${esc(nomeConv(c))}</b><small>${avisoSeg(c)}${vs.some((m) => m.enc) ? ` <button class="mlink" data-a="cripto">${UI.cripto ? 'ver texto' : 'ver como fica guardado'}</button>` : ''}</small></div>`;
  if (!vs.length) return intro;
  const ultLida = c.tipo === 'p' ? [...vs].reverse().find((m) => m.de === 'eu' && m.lida && m.tipo !== 'sis' && m.tipo !== 'cham') : null;
  let out = mini ? '' : intro;
  vs.forEach((m, i) => {
    const ant = vs[i - 1], prox = vs[i + 1];
    if (!ant || m.t - ant.t > 15 * 6e4) out += `<div class="mtempo">${quando(m.t) === hora(m.t) ? hora(m.t) : quando(m.t) + ' ' + hora(m.t)}</div>`;
    if (m.tipo === 'sis' || m.tipo === 'cham') { out += `<div class="msis">${m.tipo === 'cham' ? '📞 ' : ''}${esc(m._s || '')}</div>`; return; }
    const mesmo = (x) => x && x.de === m.de && x.tipo !== 'sis' && x.tipo !== 'cham' && Math.abs(x.t - m.t) < 5 * 6e4;
    const ini = !mesmo(ant), fim = !mesmo(prox), eu = m.de === 'eu', q = m.resp ? S.msgs.find((x) => x.id === m.resp) : null, mid = MEM.get(m.id);
    const semFundo = !m.apagada && (m.tipo === 'fig' || (m.tipo === 'txt' && /^\p{Extended_Pictographic}{1,3}$/u.test((TXT.get(m.id) || '').trim())));
    let cont = '';
    if (m.apagada) cont = `<div class="mb apag">${eu ? 'Você apagou uma mensagem' : 'Mensagem apagada'}</div>`;
    else if (m.tipo === 'txt') cont = semFundo ? `<div class="mgrande">${esc(TXT.get(m.id))}</div>` : `<div class="mb" ${eu ? `style="background:${corG}"` : ''}>${m.enc && UI.cripto ? `<code>${esc(m.enc.ct.slice(0, 120))}…</code>` : realce(c, TXT.get(m.id) || '')}</div>`;
    else if (m.tipo === 'fig') cont = fig(m.fig, mini ? 96 : 120);
    else if (m.tipo === 'img') cont = mid ? `<img class="mimg" src="${mid}" alt="">` : '<div class="mb">📷 Foto (só na aba em que foi enviada)</div>';
    else if (m.tipo === 'arq') cont = `<a class="mb marq" ${mid ? `href="${mid}" download="${esc(m.nome)}"` : ''} ${eu ? `style="background:${corG}"` : ''}><span class="marqi">📄</span><span><b>${esc(m.nome)}</b><small>${tam(m.tam || 0)}</small></span></a>`;
    else if (m.tipo === 'aud') cont = `<div class="mb maud" ${eu ? `style="background:${corG}"` : ''}>${mid ? `<audio controls src="${mid}"></audio>` : '🎤 Mensagem de voz'}</div>`;
    else if (m.tipo === 'enq') cont = enquete(c, m);
    const rea = Object.entries(m.rea || {}).filter(([, l]) => l.length), nr = rea.reduce((a, [, l]) => a + l.length, 0);
    out += `<div class="mm ${eu ? 'eu' : ''} ${ini ? 'ini' : ''} ${fim ? 'fim' : ''} ${semFundo ? 'sf' : ''}" data-msg="${m.id}">
      ${!eu ? `<span class="mmav">${fim ? av(pes(m.de), 28, false) : ''}</span>` : ''}
      <div class="mmc">${!eu && c.tipo === 'g' && ini ? `<div class="mau">${esc(pes(m.de).nome)}</div>` : ''}${m.enc2 ? '<div class="menc">↪ Encaminhada</div>' : ''}
        ${q ? `<button class="mq" data-irpara="${q.id}" data-cv="${c.id}"><small>${eu ? 'Você respondeu' : prim(pes(m.de).nome) + ' respondeu'} a ${q.de === 'eu' ? 'você' : prim(pes(q.de).nome)}</small><span>${esc(resumoMsg(q)).slice(0, 70)}</span></button>` : ''}
        <div class="mmb" title="${quando(m.t)} ${hora(m.t)}">${cont}${rea.length ? `<button class="mrea" data-reapop="${m.id}">${rea.map(([e]) => e).join('')}${nr > 1 ? ' ' + nr : ''}</button>` : ''}</div>
        ${m.exp ? '<small class="mexp">⏱ temporária</small>' : ''}</div>
      ${m.apagada ? '' : `<div class="mact"><button data-reagirm="${m.id}" title="Reagir">☺</button><button data-responder="${m.id}" data-cv="${c.id}" title="Responder">↩</button><button data-menumsg="${m.id}" title="Mais">${I.dots}</button>
        ${UI.rea === m.id ? `<div class="mreap">${REA.map((e) => `<button data-reagir="${m.id}|${e}">${e}</button>`).join('')}</div>` : ''}
        ${UI.menu === 'm' + m.id ? `<div class="mmenu">${[['encaminhar', '↪ Encaminhar'], ['fixarmsg', (c.fixadas || []).includes(m.id) ? '📌 Desafixar' : '📌 Fixar'], ...(m.tipo === 'txt' ? [['copiar', '📋 Copiar']] : []), ['apagar', '🗑 Remover']].map(([k, n]) => `<button data-acmsg="${m.id}|${k}" ${k === 'apagar' ? 'class="perigo"' : ''}>${n}</button>`).join('')}</div>` : ''}</div>`}
    </div>`;
    if (ultLida && m.id === ultLida.id) out += `<div class="mvisto" title="Visto">${av(outro(c), 14, false)}</div>`;
  });
  if (UI.dig?.c === c.id) out += `<div class="mm ini fim"><span class="mmav">${av(pes(UI.dig.id), 28, false)}</span><div class="mmc"><div class="mb mdig"><i></i><i></i><i></i></div></div></div>`;
  return out;
}
function enquete(c, m) {
  const tot = m.opcoes.reduce((a, o) => a + o.v.length, 0);
  return `<div class="menq"><b>📊 ${esc(m.pergunta)}</b><small>${m.multi ? 'Escolha uma ou mais opções' : 'Escolha uma opção'} · ${tot} voto${tot === 1 ? '' : 's'}</small>
    ${m.opcoes.map((o, i) => { const p = tot ? Math.round(o.v.length / tot * 100) : 0, meu = o.v.includes('eu'); return `<button class="meop ${meu ? 'on' : ''}" data-votar="${m.id}|${i}"><span class="mebar" style="width:${p}%;background:${tema(c)[2]}22"></span><span class="mechk" style="${meu ? `background:${tema(c)[2]};border-color:${tema(c)[2]}` : ''}">${meu ? '✓' : ''}</span><span class="met">${esc(o.t)}</span><span class="mevs">${o.v.slice(0, 3).map((id) => av(pes(id), 18, false)).join('')}</span><b>${o.v.length}</b></button>`; }).join('')}</div>`;
}
function compositor(c, mini) {
  const q = UI.resp[c.id] ? S.msgs.find((x) => x.id === UI.resp[c.id]) : null, cor = tema(c)[2], pick = UI.pick?.c === c.id ? UI.pick.t : null;
  const men = UI.mencao?.c === c.id ? c.membros.filter((x) => x !== 'eu').map(pes).filter((p) => p.nome.toLowerCase().startsWith(UI.mencao.q.toLowerCase())) : [];
  return `${q ? `<div class="mrespq"><span><b>Respondendo a ${q.de === 'eu' ? 'você mesmo' : esc(pes(q.de).nome)}</b>${esc(resumoMsg(q)).slice(0, 90)}</span><button data-semresp="${c.id}">${I.x}</button></div>` : ''}
  ${men.length ? `<div class="mmenpop">${men.slice(0, 6).map((p) => `<button data-mencionar="${c.id}|${esc(p.nome)}">${av(p, 24, false)} ${esc(p.nome)}</button>`).join('')}</div>` : ''}
  ${pick === 'emo' ? `<div class="mpick">${EMO.map((e) => `<button data-emo="${c.id}|${e}">${e}</button>`).join('')}</div>` : ''}
  ${pick === 'fig' ? `<div class="mpick fig">${FIG.map((f) => `<button data-fig="${c.id}|${f[0]}" title="${esc(f[1])}">${fig(f[0], 76)}</button>`).join('')}</div>` : ''}
  ${pick === 'mais' ? `<div class="mmais"><label>📷 Foto ou arquivo<input type="file" data-arq="${c.id}" hidden></label><button data-a="figs" data-cv="${c.id}">🖼️ Figurinhas</button><button data-a="audio" data-cv="${c.id}">🎤 Mensagem de voz</button>${c.tipo === 'g' ? `<button data-a="enquete" data-cv="${c.id}">📊 Enquete</button>` : ''}</div>` : ''}
  <footer class="mcomp" style="--tc:${cor}">${gravando?.c === c.id ? `<button class="mic" data-a="audcancelar" data-cv="${c.id}" title="Cancelar">${I.x}</button><span class="mgrav"><i></i> Gravando <b data-gt>0:00</b></span><button class="mic" data-a="audparar" data-cv="${c.id}" title="Enviar">${I.enviar}</button>`
    : `<button class="mic" data-a="mais" data-cv="${c.id}" title="Mais">${I.mais}</button>${mini ? '' : `<button class="mic" data-a="audio" data-cv="${c.id}" title="Áudio">${I.mic}</button><button class="mic" data-a="figs" data-cv="${c.id}" title="Figurinhas">🖼️</button>`}
    <div class="mcampo"><textarea rows="1" data-txt="${c.id}" placeholder="Aa">${esc(UI.rasc[c.id] || '')}</textarea><button class="mic" data-a="emo" data-cv="${c.id}" title="Emoji">${I.emo}</button></div>
    ${UI.rasc[c.id]?.trim() ? `<button class="mic" data-a="enviar" data-cv="${c.id}" title="Enviar">${I.enviar}</button>` : `<button class="mic mrapido" data-a="rapido" data-cv="${c.id}" title="Enviar ${c.emoji || '👍'}">${c.emoji || '👍'}</button>`}`}</footer>`;
}
function infoConv(c) {
  const o = c.tipo === 'p' ? outro(c) : null, adm = ehAdm(c);
  const midias = visiveis(c.id).filter((m) => (m.tipo === 'img' || m.tipo === 'arq') && !m.apagada);
  const fx = (c.fixadas || []).map((id) => S.msgs.find((m) => m.id === id)).filter((m) => m && !m.apagada);
  const achados = UI.achar ? visiveis(c.id).filter((m) => m.tipo === 'txt' && !m.apagada && (TXT.get(m.id) || '').toLowerCase().includes(UI.achar.toLowerCase())) : [];
  const sec = (k, t, h) => `<details ${UI['ab' + k] !== false ? 'open' : ''} data-sec="${k}"><summary>${t}</summary><div class="mdet">${h}</div></details>`;
  return `<div class="mitopo">${avConv(c, 80)}<h3>${esc(nomeConv(c))}</h3><small>${c.tipo === 'g' ? `${c.membros.length} participantes · criado por ${esc(pes(c.criador).nome)}` : esc(ST[o.status]?.[0] || '') + (o.msg ? ' · ' + esc(o.msg) : '')}</small>
    <div class="mibts"><button data-a="${mudo(c) ? 'reativar' : 'silenciar'}" data-cv="${c.id}"><span>${mudo(c) ? '🔔' : '🔕'}</span>${mudo(c) ? 'Reativar' : 'Silenciar'}</button><button data-a="pesquisar"><span>🔍</span>Pesquisar</button><button data-acconv="${c.id}|fixar"><span>📌</span>${c.fix ? 'Desafixar' : 'Fixar'}</button></div></div>
    ${UI.pesq ? `<div class="mbusca"><input placeholder="Pesquisar na conversa" data-in="achar" value="${esc(UI.achar)}"></div>${UI.achar ? `<div class="machados">${achados.length ? achados.map((m) => `<button data-irpara="${m.id}" data-cv="${c.id}"><b>${m.de === 'eu' ? 'Você' : esc(pes(m.de).nome)}</b> <small>${quando(m.t)}</small><span>${esc(TXT.get(m.id)).slice(0, 80)}</span></button>`).join('') : '<p class="mnada">Nada encontrado.</p>'}</div>` : ''}` : ''}
    ${sec('pers', 'Personalizar chat', `<div class="mtemas">${TEMAS.map((t) => `<button data-tema="${c.id}|${t[0]}" title="${t[1]}" class="${tema(c)[0] === t[0] ? 'on' : ''}" style="background:linear-gradient(135deg,${t[2]},${t[3]})"></button>`).join('')}</div>
      <div class="mrow0">Emoji rápido <span class="memos">${['👍', '❤️', '🔥', '☕', '🚀', '✅', '😂'].map((e) => `<button data-emorap="${c.id}|${e}" class="${(c.emoji || '👍') === e ? 'on' : ''}">${e}</button>`).join('')}</span></div>`)}
    ${fx.length ? sec('fix', `Mensagens fixadas (${fx.length})`, fx.map((m) => `<button class="mfixit" data-irpara="${m.id}" data-cv="${c.id}"><b>${m.de === 'eu' ? 'Você' : esc(pes(m.de).nome)}</b><span>${esc(resumoMsg(m)).slice(0, 80)}</span></button>`).join('')) : ''}
    ${c.tipo === 'g' ? sec('mem', `Participantes (${c.membros.length})`, c.membros.map(pes).map((p) => `<div class="mrow">${av(p, 36)}<span class="mrt"><b>${esc(p.nome)}</b><small>${c.admins.includes(p.id) ? 'Admin' : 'Participante'}</small></span>${adm && p.id !== 'eu' ? `<span class="mrb"><button class="mbtn cinza" data-admin="${c.id}|${p.id}">${c.admins.includes(p.id) ? 'Tirar admin' : 'Admin'}</button><button class="mbtn cinza" data-remover="${c.id}|${p.id}">Remover</button></span>` : ''}</div>`).join('') + (adm ? `<select data-add="${c.id}" class="madd"><option value="">＋ Adicionar pessoas</option>${P.filter((p) => !c.membros.includes(p.id)).map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')}</select>` : '')) : ''}
    ${sec('mid', `Mídia e arquivos (${midias.length})`, midias.length ? `<div class="mmid">${midias.map((m) => m.tipo === 'img' && MEM.get(m.id) ? `<img src="${MEM.get(m.id)}" alt="">` : `<a ${MEM.get(m.id) ? `href="${MEM.get(m.id)}" download="${esc(m.nome)}"` : ''} class="mmidf">📄 ${esc(m.nome)}</a>`).join('')}</div>` : '<p class="mnada">Nada enviado ainda.</p>')}
    ${sec('priv', 'Privacidade e segurança', `<label class="mlab">⏱ Mensagens temporárias<select data-exp="${c.id}" ${c.tipo === 'g' && !adm ? 'disabled' : ''}>${EXP.map(([v, n]) => `<option value="${v}" ${c.exp === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <small class="mnota">${c.tipo === 'p' ? 'Qualquer um dos dois pode mudar.' : adm ? 'Você é admin: vale para todos.' : 'Só os admins do grupo mudam.'}</small>
      <p class="mnota">${avisoSeg(c)}</p>
      <button class="mbtn cinza perigo" data-acconv="${c.id}|apagarconv">🗑 Apagar conversa</button>
      ${c.tipo === 'p' ? `<button class="mbtn cinza" data-a="desfazer" data-cv="${c.id}">Desfazer amizade</button>` : `<button class="mbtn cinza" data-a="sairgrupo" data-cv="${c.id}">Sair do grupo</button>`}`)}`;
}
function perfilModal() {
  const eu = pes('eu');
  modal(`<h2>Meu perfil</h2><div style="text-align:center;margin:8px 0 14px">${av(eu, 96)}<div style="margin-top:10px"><label class="btn s">Trocar foto<input type="file" id="mpfoto" accept="image/*" hidden></label>${eu.foto ? ' <button class="btn s" id="mpsemfoto">Remover</button>' : ''}</div></div>
  <div class="fr"><label class="f">Status<select id="mpst">${Object.entries(ST).map(([k, [n]]) => `<option value="${k}" ${S.eu.status === k ? 'selected' : ''}>${k === 'disponivel' ? 'Disponível' : n}</option>`).join('')}</select></label><label class="f">Recado<input id="mprec" maxlength="60" value="${esc(S.eu.msg)}" placeholder="Ex.: volto às 14h"></label></div>
  <h3>Notificações</h3><label class="row" style="gap:8px"><input type="checkbox" id="mpsom" ${S.som ? 'checked' : ''} style="width:auto"> Som de mensagem nova</label>
  <p class="sm">${'Notification' in window ? (Notification.permission === 'granted' ? '✅ Notificações do navegador ativas.' : Notification.permission === 'denied' ? 'As notificações estão bloqueadas no navegador: libere nas configurações do site.' : '<button class="btn s" id="mpperm">Permitir notificações do navegador</button>') : 'Este navegador não tem notificações.'}</p>
  <div class="foot"><button class="btn p" data-close>Pronto</button></div>`);
  const g = (id) => document.getElementById(id);
  g('mpfoto').onchange = async (e) => { if (e.target.files[0]) { S.eu.foto = await reduzir(e.target.files[0]); salvar(); closeM(); perfilModal(); desenharTudo(); } };
  if (g('mpsemfoto')) g('mpsemfoto').onclick = () => { S.eu.foto = null; salvar(); closeM(); perfilModal(); desenharTudo(); };
  g('mpst').onchange = (e) => { S.eu.status = e.target.value; salvar(); desenharTudo(); };
  g('mprec').onchange = (e) => { S.eu.msg = e.target.value.trim(); salvar(); desenharTudo(); };
  g('mpsom').onchange = (e) => { S.som = e.target.checked; salvar(); };
  if (g('mpperm')) g('mpperm').onclick = () => Notification.requestPermission().then(() => { closeM(); perfilModal(); });
}

/* ---------- janelinhas flutuantes ---------- */
function desenharDock() {
  if (!S || !CTX?.perfil) return;
  let d = document.getElementById('mdock'); if (!d) { d = document.createElement('div'); d.id = 'mdock'; document.body.appendChild(d); }
  const naPagina = CTX.rota === 'chat';
  UI.mini = UI.mini.filter((id) => conv(id) && !conv(id).oculta); UI.minimiz = UI.minimiz.filter((id) => UI.mini.includes(id));
  const ro = guardarRolagem(), foco = document.activeElement?.closest?.('#mdock') ? document.activeElement.dataset.txt : null;
  const abertas = naPagina ? [] : UI.mini.filter((id) => !UI.minimiz.includes(id)), bolas = naPagina ? [] : UI.mini.filter((id) => UI.minimiz.includes(id));
  abertas.forEach(lerConv);
  const n = chatNaoLidas();
  d.innerHTML = `${abertas.map((id) => { const c = conv(id); return `<div class="mwin" data-win="${id}">${cabecalho(c, true)}${fixadas(c)}<div class="mmsgs" data-cv="${id}">${bolhas(c, true)}</div>${compositor(c, true)}</div>`; }).join('')}
    <div class="mpilha">${bolas.map((id) => { const c = conv(id); return `<button class="mbola" data-abrirmini="${id}" title="${esc(nomeConv(c))}">${avConv(c, 48)}${S.nl[id] ? `<em>${S.nl[id]}</em>` : ''}<span data-fecharbola="${id}">✕</span></button>`; }).join('')}
    ${naPagina ? '' : `<button class="mlanc" data-a="lancador" title="Chat">${I.msg}${n ? `<em>${n}</em>` : ''}</button>`}</div>
    ${UI.lanc && !naPagina ? `<div class="mpop"><div class="mpoph"><b>Chats</b><a href="#chat" data-a="vertudo">Ver tudo no Chat</a></div>${S.convs.filter((c) => !c.arq && !c.oculta).map((c) => ({ c, u: ultima(c.id) })).sort((a, b) => (b.c.fix - a.c.fix) || ((b.u?.t || 0) - (a.u?.t || 0))).slice(0, 8).map(({ c, u }) => `<button class="mrow ${S.nl[c.id] ? 'nl' : ''}" data-abrirmini="${c.id}">${avConv(c, 44)}<span class="mrt"><b>${esc(nomeConv(c))}</b><small><span>${esc(resumoMsg(u))}</span>${u ? ' · ' + quando(u.t) : ''}</small></span>${S.nl[c.id] ? '<span class="mrr"><em></em></span>' : ''}</button>`).join('')}</div>` : ''}`;
  restaurarRolagem(ro); if (foco) d.querySelector(`[data-txt="${foco}"]`)?.focus();
}
function abrirMini(cid) {
  if (CTX.rota === 'chat') { UI.conv = cid; UI.amigos = false; return desenharTudo(); }
  UI.mini = [cid, ...UI.mini.filter((x) => x !== cid)].slice(0, 3); UI.minimiz = UI.minimiz.filter((x) => x !== cid);
  const abertas = UI.mini.filter((x) => !UI.minimiz.includes(x)); if (abertas.length > 2) UI.minimiz.push(abertas[abertas.length - 1]);
  UI.lanc = false; desenharDock(); setTimeout(() => document.querySelector(`#mdock [data-txt="${cid}"]`)?.focus(), 30);
}

/* ---------- eventos ---------- */
const dentro = (e) => e.target.closest?.('#chatapp, #mdock');
function cvDe(el) { return el.dataset.cv || el.closest('[data-cv]')?.dataset.cv || el.closest('[data-win]')?.dataset.win || UI.conv; }
async function clique(e) {
  if (!dentro(e)) { if (UI.lanc || UI.menu || UI.pick || UI.rea) { UI.lanc = false; UI.menu = null; UI.pick = null; UI.rea = null; desenharTudo(); } return; }
  if (e.target.closest('label')) return;
  const fb = e.target.closest('[data-fecharbola]'); if (fb) { e.stopPropagation(); UI.mini = UI.mini.filter((x) => x !== fb.dataset.fecharbola); return desenharDock(); }
  const b = e.target.closest('button, [data-conv], a[data-a]'); if (!b) { if (UI.menu || UI.pick || UI.rea) { UI.menu = null; UI.pick = null; UI.rea = null; desenharTudo(); } return; }
  const d = b.dataset, cid = cvDe(b), c = conv(cid);
  if (d.menuconv) { e.stopPropagation(); UI.menu = UI.menu === 'c' + d.menuconv ? null : 'c' + d.menuconv; return desenharPagina(); }
  if (d.acconv) { const [id, k] = d.acconv.split('|'), x = conv(id); UI.menu = null; if (k === 'apagarconv') return apagarConversa(x); acaoConv(x, k); return desenharTudo(); }
  if (d.conv) { UI.conv = d.conv; UI.amigos = false; UI.pesq = false; UI.achar = ''; UI.menu = null; return desenharTudo(); }
  if (d.abrirmini) return abrirMini(d.abrirmini);
  if (d.filtro) { UI.filtro = d.filtro; UI.amigos = false; return desenharPagina(); }
  if (d.aceitar) { S.recebidos = S.recebidos.filter((x) => x !== d.aceitar); S.amigos.push(d.aceitar); salvar(); toast(`Agora vocês são amigos: ${pes(d.aceitar).nome}`); return desenharTudo(); }
  if (d.recusar) { S.recebidos = S.recebidos.filter((x) => x !== d.recusar); salvar(); return desenharTudo(); }
  if (d.adicionar) { const id = d.adicionar; S.enviados.push(id); salvar(); toast('Pedido de amizade enviado.'); desenharTudo();
    return setTimeout(() => { if (!S.enviados.includes(id)) return; S.enviados = S.enviados.filter((x) => x !== id); S.amigos.push(id); salvar(); toast(`🤝 ${pes(id).nome} confirmou seu pedido de amizade.`); if (S.som) som(); desenharTudo(); }, 6000); }
  if (d.conversar) { let x = S.convs.find((k) => k.tipo === 'p' && k.membros.includes(d.conversar)); if (!x) { x = { id: nid(), tipo: 'p', membros: ['eu', d.conversar], exp: 0, criada: agora(), fix: false, arq: false, mudo: 0, tema: 'coral', emoji: '👍', fixadas: [] }; S.convs.push(x); } x.oculta = false; salvar(); UI.amigos = false; UI.busca = ''; return abrirMini(x.id); }
  if (d.emo) { const [id, em] = d.emo.split('|'); UI.rasc[id] = (UI.rasc[id] || '') + em; return desenharTudo(); }
  if (d.fig) { const [id, f] = d.fig.split('|'); UI.pick = null; const r = UI.resp[id]; delete UI.resp[id]; return enviar(id, 'eu', { tipo: 'fig', fig: f, resp: r }); }
  if (d.responder) { UI.resp[cid] = d.responder; desenharTudo(); return document.querySelector(`[data-txt="${cid}"]`)?.focus(); }
  if (d.semresp) { delete UI.resp[d.semresp]; return desenharTudo(); }
  if (d.reagirm) { e.stopPropagation(); UI.rea = UI.rea === d.reagirm ? null : d.reagirm; UI.menu = null; return desenharTudo(); }
  if (d.menumsg) { e.stopPropagation(); UI.menu = UI.menu === 'm' + d.menumsg ? null : 'm' + d.menumsg; UI.rea = null; return desenharTudo(); }
  if (d.reagir) { const [id, em] = d.reagir.split('|'), m = S.msgs.find((x) => x.id === id); if (m) { Object.keys(m.rea).forEach((k) => { if (k !== em) m.rea[k] = m.rea[k].filter((x) => x !== 'eu'); }); const l = (m.rea[em] ||= []); m.rea[em] = l.includes('eu') ? l.filter((x) => x !== 'eu') : [...l, 'eu']; salvar(); } UI.rea = null; return desenharTudo(); }
  if (d.reapop) { const m = S.msgs.find((x) => x.id === d.reapop); return modal(`<h2>Reações</h2>${Object.entries(m.rea).filter(([, l]) => l.length).map(([em, l]) => l.map((id) => `<div class="mrow">${av(pes(id), 36, false)}<span class="mrt"><b>${esc(pes(id).nome)}</b></span><span style="font-size:22px">${em}</span></div>`).join('')).join('')}<div class="foot"><button class="btn" data-close>Fechar</button></div>`); }
  if (d.acmsg) { const [id, k] = d.acmsg.split('|'); UI.menu = null; return acaoMsg(c, S.msgs.find((x) => x.id === id), k); }
  if (d.irpara) { if (CTX.rota !== 'chat') { UI.conv = cid; UI.foco = d.irpara; location.hash = '#chat'; return; } UI.foco = d.irpara; return desenharTudo(); }
  if (d.votar) { const [id, i] = d.votar.split('|'), m = S.msgs.find((x) => x.id === id); if (m) { if (!m.multi) m.opcoes.forEach((o, j) => { if (j !== +i) o.v = o.v.filter((x) => x !== 'eu'); }); const o = m.opcoes[+i]; o.v = o.v.includes('eu') ? o.v.filter((x) => x !== 'eu') : [...o.v, 'eu']; salvar(); } return desenharTudo(); }
  if (d.mencionar) { const [id, nome] = d.mencionar.split('|'); UI.rasc[id] = (UI.rasc[id] || '').replace(/@[^@\s]*$/, '@' + nome + ' '); UI.mencao = null; desenharTudo(); return document.querySelector(`[data-txt="${id}"]`)?.focus(); }
  if (d.tema) { const [id, t] = d.tema.split('|'), x = conv(id); x.tema = t; sis(id, `Você mudou o tema para ${TEMAS.find((k) => k[0] === t)[1]}`); return desenharTudo(); }
  if (d.emorap) { const [id, em] = d.emorap.split('|'), x = conv(id); x.emoji = em; sis(id, `Você definiu o emoji rápido como ${em}`); return desenharTudo(); }
  if (d.admin) { const [id, p] = d.admin.split('|'), x = conv(id); x.admins = x.admins.includes(p) ? x.admins.filter((k) => k !== p) : [...x.admins, p]; sis(id, x.admins.includes(p) ? `Você tornou ${pes(p).nome} admin do grupo` : `${pes(p).nome} não é mais admin`); return desenharTudo(); }
  if (d.remover) { const [id, p] = d.remover.split('|'), x = conv(id); x.membros = x.membros.filter((k) => k !== p); x.admins = x.admins.filter((k) => k !== p); sis(id, `Você removeu ${pes(p).nome} do grupo`); return desenharTudo(); }
  if (d.ligar) return ligar(c, d.ligar);
  switch (d.a) {
    case 'enviar': return mandarTexto(cid);
    case 'rapido': { const r = UI.resp[cid]; delete UI.resp[cid]; return enviar(cid, 'eu', { tipo: 'txt', texto: c.emoji || '👍', resp: r }); }
    case 'emo': case 'figs': case 'mais': { const t = d.a === 'figs' ? 'fig' : d.a; e.stopPropagation(); UI.pick = UI.pick?.c === cid && UI.pick.t === t ? null : { c: cid, t }; return desenharTudo(); }
    case 'info': UI.painel = !UI.painel; return desenharPagina();
    case 'voltar': UI.conv = null; UI.painel = false; return desenharTudo();
    case 'amigos': UI.amigos = !UI.amigos; return desenharPagina();
    case 'perfil': return perfilModal();
    case 'novogrupo': return novoGrupo();
    case 'cripto': UI.cripto = !UI.cripto; return desenharTudo();
    case 'pesquisar': UI.pesq = !UI.pesq; UI.achar = ''; desenharPagina(); return document.querySelector('[data-in="achar"]')?.focus();
    case 'silenciar': return silenciar(c);
    case 'reativar': c.mudo = 0; salvar(); selo(); return desenharTudo();
    case 'enquete': UI.pick = null; return novaEnquete(c);
    case 'audio': UI.pick = null; return gravar(cid);
    case 'audparar': return pararGravacao(true);
    case 'audcancelar': return pararGravacao(false);
    case 'lancador': e.stopPropagation(); UI.lanc = !UI.lanc; return desenharDock();
    case 'vertudo': UI.lanc = false; return;
    case 'expandir': UI.mini = UI.mini.filter((x) => x !== cid); UI.conv = cid; location.hash = '#chat'; return;
    case 'minimizar': UI.minimiz.push(cid); return desenharDock();
    case 'fecharmini': UI.mini = UI.mini.filter((x) => x !== cid); return desenharDock();
    case 'desfazer': return desfazerAmizade(c);
    case 'sairgrupo': return sairGrupo(c);
  }
}
function acaoConv(c, k) {
  if (k === 'fixar') c.fix = !c.fix;
  if (k === 'arquivar') { c.arq = !c.arq; toast(c.arq ? 'Conversa arquivada. Volta sozinha quando chegar mensagem nova.' : 'Conversa desarquivada.'); if (c.arq && UI.conv === c.id) UI.conv = null; }
  if (k === 'naolida') { if (S.nl[c.id]) lerConv(c.id); else { S.nl[c.id] = 1; if (UI.conv === c.id) UI.conv = null; } }
  if (k.startsWith('mudo')) c.mudo = k === 'mudosempre' ? -1 : agora() + (k === 'mudo1' ? 36e5 : 288e5);
  if (k === 'reativar') c.mudo = 0;
  salvar(); selo();
}
// confirmação obrigatória: conversa com setor administrativo apagada não volta; entre agentes fica no cofre de segurança
function confirmar(titulo, texto, botao, ok) {
  modal(`<h2>${titulo}</h2><p>${texto}</p><div class="foot"><button class="btn" data-close>Cancelar</button><button class="btn d" id="mconf">${botao}</button></div>`);
  document.getElementById('mconf').onclick = () => { closeM(); ok(); desenharTudo(); };
}
const textoApagar = (c, oQue) => c.tipo === 'g' ? `${oQue} só para você. O grupo continua e, por ser grupo de trabalho, a gestão pode auditar as mensagens.`
  : recuperavel(c) ? `${oQue} para você. <b>Por segurança, conversas entre agentes ficam guardadas</b> e podem ser recuperadas pela empresa em caso de suspeita de vazamento de dados ou alerta específico.`
  : `<b>Isso não pode ser desfeito.</b> ${oQue} definitivamente e não poderá ser recuperada por ninguém, nem pela empresa.`;
function apagarConversa(c) {
  confirmar('Apagar a conversa?', `Tem certeza que quer apagar a conversa com <b>${esc(nomeConv(c))}</b>? ${textoApagar(c, 'A conversa será apagada')}`, 'Apagar conversa', () => {
    const ms = S.msgs.filter((m) => m.c === c.id);
    if (c.tipo === 'g') ms.forEach((m) => { (m.ocultos ||= []).push('eu'); });
    else { guardar(c, ms); S.msgs = S.msgs.filter((m) => m.c !== c.id); ms.forEach((m) => { TXT.delete(m.id); MEM.delete(m.id); }); }
    c.oculta = true; c.fixadas = []; delete S.nl[c.id]; if (UI.conv === c.id) { UI.conv = null; UI.painel = false; } salvar(); selo(); toast('Conversa apagada.');
  });
}
function desfazerAmizade(c) {
  const o = outro(c);
  confirmar('Desfazer amizade?', `Você e <b>${esc(o.nome)}</b> deixam de ser amigos e a conversa é apagada. ${textoApagar(c, 'A conversa será apagada')}`, 'Desfazer amizade', () => {
    const ms = S.msgs.filter((m) => m.c === c.id); guardar(c, ms);
    S.amigos = S.amigos.filter((x) => x !== o.id); S.convs = S.convs.filter((x) => x.id !== c.id); S.msgs = S.msgs.filter((m) => m.c !== c.id); UI.conv = null; UI.painel = false; salvar(); selo();
  });
}
function sairGrupo(c) { confirmar('Sair do grupo?', `Você sai de <b>${esc(c.nome)}</b> e deixa de receber as mensagens.`, 'Sair do grupo', () => { S.convs = S.convs.filter((x) => x.id !== c.id); UI.conv = null; UI.painel = false; salvar(); selo(); toast('Você saiu do grupo.'); }); }
function silenciar(c) {
  modal(`<h2>Silenciar "${esc(nomeConv(c))}"</h2><p class="sm mut">Você não recebe som nem notificação. Menções a você (@) ainda avisam.</p><div class="mlistaop">${[['mudo1', 'Por 1 hora'], ['mudo8', 'Por 8 horas'], ['mudosempre', 'Até eu reativar']].map(([k, n]) => `<button class="btn" data-k="${k}">${n}</button>`).join('')}</div><div class="foot"><button class="btn" data-close>Cancelar</button></div>`);
  document.querySelectorAll('.mlistaop [data-k]').forEach((b) => { b.onclick = () => { acaoConv(c, b.dataset.k); closeM(); desenharTudo(); }; });
}
function acaoMsg(c, m, k) {
  if (!m) return;
  if (k === 'copiar') { navigator.clipboard?.writeText(TXT.get(m.id) || ''); return toast('Copiado.'); }
  if (k === 'fixarmsg') { c.fixadas ||= []; const ja = c.fixadas.includes(m.id); c.fixadas = ja ? c.fixadas.filter((x) => x !== m.id) : [...c.fixadas, m.id]; sis(c.id, ja ? 'Você desafixou uma mensagem' : 'Você fixou uma mensagem'); return desenharTudo(); }
  if (k === 'apagar') {
    const aviso = c.tipo === 'g' ? 'O grupo é de trabalho: a gestão pode auditar.' : recuperavel(c) ? 'Por segurança, mensagens entre agentes ficam guardadas e podem ser recuperadas pela empresa em caso de suspeita de vazamento de dados.' : '<b>Não pode ser desfeito</b>: a mensagem apagada não poderá ser recuperada por ninguém.';
    modal(`<h2>Remover mensagem?</h2><p class="sm">${m.de === 'eu' ? '"Para todos" apaga para todo mundo da conversa. "Para você" some só da sua tela.' : 'Some só da sua tela.'}</p><p class="sm mut">${aviso}</p><div class="mlistaop">${m.de === 'eu' ? '<button class="btn d" id="aptodos">Remover para todos</button>' : ''}<button class="btn" id="apmim">Remover para você</button></div><div class="foot"><button class="btn" data-close>Cancelar</button></div>`);
    document.getElementById('apmim').onclick = () => { guardar(c, [m]); (m.ocultos ||= []).push('eu'); salvar(); closeM(); desenharTudo(); };
    const at = document.getElementById('aptodos'); if (at) at.onclick = () => { guardar(c, [m]); m.apagada = true; delete m.enc; TXT.delete(m.id); MEM.delete(m.id); m.tipo = 'txt'; salvar(); closeM(); desenharTudo(); };
    return;
  }
  if (k === 'encaminhar') {
    modal(`<h2>Encaminhar</h2><div class="mfw">${S.convs.filter((x) => !x.arq && !x.oculta).map((x) => `<label class="mrow">${avConv(x, 40)}<span class="mrt"><b>${esc(nomeConv(x))}</b></span><input type="checkbox" value="${x.id}" style="width:auto"></label>`).join('')}</div><div class="foot"><button class="btn" data-close>Cancelar</button><button class="btn p" id="mfwok">Enviar</button></div>`, true);
    document.getElementById('mfwok').onclick = async () => {
      const ids = [...document.querySelectorAll('.mfw input:checked')].map((x) => x.value); if (!ids.length) return toast('Escolha pelo menos uma conversa.');
      closeM(); for (const id of ids) { const novo = await enviar(id, 'eu', { tipo: m.tipo, texto: m.tipo === 'txt' ? TXT.get(m.id) : undefined, fig: m.fig, nome: m.nome, tam: m.tam, pergunta: m.pergunta, multi: m.multi, opcoes: m.opcoes ? m.opcoes.map((o) => ({ t: o.t, v: [] })) : undefined, enc2: true }); if (MEM.get(m.id)) MEM.set(novo.id, MEM.get(m.id)); }
      toast(`Encaminhada para ${ids.length} conversa${ids.length > 1 ? 's' : ''}.`); desenharTudo();
    };
  }
}
function tecla(e) {
  const t = e.target; if (!t.dataset?.txt) return;
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (UI.mencao?.c === t.dataset.txt) { const b = document.querySelector('.mmenpop button'); if (b) return b.click(); } mandarTexto(t.dataset.txt); }
  if (e.key === 'Escape') { UI.mencao = null; UI.pick = null; desenharTudo(); }
}
function digitou(e) {
  const t = e.target;
  if (t.dataset?.in === 'busca' || t.dataset?.in === 'achar') { const k = t.dataset.in; UI[k] = t.value; desenharPagina(); const i = document.querySelector(`[data-in="${k}"]`); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } return; }
  if (!t.dataset?.txt) return;
  const id = t.dataset.txt, antes = !!(UI.rasc[id] || '').trim(); UI.rasc[id] = t.value;
  t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 120) + 'px';
  const c = conv(id), mm = c?.tipo === 'g' ? t.value.slice(0, t.selectionStart).match(/@([^@\s]*)$/) : null;
  const antMen = JSON.stringify(UI.mencao); UI.mencao = mm ? { c: id, q: mm[1] } : null;
  if (antes !== !!t.value.trim() || antMen !== JSON.stringify(UI.mencao)) { const pos = t.selectionStart, onde = t.closest('#mdock') ? '#mdock' : '#chatapp'; desenharTudo(); const n = document.querySelector(`${onde} [data-txt="${id}"]`); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }
}
async function mudou(e) {
  const t = e.target; if (!dentro(e)) return;
  if (t.dataset.arq && t.files[0]) {
    const f = t.files[0], cid = t.dataset.arq; if (f.size > 25 * 1048576) return toast('Arquivo acima de 25 MB.');
    UI.pick = null; const r = UI.resp[cid]; delete UI.resp[cid];
    const url = URL.createObjectURL(f), m = await enviar(cid, 'eu', { tipo: f.type.startsWith('image/') ? 'img' : 'arq', nome: f.name, tam: f.size, resp: r }); MEM.set(m.id, url); desenharTudo();
  }
  if (t.dataset.exp) { const c = conv(t.dataset.exp); c.exp = +t.value; sis(c.id, c.exp ? `Você ativou as mensagens temporárias: ${expNome(c.exp)}` : 'Você desativou as mensagens temporárias'); desenharTudo(); }
  if (t.dataset.add && t.value) { const c = conv(t.dataset.add); c.membros.push(t.value); sis(c.id, `Você adicionou ${pes(t.value).nome} ao grupo`); desenharTudo(); }
}
async function mandarTexto(cid) {
  const v = (UI.rasc[cid] || '').trim(); if (!v) return;
  UI.rasc[cid] = ''; UI.pick = null; UI.mencao = null; const r = UI.resp[cid]; delete UI.resp[cid];
  const c = conv(cid), mencoes = c.tipo === 'g' ? c.membros.filter((id) => id !== 'eu' && v.includes('@' + pes(id).nome)) : [];
  await enviar(cid, 'eu', { tipo: 'txt', texto: v, resp: r, mencoes });
  document.querySelector(`[data-txt="${cid}"]`)?.focus();
}
function novoGrupo() {
  if (!ehGestao()) return toast('Só a gestão cria grupos.');
  modal(`<h2>Novo grupo</h2><form class="form" id="fng"><label class="f">Nome do grupo<input id="ngn" required maxlength="40" placeholder="Ex.: Titanium · operação"></label>
  <label class="f">Mensagens temporárias<select id="nge">${EXP.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label>
  <div class="f"><span>Participantes</span><input id="ngb" placeholder="Buscar pessoa" style="margin-top:6px"><div class="mfw" id="ngl">${P.map((p) => `<label class="mrow" data-n="${esc(p.nome.toLowerCase())}">${av(p, 36, false)}<span class="mrt"><b>${esc(p.nome)}</b><small>${esc(p.papel)}</small></span><input type="checkbox" value="${p.id}" style="width:auto"></label>`).join('')}</div></div>
  <p class="sm mut">🔎 Todo grupo é de trabalho e pode ser auditado pela gestão. Os participantes veem esse aviso.</p>
  <div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Criar grupo</button></div></form>`, true);
  document.getElementById('ngb').oninput = (e) => document.querySelectorAll('#ngl [data-n]').forEach((l) => { l.style.display = l.dataset.n.includes(e.target.value.toLowerCase()) ? '' : 'none'; });
  document.getElementById('fng').onsubmit = (ev) => {
    ev.preventDefault(); const ms = [...document.querySelectorAll('#ngl input:checked')].map((x) => x.value); if (!ms.length) return toast('Escolha pelo menos uma pessoa.');
    const c = { id: nid(), tipo: 'g', nome: document.getElementById('ngn').value.trim(), membros: ['eu', ...ms], admins: ['eu'], criador: 'eu', exp: +document.getElementById('nge').value, criada: agora(), fix: false, arq: false, mudo: 0, tema: 'coral', emoji: '👍', fixadas: [] };
    S.convs.push(c); sis(c.id, 'Você criou o grupo. Grupo de trabalho: a gestão pode auditar as mensagens.'); if (c.exp) sis(c.id, `Mensagens temporárias: ${expNome(c.exp)}`);
    closeM(); abrirMini(c.id);
  };
}
function novaEnquete(c) {
  modal(`<h2>Criar enquete</h2><form class="form" id="fen"><label class="f">Pergunta<input id="enp" required maxlength="120" placeholder="Faça uma pergunta"></label>
  <div class="f"><span>Opções</span><div id="eno">${[1, 2].map(() => '<input class="eno" maxlength="60" placeholder="Opção" style="margin-top:6px">').join('')}</div><button type="button" class="btn s" id="enmais" style="margin-top:6px">＋ Adicionar opção</button></div>
  <label class="row" style="gap:8px"><input type="checkbox" id="enmulti" style="width:auto"> Permitir mais de uma resposta</label>
  <div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Criar enquete</button></div></form>`);
  document.getElementById('enmais').onclick = () => { const o = document.getElementById('eno'); if (o.children.length < 8) o.insertAdjacentHTML('beforeend', '<input class="eno" maxlength="60" placeholder="Opção" style="margin-top:6px">'); };
  document.getElementById('fen').onsubmit = (ev) => {
    ev.preventDefault(); const ops = [...document.querySelectorAll('.eno')].map((x) => x.value.trim()).filter(Boolean); if (ops.length < 2) return toast('Coloque pelo menos 2 opções.');
    closeM(); enviar(c.id, 'eu', { tipo: 'enq', pergunta: document.getElementById('enp').value.trim(), multi: document.getElementById('enmulti').checked, opcoes: ops.map((t) => ({ t, v: [] })) });
  };
}
function reduzir(f) { return new Promise((ok) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'), s = 160, r = Math.min(i.width, i.height); c.width = c.height = s; c.getContext('2d').drawImage(i, (i.width - r) / 2, (i.height - r) / 2, r, r, 0, 0, s, s); ok(c.toDataURL('image/jpeg', 0.8)); }; i.src = URL.createObjectURL(f); }); }

/* ---------- áudio ---------- */
async function gravar(cid) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast('Este navegador não grava áudio.');
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: true }), rec = new MediaRecorder(st), partes = [];
    rec.ondataavailable = (e) => partes.push(e.data);
    gravando = { c: cid, rec, st, partes, ini: agora(), tm: setInterval(() => { if (!gravando) return; const s = Math.floor((agora() - gravando.ini) / 1000); document.querySelectorAll('[data-gt]').forEach((el) => { el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }); }, 500) };
    rec.start(); desenharTudo();
  } catch { toast('Sem permissão para usar o microfone.'); }
}
function pararGravacao(env) {
  const g = gravando; if (!g) return; gravando = null; clearInterval(g.tm);
  g.rec.onstop = async () => { g.st.getTracks().forEach((t) => t.stop()); if (env && g.partes.length) { const url = URL.createObjectURL(new Blob(g.partes, { type: g.rec.mimeType })), r = UI.resp[g.c]; delete UI.resp[g.c]; const m = await enviar(g.c, 'eu', { tipo: 'aud', resp: r }); MEM.set(m.id, url); } desenharTudo(); };
  g.rec.stop();
}

/* ---------- chamadas de voz e vídeo (as outras pessoas são simuladas) ---------- */
async function ligar(c, tipo) {
  if (!c) return; if (chamada) return toast('Já existe uma chamada em andamento.');
  const ps = c.membros.filter((x) => x !== 'eu');
  chamada = { c, tipo, ps, con: {}, ini: null, mic: true, cam: tipo === 'video', st: null, antes: S.eu.status };
  S.eu.status = 'ligacao'; salvar();
  const ov = document.createElement('div'); ov.id = 'mcall'; ov.className = 'mcall'; ov.style.setProperty('--g', grad(c)); document.body.appendChild(ov);
  try { chamada.st = await navigator.mediaDevices.getUserMedia({ audio: true, video: tipo === 'video' }); } catch { toast(tipo === 'video' ? 'Sem acesso à câmera/microfone: a chamada segue sem sua imagem.' : 'Sem acesso ao microfone.'); }
  ps.forEach((p, i) => setTimeout(() => { if (!chamada) return; chamada.con[p] = true; if (!chamada.ini) chamada.ini = agora(); telaChamada(); }, 2200 + i * 900));
  chamada.tm = setInterval(() => { if (!chamada) return; chamada.fala = ps[Math.floor(Math.random() * ps.length)]; telaChamada(); }, 1400);
  ov.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || !chamada) return;
    if (b.dataset.cc === 'mic') { chamada.mic = !chamada.mic; chamada.st?.getAudioTracks().forEach((t) => { t.enabled = chamada.mic; }); }
    if (b.dataset.cc === 'cam') { chamada.cam = !chamada.cam; chamada.st?.getVideoTracks().forEach((t) => { t.enabled = chamada.cam; }); }
    if (b.dataset.cc === 'fim') return encerrar();
    telaChamada(); });
  ov.addEventListener('change', (e) => { if (e.target.id === 'mcadd' && e.target.value) { const id = e.target.value; chamada.ps.push(id); setTimeout(() => { if (chamada) { chamada.con[id] = true; telaChamada(); } }, 1500); telaChamada(); } });
  telaChamada();
}
function telaChamada() {
  const ov = document.getElementById('mcall'); if (!ov || !chamada) return;
  const k = chamada, dur = k.ini ? Math.floor((agora() - k.ini) / 1000) : 0, tt = k.ini ? `${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, '0')}` : 'Chamando…';
  const fora = S.amigos.filter((x) => !k.ps.includes(x));
  const tiles = k.ps.map((id) => `<div class="mct ${k.fala === id && k.con[id] ? 'fala' : ''} ${k.con[id] ? '' : 'esp'}">${av(pes(id), k.ps.length > 2 ? 72 : 110, false)}<b>${esc(pes(id).nome)}</b><small>${k.con[id] ? (k.tipo === 'video' ? 'câmera desligada (simulado)' : 'conectado') : 'chamando…'}</small></div>`).join('');
  if (ov.dataset.n !== String(k.ps.length)) {
    ov.dataset.n = String(k.ps.length);
    ov.innerHTML = `<div class="mctop"><b>${esc(nomeConv(k.c))}</b><span data-tt>${tt}</span><small>${k.tipo === 'video' ? 'Chamada de vídeo' : 'Ligação de voz'} · 🔒 criptografada · demonstração</small></div>
    <div class="mcgrid" data-grid>${tiles}</div>
    <div class="mcme">${k.tipo === 'video' && k.st?.getVideoTracks().length ? '<video autoplay muted playsinline></video>' : av(pes('eu'), 56, false)}<small>Você</small></div>
    <div class="mcbar"><button data-cc="mic" title="Microfone">🎙️</button>${k.tipo === 'video' ? '<button data-cc="cam" title="Câmera">📷</button>' : ''}
    ${fora.length ? `<label class="mcadd" title="Adicionar pessoa">➕<select id="mcadd"><option value="">Adicionar</option>${fora.map((id) => `<option value="${id}">${esc(pes(id).nome)}</option>`).join('')}</select></label>` : ''}<button data-cc="fim" class="fim" title="Encerrar">📵</button></div>`;
    const vv = ov.querySelector('video'); if (vv && k.st) vv.srcObject = k.st;
  } else { ov.querySelector('[data-grid]').innerHTML = tiles; ov.querySelector('[data-tt]').textContent = tt; }
  ov.querySelectorAll('[data-cc]').forEach((b) => { b.classList.toggle('off', (b.dataset.cc === 'mic' && !k.mic) || (b.dataset.cc === 'cam' && !k.cam)); if (b.dataset.cc === 'mic') b.textContent = k.mic ? '🎙️' : '🔇'; if (b.dataset.cc === 'cam') b.textContent = k.cam ? '📷' : '🚫'; });
}
function encerrar() {
  const k = chamada; if (!k) return; chamada = null; clearInterval(k.tm);
  k.st?.getTracks().forEach((t) => t.stop()); document.getElementById('mcall')?.remove();
  S.eu.status = k.antes === 'ligacao' ? 'disponivel' : k.antes;
  const dur = k.ini ? Math.floor((agora() - k.ini) / 1000) : 0;
  S.msgs.push({ id: nid(), c: k.c.id, de: 'eu', t: agora(), tipo: 'cham', _s: `${k.tipo === 'video' ? 'Chamada de vídeo' : 'Ligação de voz'}${k.ps.length > 1 ? ' em grupo' : ''} · ${dur ? `${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, '0')}` : 'não atendida'}` });
  salvar(); desenharTudo();
}
