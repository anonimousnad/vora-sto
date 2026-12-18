/* Chat estilo Messenger. Fora da demonstração usa o servidor (chatsrv.js); na demonstração, tudo local e simulado.
   Tela própria + janelinhas flutuantes em qualquer tela; amigos; conversas privadas cifradas (AES-256-GCM);
   grupos criados pela gestão; fixar/arquivar/silenciar/apagar conversas; responder, reagir, encaminhar, fixar,
   buscar e apagar mensagens; emojis, figurinhas, fotos, arquivos, áudio, enquetes e menções (@); mensagens temporárias;
   tema por conversa; chamadas de voz e vídeo; notificações (número, som, aviso e navegador).
   Na demonstração as outras pessoas são simuladas e tudo fica nesta aba. */
import { sb } from '../sb.js';
import { demoAtivo } from '../demo.js';
import * as SV from './chatsrv.js';
import * as LIG from './chatlig.js';
import { esc, toast, modal, closeM } from '../ui.js';

const K = 'sto.demo.chat2';
const GEST = ['admin', 'lider', 'diretoria', 'suporte'];          // criam grupos
const P1 = ['lider', 'diretoria'], P2 = ['Head', 'Diretoria'];
const EXP = [[0, 'Desligado'], [60e3, '1 minuto (teste)'], [864e5, '24 horas'], [1728e5, '48 horas']];
const ST = { disponivel: ['Ativo agora', '#31A24C'], ocupado: ['Ocupado', '#E0A100'], ligacao: ['Em ligação', '#E41E3F'], ausente: ['Ausente', '#9A97A3'] };
const TEMAS = [['coral', 'Coral VORA', '#FF5A3C', '#FF8A5B'], ['azul', 'Azul', '#0A7CFF', '#A033FF'], ['verde', 'Verde', '#0FA968', '#43C59E'], ['roxo', 'Roxo', '#7B2FF7', '#F107A3'], ['grafite', 'Grafite', '#2A2A35', '#55556A'], ['sol', 'Pôr do sol', '#FF7A00', '#FFB800']];
const EMO = '😀 😂 🤣 😊 😍 🥰 😘 😎 🤩 🥳 🤔 🙄 😅 😢 😭 😡 😴 🤯 👍 👎 👏 🙌 🙏 💪 🤝 👀 🔥 ✨ 🎉 ✅ ❌ ⭐ 💯 💰 📞 ☕ 🚀 ❤️ 💔 🎯'.split(' ');
const REA = ['❤️', '😂', '😮', '😢', '😡', '👍'];
const FIG = [['meta', 'Bateu a meta!', '#FF5A3C', '🎯'], ['bora', 'Bora, time!', '#2A2A35', '🚀'], ['cafe', 'Pausa pro café', '#8B5E3C', '☕'], ['top', 'Top demais', '#0FA968', '🔥'], ['ligo', 'Te ligo já', '#0A7CFF', '📞'], ['valeu', 'Valeu!', '#7B2FF7', '🤝'], ['foco', 'Foco total', '#111116', '🧠'], ['fechou', 'Fechou!', '#E0A100', '🏆']];
const RESP = ['Combinado!', 'Perfeito, já vejo isso.', 'Boa! 👏', 'Pode deixar comigo.', 'Agora não consigo, te chamo em 10 min.', 'Hahaha 😂', 'Fechado ✅', 'Vou ver com o cliente e te falo.', 'Show, obrigado!', 'Te ligo já já 📞'];
const CORES = ['#FF5A3C', '#2A2A35', '#0A7CFF', '#0FA968', '#7B2FF7', '#E0A100', '#8B5E3C', '#E41E3F'];

let PIP = null, PIPC = null, pipPendente = false, pipAberta = false;
const PIP_BOLA = [132, 148], PIP_JANELA = [380, 600];
let S = null, CTX = null, KEY = null, P = [], pronto = null, gravando = null, chamada = null;
const TXT = new Map(), MEM = new Map();
const UI = { cheio: false, conv: null, filtro: 'tudo', busca: '', painel: false, amigos: false, mini: [], minimiz: [], lanc: false, pick: null, resp: {}, rea: null, menu: null, rasc: {}, dig: null, cripto: false, achar: '', pesq: false, foco: null, mencao: null };
const agora = () => Date.now();
const nid = () => Math.random().toString(36).slice(2, 10);
const REAL = !demoAtivo();
const salvar = () => { if (REAL) return; try { sessionStorage.setItem(K, JSON.stringify(S)); } catch { /* cheio: segue em memória */ } };
const pes = (id) => (id === 'eu' ? { id: 'eu', nome: 'Você', status: S.eu.status, msg: S.eu.msg, foto: S.eu.foto } : P.find((x) => x.id === id) || { id, nome: 'Alguém', status: 'ausente' });
const conv = (id) => S.convs.find((c) => c.id === id);
const outro = (c) => pes(c.membros.find((m) => m !== 'eu'));
const nomeConv = (c) => (c.tipo === 'g' ? c.nome : outro(c).nome);
const prim = (n) => String(n).split(' ')[0];
const ehGestao = () => GEST.includes(CTX?.perfil?.perfil);
const ehAdm = (c) => c.tipo === 'g' && c.admins.includes('eu');
const p1 = (id) => (id === 'eu' ? P1.includes(CTX?.perfil?.perfil) : P2.includes(pes(id).papel));
const hc = (c) => c.tipo === 'p' && c.membros.every((id) => !p1(id));
const hora = (t) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const quando = (t) => { const d = new Date(t), h = new Date(); if (d.toDateString() === h.toDateString()) return hora(t); const m = Math.round((h - d) / 864e5); return m < 7 ? ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][d.getDay()] : d.toLocaleDateString('pt-BR'); };
const tam = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const expNome = (v) => (EXP.find((x) => x[0] === v) || EXP[0])[1];
const tema = (c) => TEMAS.find((t) => t[0] === (c?.tema || 'coral')) || TEMAS[0];
const grad = (c) => `linear-gradient(135deg,${tema(c)[2]},${tema(c)[3]})`;
const mudo = (c) => c.mudo && (c.mudo === -1 || c.mudo > agora());
const avisoSeg = () => ico('cadeado', 14) + ' Mensagens cifradas.';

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
const fig = (id, s = 120) => { if (String(id).startsWith('u:')) { const u = (S.figs || []).find((x) => x.id === id) || (S.figsVistas || {})[id]; return u ? `<img class="mfigimg" src="${u.url || u}" width="${s}" height="${s}" alt="Figurinha">` : `<span class="mb">Figurinha</span>`; } const f = FIG.find((x) => x[0] === id) || FIG[0]; return `<svg class="mfig" viewBox="0 0 120 120" width="${s}" height="${s}" aria-label="${esc(f[1])}"><rect x="6" y="6" width="108" height="108" rx="28" fill="${f[2]}" transform="rotate(-4 60 60)"/><text x="60" y="64" font-size="46" text-anchor="middle">${f[3]}</text><text x="60" y="98" font-size="13" font-weight="700" fill="#fff" text-anchor="middle" font-family="system-ui">${esc(f[1])}</text></svg>`; };
// ícones de traço (mesma linguagem visual do sistema), nada de emoji na interface
const PATHS = {
  fone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  video: '<rect x="2" y="6" width="14" height="12" rx="3"/><path d="m16 10 6-3.5v11L16 14"/>',
  videoOff: '<path d="M10.7 6H13a3 3 0 0 1 3 3v2.3l6-4.8v11"/><path d="M16 16a3 3 0 0 1-3 2H5a3 3 0 0 1-3-3V9a3 3 0 0 1 2-2.8"/><path d="m2 2 20 20"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v4"/>',
  micOff: '<path d="M15 9.3V5a3 3 0 0 0-5.7-1.3"/><path d="M9 9v1a3 3 0 0 0 5.1 2.1"/><path d="M19 10a7 7 0 0 1-1.1 3.8M5 10a7 7 0 0 0 11.2 5.6"/><path d="M12 17v4"/><path d="m2 2 20 20"/>',
  desligar: '<path d="M3 15.5c5-4.7 13-4.7 18 0l-2.3 2.6-3.6-1.4v-2.6a12 12 0 0 0-6.2 0v2.6l-3.6 1.4z"/>',
  addPessoa: '<circle cx="9" cy="8" r="4"/><path d="M2 21v-1a7 7 0 0 1 11-5.7"/><path d="M19 14v6M16 17h6"/>',
  info: '<circle cx="12" cy="12" r="9.5"/><path d="M12 11v6"/><path d="M12 7.5h.01" stroke-width="2.6"/>',
  mais: '<circle cx="12" cy="12" r="9.5"/><path d="M12 8v8M8 12h8"/>',
  emo: '<circle cx="12" cy="12" r="9.5"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><path d="M9 9.5h.01M15 9.5h.01" stroke-width="2.8"/>',
  enviar: '<path d="M21 3 10 14"/><path d="m21 3-7 18-4-7-7-4z"/>',
  min: '<path d="M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  dots: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.2"/>',
  editar: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  pin: '<path d="M12 17v5"/><path d="M8 3h8l-1.2 6.3L18 13v2H6v-2l3.2-3.7z"/>',
  sino: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a2 2 0 0 0 3.4 0"/>',
  sinoOff: '<path d="M8.7 3A6 6 0 0 1 18 8c0 2.3.3 4 .7 5.3"/><path d="M17 17H3s3-2 3-9"/><path d="M10.3 21a2 2 0 0 0 3.4 0"/><path d="m2 2 20 20"/>',
  tempo: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5"/><path d="M10 2h4"/>',
  amigos: '<circle cx="9" cy="8" r="4"/><path d="M2 21v-1a7 7 0 0 1 14 0v1"/><path d="M16 3.5a4 4 0 0 1 0 8.5"/><path d="M22 21v-1a7 7 0 0 0-4-6.3"/>',
  figurinha: '<path d="M15 3H6a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h9l6-6V6a3 3 0 0 0-3-3z"/><path d="M15 21v-3a3 3 0 0 1 3-3h3"/><path d="M8.5 13.5c1.8 1.6 5.2 1.6 7 0"/><path d="M9 9h.01M15 9h.01" stroke-width="2.8"/>',
  imagem: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  clipe: '<path d="m21 11.5-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l8-8"/>',
  enquete: '<path d="M4 20V11"/><path d="M10 20V5"/><path d="M16 20v-6"/><path d="M21 20H2"/>',
  busca: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  lixo: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m6 6 1 14h10l1-14"/><path d="M10 11v5M14 11v5"/>',
  encaminhar: '<path d="m15 5 6 6-6 6"/><path d="M21 11H10a6 6 0 0 0-6 6v2"/>',
  responder: '<path d="m9 5-6 6 6 6"/><path d="M3 11h11a6 6 0 0 1 6 6v2"/>',
  copiar: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  arquivo: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
  recolher: '<path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="m14 10 7-7"/><path d="m3 21 7-7"/>',
  expandir: '<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/>',
  voltar: '<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
  cadeado: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  escudo: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  arquivar: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9"/><path d="M10 13h4"/>',
  lida: '<path d="M20 6 9 17l-5-5"/>',
  naoLida: '<circle cx="12" cy="12" r="4" fill="currentColor"/>',
  mensagem: '<path d="M21 11.5a8.4 8.4 0 0 1-12.2 7.5L3 21l2-5.8A8.4 8.4 0 1 1 21 11.5z"/>',
  curtir: '<path d="M7 10v11"/><path d="M15 5.9 14 10h5.8a2 2 0 0 1 1.9 2.6l-2.3 7A2 2 0 0 1 17.5 21H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h2.8a2 2 0 0 0 1.8-1.1L12 2a3 3 0 0 1 3 3.9z"/>',
  mais2: '<path d="M12 5v14M5 12h14"/>',
  pip: '<rect x="2" y="4" width="20" height="16" rx="2"/><rect x="12" y="12" width="7" height="5" rx="1" fill="currentColor"/>',
  tela: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/><path d="m9 10 3-3 3 3M12 7v6"/>',
  telaOff: '<path d="M13 3h7a2 2 0 0 1 2 2v10a2 2 0 0 1-1 1.7"/><path d="M17 17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 1-1.7"/><path d="M8 21h8M12 17v4"/><path d="m2 2 20 20"/>',
};
const ico = (k, s = 20, cls = '') => `<svg class="mi ${cls}" viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[k]}</svg>`;
const I = new Proxy({}, { get: (_, k) => ico(k === 'msg' ? 'mensagem' : k === 'mic' ? 'mic' : k) });

/* ---------- dados iniciais ---------- */
async function carregar() {
  if (REAL) { const somAnt = S ? S.som : localStorage.getItem('sto.chat.som') !== '0'; const r = await SV.carregarServidor(CTX.perfil.id, somAnt); P = r.P; S = r.S; TXT.clear(); r.TXT.forEach((v, k) => TXT.set(k, v)); MEM.clear(); r.MEM.forEach((v, k) => MEM.set(k, v)); return; }
  const [ag, ld] = await Promise.all([sb.from('agentes').select('id, nome, papel, ativo'), sb.from('liderancas').select('id, nome')]);
  const sts = ['disponivel', 'disponivel', 'ocupado', 'ausente'];
  P = [...(ag.data || []).filter((a) => a.ativo !== false).map((a) => ({ id: 'a' + a.id, nome: a.nome, papel: a.papel === 'closer' ? 'Closer' : 'Agente' })), ...(ld.data || []).map((l) => ({ id: 'l' + l.id, nome: l.nome, papel: 'Head' })), { id: 'sup', nome: 'Suporte VORA', papel: 'Suporte' }, { id: 'ti', nome: 'T.I. VORA', papel: 'T.I.' }]
    .map((p, i) => ({ ...p, status: sts[i % 4], msg: ['Bora bater a meta 🚀', '', 'Em atendimento', '', 'Volto às 14h'][i % 5] }));
  const raw = sessionStorage.getItem(K);
  if (raw) { S = JSON.parse(raw); S.h ||= []; S.figs ||= []; for (const m of S.msgs) if (m.enc) try { TXT.set(m.id, await decifra(m.enc)); } catch { TXT.set(m.id, '🔒'); } return; }
  const ids = P.map((p) => p.id), t0 = agora() - 5 * 36e5;
  const head = P.find((p) => p.papel === 'Head');
  S = { eu: { status: 'disponivel', msg: '', foto: null }, amigos: [...new Set([...ids.slice(0, 5), ...(head ? [head.id] : [])])], recebidos: ids.slice(6, 8), enviados: [], convs: [], msgs: [], nl: {}, som: true, h: [], figs: [] };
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
const resumoMsg = (m) => !m ? '' : m.apagada ? 'Mensagem apagada' : m.tipo === 'txt' ? TXT.get(m.id) || '' : m.tipo === 'fig' ? 'enviou uma figurinha' : m.tipo === 'img' ? 'enviou uma foto' : m.tipo === 'arq' ? 'enviou um arquivo' : m.tipo === 'aud' ? 'enviou um áudio' : m.tipo === 'enq' ? 'Enquete: ' + m.pergunta : m.tipo === 'like' ? 'curtiu' : m.tipo === 'fig' && String(m.fig).startsWith('u:') ? 'enviou uma figurinha' : m._s || '';
const reter = (c, ms) => { if (!hc(c)) return; ms.forEach((m) => S.h.push({ ...m, ae: agora() })); };
async function enviar(cid, de, dados, arquivo) {
  const c = conv(cid); if (!c) return;
  if (REAL) { if (de !== 'eu') return; try { const idm = await SV.enviarSrv(c, dados, arquivo); recarregar(); return { id: idm }; } catch (e) { falhou(e); return { id: null }; } }
  const m = { id: nid(), c: cid, de, t: agora(), lida: false, rea: {}, ...dados };
  if (c.exp && m.tipo !== 'sis') m.exp = m.t + c.exp;
  if (dados.texto != null) { m.enc = await cifra(dados.texto); TXT.set(m.id, dados.texto); delete m.texto; }
  S.msgs.push(m); if (c.arq) c.arq = false; if (c.oculta) c.oculta = false; salvar();
  if (de !== 'eu') avisar(c, m); else simular(c, m);
  desenharTudo(); return m;
}
const sis = (cid, txt) => { if (REAL) return; S.msgs.push({ id: nid(), c: cid, de: 'eu', t: agora(), tipo: 'sis', _s: txt }); salvar(); };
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
    else { enviar(c.id, r, { tipo: 'txt', texto: RESP[Math.floor(Math.random() * RESP.length)] }); if (Math.random() < 0.4) { const ult = S.msgs.filter((m) => m.c === c.id && m.de === 'eu' && m.tipo !== 'sis' && m.tipo !== 'cham' && !m.apagada).pop(); if (ult) { ult.rea ||= {}; (ult.rea['❤️'] ||= []).push(r); salvar(); } } }
  }, 3000 + Math.random() * 1800);
}

/* ---------- notificações ---------- */
const abertaNaTela = (cid) => (PIP && PIPC === cid) || (!document.hidden && ((UI.cheio && UI.conv === cid) || (UI.mini.includes(cid) && !UI.minimiz.includes(cid))));
function avisar(c, m) {
  if (abertaNaTela(c.id)) { m.lida = true; salvar(); return; }
  S.nl[c.id] = (S.nl[c.id] || 0) + 1; salvar();
  avisarSrv(c, m);
}
function avisarSrv(c, m) {
  const mencao = (m.mencoes || []).includes('eu');
  if (mudo(c) && !mencao) return selo();
  if (!UI.cheio && !UI.mini.includes(c.id)) { UI.mini = [c.id, ...UI.mini].slice(0, 3); UI.minimiz = [...new Set([c.id, ...UI.minimiz])]; }   // aparece como "bolinha" no canto
  selo(); if (S.som) som(); if (!PIP) { if (navigator.userActivation?.isActive) abrirPip(); else pipPendente = true; }
  const tit = mencao ? `${pes(m.de).nome} mencionou você${c.tipo === 'g' ? ' em ' + c.nome : ''}` : c.tipo === 'g' ? `${pes(m.de).nome} · ${c.nome}` : pes(m.de).nome, txt = resumoMsg(m);
  if ('Notification' in window && Notification.permission === 'granted' && (document.hidden || !UI.cheio)) { try { const n = new Notification(tit, { body: txt + '\nClique para responder', tag: c.id, renotify: true }); n.onclick = () => { window.focus(); n.close(); abrirMini(c.id); setTimeout(() => document.querySelector(`#mdock [data-txt="${c.id}"]`)?.focus(), 120); }; } catch { /* sem suporte */ } }
}
function som() { try { const a = new (window.AudioContext || window.webkitAudioContext)(); [0, 0.12].forEach((d, i) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = i ? 1180 : 880; g.gain.setValueAtTime(0.1, a.currentTime + d); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + d + 0.25); o.connect(g); g.connect(a.destination); o.start(a.currentTime + d); o.stop(a.currentTime + d + 0.25); }); } catch { /* sem áudio */ } }
export const chatNaoLidas = () => (S ? S.convs.filter((c) => !mudo(c) && !c.oculta).reduce((a, c) => a + (S.nl[c.id] || 0), 0) : 0);
function selo() {
  const n = chatNaoLidas(); if (CTX) CTX.chatNL = n;
  desenharDock();
}
let tLer = {};
function lerConv(cid) { if (REAL && (S.nl[cid] || S.msgs.some((m) => m.c === cid && m.de !== 'eu' && !m.lida)) && !tLer[cid]) { tLer[cid] = setTimeout(() => { delete tLer[cid]; SV.lerSrv(cid).catch(() => {}); }, 400); } let mud = false; S.msgs.forEach((m) => { if (m.c === cid && m.de !== 'eu' && !m.lida) { m.lida = true; mud = true; } }); if (S.nl[cid]) { delete S.nl[cid]; mud = true; } if (mud) { salvar(); selo(); } }

/* ---------- servidor: recarregar e avisar o que chegou ---------- */
let tRec = null, vistos = null;
function recarregar() {
  clearTimeout(tRec);
  tRec = setTimeout(async () => {
    try { await carregar(); } catch (e) { return console.warn('chat', e); }
    const novos = S.msgs.filter((m) => m.de !== 'eu' && m.tipo !== 'sis' && vistos && !vistos.has(m.id));
    vistos = new Set(S.msgs.map((m) => m.id));
    novos.forEach((m) => { const c = conv(m.c); if (!c) return; if (abertaNaTela(c.id)) { SV.lerSrv(c.id).catch(() => {}); return; } avisarSrv(c, m); });
    selo(); desenharTudo();
  }, 250);
}
const falhou = (e) => { toast(e?.message || 'Não foi possível concluir. Tente de novo.'); recarregar(); };
const srv = (p) => Promise.resolve(p).then(recarregar, falhou);

/* ---------- início ---------- */
export function iniciarChat(ctx) {
  CTX = ctx; if (pronto) return pronto.then(() => { selo(); });
  pronto = (async () => {
    await carregar();
    if (REAL) { vigiarLigacoes(); vistos = new Set(S.msgs.map((m) => m.id)); SV.ouvir(() => recarregar(), (p) => { const c = conv(p.conv); if (!c || p.de === CTX.perfil.id) return; UI.dig = { c: c.id, id: SV.idLocal(p.de) }; desenharTudo(); clearTimeout(UI.tDig); UI.tDig = setTimeout(() => { UI.dig = null; desenharTudo(); }, 3500); }); setInterval(recarregar, 60000); }
    document.addEventListener('click', clique); document.addEventListener('keydown', tecla); document.addEventListener('keydown', escFecha); document.addEventListener('input', digitou); document.addEventListener('change', mudou);
    document.addEventListener('toggle', (e) => { if (e.target.dataset?.sec) UI['ab' + e.target.dataset.sec] = e.target.open; }, true);
    setInterval(() => { const n = S.msgs.length; S.msgs = S.msgs.filter((m) => !m.exp || m.exp > agora()); if (S.msgs.length !== n) { salvar(); desenharTudo(); } }, 1000);
    if (!REAL) setTimeout(() => { const c = S.convs.find((x) => x.tipo === 'p' && !x.arq && !x.oculta); if (c) enviar(c.id, outro(c).id, { tipo: 'txt', texto: 'Ei, tem um minuto? Queria tirar uma dúvida 🙂' }); }, 20000);
    selo();
  })();
  return pronto;
}
export async function abrirChat(ctx) { await iniciarChat(ctx); UI.cheio = true; desenharTudo(); }

/* ---------- desenho ---------- */
function desenharTudo() { desenharDock(); desenharPip(); }
function guardarRolagem() { const o = {}; document.querySelectorAll('.mmsgs[data-cv]').forEach((e) => { o[e.dataset.cv + (e.closest('#chatapp') ? 'p' : 'm')] = { fim: e.scrollHeight - e.scrollTop - e.clientHeight < 90, top: e.scrollTop }; }); return o; }
function restaurarRolagem(o) { document.querySelectorAll('.mmsgs[data-cv]').forEach((e) => { const k = o[e.dataset.cv + (e.closest('#chatapp') ? 'p' : 'm')]; e.scrollTop = !k || k.fim ? e.scrollHeight : k.top; }); }
function desenharPagina(ro0, foco0) {
  const r = document.getElementById('chatapp'); if (!r || !S) return;
  if (UI.conv && (!conv(UI.conv) || conv(UI.conv).oculta)) UI.conv = null;
  if (UI.conv) lerConv(UI.conv);
  const ro = ro0 || guardarRolagem(), foco = foco0 !== undefined ? foco0 : document.activeElement?.closest?.('#chatapp') ? document.activeElement.dataset.txt : null;
  const c = conv(UI.conv);
  r.className = 'ms' + (c ? ' aberta' : '') + (UI.painel && c ? ' info' : '');
  r.innerHTML = `<aside class="mlado">${lista()}</aside><section class="mcentro">${c ? cabecalho(c, false) + fixadas(c) + `<div class="mmsgs" data-cv="${c.id}">${bolhas(c, false)}</div>` + compositor(c, false) : vazio()}</section>${c && UI.painel ? `<aside class="minfo">${infoConv(c)}</aside>` : ''}`;
  restaurarRolagem(ro); if (foco) document.querySelector(`#chatapp [data-txt="${foco}"]`)?.focus();
  if (UI.foco) { const e = r.querySelector(`[data-msg="${UI.foco}"]`); if (e) { e.scrollIntoView({ block: 'center' }); e.classList.add('brilho'); } UI.foco = null; }
}
const vazio = () => `<div class="mvazio"><button class="mcirc mfechacheio" data-a="recolher" title="Recolher">${ico('x', 18)}</button>${I.msg}<b>Suas mensagens</b><p>Converse com seus amigos no privado ou com o time nos grupos.</p><button class="mbtn" data-a="amigos">Ver amigos</button></div>`;

// gestão abre conversa com qualquer pessoa, sem pedido de amizade
const LIVRE = ['admin', 'lider', 'ti', 'suporte', 'financeiro', 'diretoria'];
const conversaLivre = () => LIVRE.includes(CTX?.perfil?.perfil);
function lista() {
  const eu = pes('eu'), bq = UI.busca.toLowerCase();
  const topo = `<div class="mltop"><button class="mme" data-a="perfil" title="Meu perfil">${av(eu, 36)}</button><h2>Chats</h2><span class="sp"></span>${'documentPictureInPicture' in window ? `<button class="mcirc" data-a="destacar" title="Destacar: o chat numa janela que fica por cima de tudo">${ico('pip', 18)}</button>` : ''}
    <button class="mcirc" data-a="recolher" title="Recolher (Esc)">${ico('recolher', 18)}</button><button class="mcirc" data-a="amigos" title="Amigos">${ico('amigos', 18)}${S.recebidos.length ? `<em>${S.recebidos.length}</em>` : ''}</button>${ehGestao() ? `<button class="mcirc" data-a="novogrupo" title="Novo grupo">${I.editar}</button>` : ''}</div>
    <div class="mbusca"><input placeholder="Pesquisar no Chat" data-in="busca" value="${esc(UI.busca)}"></div>
    <div class="mfil">${[['tudo', 'Tudo'], ['naolidas', 'Não lidas'], ['grupos', 'Grupos'], ['arq', 'Arquivadas']].map(([k, n]) => `<button class="${UI.filtro === k && !UI.amigos ? 'on' : ''}" data-filtro="${k}">${n}</button>`).join('')}</div>`;
  if (UI.amigos) return topo + `<div class="mlist">${amigos(bq)}</div>`;
  let ls = S.convs.filter((c) => !c.oculta && (UI.filtro === 'arq' ? c.arq : !c.arq) && (UI.filtro !== 'grupos' || c.tipo === 'g') && (UI.filtro !== 'naolidas' || S.nl[c.id]) && nomeConv(c).toLowerCase().includes(bq));
  ls = ls.map((c) => ({ c, u: ultima(c.id) })).sort((a, b) => (b.c.fix - a.c.fix) || ((b.u?.t || b.c.criada) - (a.u?.t || a.c.criada)));
  const novas = bq ? (conversaLivre() ? P.map((p) => p.id) : S.amigos).map(pes).filter((p) => p.nome.toLowerCase().includes(bq) && !S.convs.some((c) => c.tipo === 'p' && !c.oculta && c.membros.includes(p.id))) : [];
  return topo + `<div class="mlist">${ls.map(({ c, u }) => linhaConv(c, u)).join('')}${novas.map((p) => `<button class="mrow" data-conversar="${p.id}">${av(p, 52)}<span class="mrt"><b>${esc(p.nome)}</b><small>Começar conversa</small></span></button>`).join('')}${!ls.length && !novas.length ? `<p class="mnada">${UI.filtro === 'arq' ? 'Nenhuma conversa arquivada.' : UI.filtro === 'naolidas' ? 'Tudo lido por aqui.' : 'Nenhuma conversa.'}</p>` : ''}</div>`;
}
function linhaConv(c, u) {
  const nl = S.nl[c.id], de = !u ? '' : u.tipo === 'sis' ? '' : u.de === 'eu' ? 'Você: ' : c.tipo === 'g' ? prim(pes(u.de).nome) + ': ' : '';
  return `<div class="mrow ${UI.conv === c.id ? 'on' : ''} ${nl ? 'nl' : ''}" data-conv="${c.id}">${avConv(c, 52)}<span class="mrt"><b>${esc(nomeConv(c))}</b><small><span>${esc(de + resumoMsg(u))}</span>${u ? ` · ${quando(u.t)}` : ''}</small></span>
    <span class="mrr">${c.fix ? `<i title="Fixada">${ico('pin', 15)}</i>` : ''}${mudo(c) ? `<i title="Silenciada">${ico('sinoOff', 15)}</i>` : ''}${c.exp ? `<i title="Mensagens temporárias">${ico('tempo', 15)}</i>` : ''}${nl ? '<em></em>' : ''}</span>
    ${UI.emPip ? '' : `<button class="mrmenu" data-menuconv="${c.id}" title="Opções">${I.dots}</button>`}${UI.menu === 'c' + c.id ? menuConv(c) : ''}</div>`;
}
function menuConv(c) {
  const it = [['fixar', 'pin', c.fix ? 'Desafixar' : 'Fixar conversa'], ['naolida', S.nl[c.id] ? 'lida' : 'naoLida', S.nl[c.id] ? 'Marcar como lida' : 'Marcar como não lida'], ...(mudo(c) ? [['reativar', 'sino', 'Reativar notificações']] : [['mudo1', 'sinoOff', 'Silenciar por 1 hora'], ['mudo8', 'sinoOff', 'Silenciar por 8 horas'], ['mudosempre', 'sinoOff', 'Silenciar até eu reativar']]), ['arquivar', 'arquivar', c.arq ? 'Desarquivar' : 'Arquivar conversa'], ['apagarconv', 'lixo', 'Apagar conversa']];
  return `<div class="mmenu">${it.map(([k, i, n]) => `<button data-acconv="${c.id}|${k}" ${k === 'apagarconv' ? 'class="perigo"' : ''}>${ico(i, 18)}${n}</button>`).join('')}</div>`;
}
function amigos(bq) {
  const L = (ids, f) => ids.map(pes).filter((p) => p.nome.toLowerCase().includes(bq)).map(f).join('');
  const outros = P.filter((p) => ![...S.amigos, ...S.recebidos, ...S.enviados].includes(p.id) && p.nome.toLowerCase().includes(bq));
  return `<div class="msec"><button class="mvolta" data-a="amigos">${ico('voltar', 16)} Voltar aos chats</button></div>
  ${S.recebidos.length ? `<div class="msec">Pedidos de amizade</div>${L(S.recebidos, (p) => `<div class="mrow">${av(p, 52)}<span class="mrt"><b>${esc(p.nome)}</b><small>${esc(p.papel || '')}</small><span class="mrb"><button class="mbtn" data-aceitar="${p.id}">Confirmar</button><button class="mbtn cinza" data-recusar="${p.id}">Excluir</button></span></span></div>`)}` : ''}
  <div class="msec">Amigos · ${S.amigos.length}</div>${L(S.amigos, (p) => `<button class="mrow" data-conversar="${p.id}">${av(p, 44)}<span class="mrt"><b>${esc(p.nome)}</b><small>${ST[p.status]?.[0] || ''}${p.msg ? ' · ' + esc(p.msg) : ''}</small></span></button>`) || '<p class="mnada">Nenhum amigo ainda.</p>'}
  ${S.enviados.length ? `<div class="msec">Pedidos enviados</div>${L(S.enviados, (p) => `<div class="mrow">${av(p, 44, false)}<span class="mrt"><b>${esc(p.nome)}</b><small>Aguardando confirmação</small></span></div>`)}` : ''}
  <div class="msec">${conversaLivre() ? 'Outras pessoas' : 'Pessoas que você talvez conheça'}</div>${outros.map((p) => `<div class="mrow">${av(p, 44, false)}<span class="mrt"><b>${esc(p.nome)}</b><small>${esc(p.papel || '')}</small></span>${conversaLivre() ? `<button class="mbtn" data-conversar="${p.id}">Conversar</button>` : ''}<button class="mbtn suave" data-adicionar="${p.id}">Adicionar amigo</button></div>`).join('') || `<p class="mnada">${conversaLivre() ? 'Ninguém mais por aqui.' : 'Ninguém para adicionar.'}</p>`}`;
}
function cabecalho(c, mini) {
  const o = c.tipo === 'p' ? outro(c) : null, cor = tema(c)[2];
  const sub = c.tipo === 'g' ? `${c.membros.length} participantes` : ST[o.status]?.[0] || '';
  return `<header class="mhead" style="--tc:${cor}">${!mini ? `<button class="mcirc mback" data-a="voltar" title="Voltar">${ico('voltar', 18)}</button>` : ''}<button class="mhn" data-a="${mini ? 'expandir' : 'info'}" data-cv="${c.id}">${avConv(c, mini ? 32 : 40)}<span><b>${esc(nomeConv(c))}${mudo(c) ? ' ' + ico('sinoOff', 14) : ''}</b><small>${sub}${c.exp ? ` · ${ico('tempo', 13)} ${expNome(c.exp)}` : ''}</small></span></button>
    ${podeLigar(c) ? `<button class="mic" data-ligar="voz" data-cv="${c.id}" title="Ligação de voz">${I.fone}</button><button class="mic" data-ligar="video" data-cv="${c.id}" title="Chamada de vídeo">${I.video}</button>` : ''}
    ${mini ? `<button class="mic" data-a="minimizar" data-cv="${c.id}" title="Minimizar">${I.min}</button><button class="mic" data-a="fecharmini" data-cv="${c.id}" title="Fechar">${I.x}</button>` : `<button class="mic" data-a="info" title="Informações">${I.info}</button>`}</header>`;
}
function fixadas(c) {
  const f = (c.fixadas || []).map((id) => S.msgs.find((m) => m.id === id)).filter((m) => m && !m.apagada); if (!f.length) return '';
  const m = f[f.length - 1];
  return `<button class="mfix" data-irpara="${m.id}" data-cv="${c.id}">${ico('pin', 18)}<span><b>${f.length > 1 ? `${f.length} mensagens fixadas` : 'Mensagem fixada'}</b>${esc(resumoMsg(m)).slice(0, 90)}</span></button>`;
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
    if (m.tipo === 'sis' || m.tipo === 'cham') { out += `<div class="msis">${m.tipo === 'cham' ? ico(/vídeo/.test(m._s) ? 'video' : 'fone', 14) + ' ' : ''}${esc(m._s || '')}</div>`; return; }
    const mesmo = (x) => x && x.de === m.de && x.tipo !== 'sis' && x.tipo !== 'cham' && Math.abs(x.t - m.t) < 5 * 6e4;
    const ini = !mesmo(ant), fim = !mesmo(prox), eu = m.de === 'eu', q = m.resp ? S.msgs.find((x) => x.id === m.resp) : null, mid = MEM.get(m.id);
    const semFundo = !m.apagada && (m.tipo === 'fig' || m.tipo === 'like' || (m.tipo === 'txt' && /^\p{Extended_Pictographic}{1,3}$/u.test((TXT.get(m.id) || '').trim())));
    let cont = '';
    if (m.apagada) cont = `<div class="mb apag">${eu ? 'Você apagou uma mensagem' : 'Mensagem apagada'}</div>`;
    else if (m.tipo === 'txt') cont = semFundo ? `<div class="mgrande">${esc(TXT.get(m.id))}</div>` : `<div class="mb" ${eu ? `style="background:${corG}"` : ''}>${m.enc && UI.cripto ? `<code>${esc(m.enc.ct.slice(0, 120))}…</code>` : realce(c, TXT.get(m.id) || '')}</div>`;
    else if (m.tipo === 'fig') cont = fig(m.fig, mini ? 96 : 120);
    else if (m.tipo === 'like') cont = `<div class="mlike" style="color:${tema(c)[2]}">${ico('curtir', mini ? 38 : 46, 'cheio')}</div>`;
    else if (m.tipo === 'img') cont = mid ? `<img class="mimg" src="${mid}" alt="">` : `<div class="mb">${ico('imagem', 16)} Foto (só na aba em que foi enviada)</div>`;
    else if (m.tipo === 'arq') cont = `<a class="mb marq" ${mid ? `href="${mid}" download="${esc(m.nome)}"` : ''} ${eu ? `style="background:${corG}"` : ''}><span class="marqi">${ico('arquivo', 18)}</span><span><b>${esc(m.nome)}</b><small>${tam(m.tam || 0)}</small></span></a>`;
    else if (m.tipo === 'aud') cont = `<div class="mb maud" ${eu ? `style="background:${corG}"` : ''}>${mid ? `<audio controls src="${mid}"></audio>` : ico('mic', 16) + ' Mensagem de voz'}</div>`;
    else if (m.tipo === 'enq') cont = enquete(c, m);
    const rea = Object.entries(m.rea || {}).filter(([, l]) => l.length), nr = rea.reduce((a, [, l]) => a + l.length, 0);
    out += `<div class="mm ${eu ? 'eu' : ''} ${ini ? 'ini' : ''} ${fim ? 'fim' : ''} ${semFundo ? 'sf' : ''}" data-msg="${m.id}">
      ${!eu ? `<span class="mmav">${fim ? av(pes(m.de), 28, false) : ''}</span>` : ''}
      <div class="mmc">${!eu && c.tipo === 'g' && ini ? `<div class="mau">${esc(pes(m.de).nome)}</div>` : ''}${m.enc2 ? `<div class="menc">${ico('encaminhar', 13)} Encaminhada</div>` : ''}
        ${q ? `<button class="mq" data-irpara="${q.id}" data-cv="${c.id}"><small>${eu ? 'Você respondeu' : prim(pes(m.de).nome) + ' respondeu'} a ${q.de === 'eu' ? 'você' : prim(pes(q.de).nome)}</small><span>${esc(resumoMsg(q)).slice(0, 70)}</span></button>` : ''}
        <div class="mmb" title="${quando(m.t)} ${hora(m.t)}">${cont}${rea.length ? `<button class="mrea" data-reapop="${m.id}">${rea.map(([e]) => e).join('')}${nr > 1 ? ' ' + nr : ''}</button>` : ''}</div>
        ${m.exp ? `<small class="mexp">${ico('tempo', 12)} temporária</small>` : ''}</div>
      ${m.apagada ? '' : `<div class="mact"><button data-reagirm="${m.id}" title="Reagir">${ico('emo', 17)}</button><button data-responder="${m.id}" data-cv="${c.id}" title="Responder">${ico('responder', 17)}</button>${UI.emPip ? '' : `<button data-menumsg="${m.id}" title="Mais">${I.dots}</button>`}
        ${UI.rea === m.id ? `<div class="mreap">${REA.map((e) => `<button data-reagir="${m.id}|${e}">${e}</button>`).join('')}</div>` : ''}
        ${UI.menu === 'm' + m.id ? `<div class="mmenu">${[['encaminhar', 'encaminhar', 'Encaminhar'], ['fixarmsg', 'pin', (c.fixadas || []).includes(m.id) ? 'Desafixar' : 'Fixar'], ...(m.tipo === 'txt' ? [['copiar', 'copiar', 'Copiar']] : []), ...(m.tipo === 'fig' && String(m.fig).startsWith('u:') && m.de !== 'eu' ? [['salvarfig', 'figurinha', 'Salvar figurinha']] : []), ['apagar', 'lixo', 'Remover']].map(([k, i, n]) => `<button data-acmsg="${m.id}|${k}" ${k === 'apagar' ? 'class="perigo"' : ''}>${ico(i, 17)}${n}</button>`).join('')}</div>` : ''}</div>`}
    </div>`;
    if (ultLida && m.id === ultLida.id) out += `<div class="mvisto" title="Visto">${av(outro(c), 14, false)}</div>`;
  });
  if (UI.dig?.c === c.id) out += `<div class="mm ini fim"><span class="mmav">${av(pes(UI.dig.id), 28, false)}</span><div class="mmc"><div class="mb mdig"><i></i><i></i><i></i></div></div></div>`;
  return out;
}
function enquete(c, m) {
  const tot = m.opcoes.reduce((a, o) => a + o.v.length, 0);
  return `<div class="menq"><b>${ico('enquete', 16)} ${esc(m.pergunta)}</b><small>${m.multi ? 'Escolha uma ou mais opções' : 'Escolha uma opção'} · ${tot} voto${tot === 1 ? '' : 's'}</small>
    ${m.opcoes.map((o, i) => { const p = tot ? Math.round(o.v.length / tot * 100) : 0, meu = o.v.includes('eu'); return `<button class="meop ${meu ? 'on' : ''}" data-votar="${m.id}|${i}"><span class="mebar" style="width:${p}%;background:${tema(c)[2]}22"></span><span class="mechk" style="${meu ? `background:${tema(c)[2]};border-color:${tema(c)[2]}` : ''}">${meu ? ico('lida', 12) : ''}</span><span class="met">${esc(o.t)}</span><span class="mevs">${o.v.slice(0, 3).map((id) => av(pes(id), 18, false)).join('')}</span><b>${o.v.length}</b></button>`; }).join('')}</div>`;
}
function compositor(c, mini) {
  const q = UI.resp[c.id] ? S.msgs.find((x) => x.id === UI.resp[c.id]) : null, cor = tema(c)[2], pick = UI.pick?.c === c.id ? UI.pick.t : null;
  const men = UI.mencao?.c === c.id ? c.membros.filter((x) => x !== 'eu').map(pes).filter((p) => p.nome.toLowerCase().startsWith(UI.mencao.q.toLowerCase())) : [];
  return `${q ? `<div class="mrespq"><span><b>Respondendo a ${q.de === 'eu' ? 'você mesmo' : esc(pes(q.de).nome)}</b>${esc(resumoMsg(q)).slice(0, 90)}</span><button data-semresp="${c.id}">${I.x}</button></div>` : ''}
  ${men.length ? `<div class="mmenpop">${men.slice(0, 6).map((p) => `<button data-mencionar="${c.id}|${esc(p.nome)}">${av(p, 24, false)} ${esc(p.nome)}</button>`).join('')}</div>` : ''}
  ${pick === 'emo' ? `<div class="mpick">${EMO.map((e) => `<button data-emo="${c.id}|${e}">${e}</button>`).join('')}</div>` : ''}
  ${pick === 'fig' ? `<div class="mpick fig"><label class="mfignova" title="Criar figurinha com uma imagem">${ico('mais2', 22)}<small>Criar</small><input type="file" accept="image/*" data-novafig="${c.id}" hidden></label>${(S.figs || []).map((f) => `<span class="mfigu"><button data-fig="${c.id}|${f.id}" title="Minha figurinha">${fig(f.id, 76)}</button><button class="mfigx" data-apagafig="${f.id}" title="Excluir figurinha">${ico('x', 11)}</button></span>`).join('')}${FIG.map((f) => `<button data-fig="${c.id}|${f[0]}" title="${esc(f[1])}">${fig(f[0], 76)}</button>`).join('')}</div>` : ''}
  ${pick === 'mais' ? `<div class="mmais"><label>${ico('clipe', 17)} Foto ou arquivo<input type="file" data-arq="${c.id}" hidden></label><button data-a="figs" data-cv="${c.id}">${ico('figurinha', 17)} Figurinhas</button><button data-a="audio" data-cv="${c.id}">${ico('mic', 17)} Mensagem de voz</button>${c.tipo === 'g' ? `<button data-a="enquete" data-cv="${c.id}">${ico('enquete', 17)} Enquete</button>` : ''}</div>` : ''}
  <footer class="mcomp" style="--tc:${cor}">${gravando?.c === c.id ? `<button class="mic" data-a="audcancelar" data-cv="${c.id}" title="Cancelar">${I.x}</button><span class="mgrav"><i></i> Gravando <b data-gt>0:00</b></span><button class="mic" data-a="audparar" data-cv="${c.id}" title="Enviar">${I.enviar}</button>`
    : `<button class="mic" data-a="mais" data-cv="${c.id}" title="Mais">${I.mais}</button>${mini ? '' : `<button class="mic" data-a="audio" data-cv="${c.id}" title="Áudio">${I.mic}</button><button class="mic" data-a="figs" data-cv="${c.id}" title="Figurinhas">${ico('figurinha')}</button><label class="mic" title="Foto ou arquivo">${ico('imagem')}<input type="file" data-arq="${c.id}" hidden></label>`}
    <div class="mcampo"><textarea rows="1" data-txt="${c.id}" placeholder="Aa">${esc(UI.rasc[c.id] || '')}</textarea><button class="mic" data-a="emo" data-cv="${c.id}" title="Emoji">${I.emo}</button></div>
    ${UI.rasc[c.id]?.trim() ? `<button class="mic" data-a="enviar" data-cv="${c.id}" title="Enviar">${I.enviar}</button>` : `<button class="mic mrapido" data-a="rapido" data-cv="${c.id}" title="Curtir">${!c.emoji || c.emoji === '👍' || c.emoji === 'like' ? ico('curtir', 22, 'cheio') : c.emoji}</button>`}`}</footer>`;
}
function infoConv(c) {
  const o = c.tipo === 'p' ? outro(c) : null, adm = ehAdm(c);
  const midias = visiveis(c.id).filter((m) => (m.tipo === 'img' || m.tipo === 'arq') && !m.apagada);
  const fx = (c.fixadas || []).map((id) => S.msgs.find((m) => m.id === id)).filter((m) => m && !m.apagada);
  const achados = UI.achar ? visiveis(c.id).filter((m) => m.tipo === 'txt' && !m.apagada && (TXT.get(m.id) || '').toLowerCase().includes(UI.achar.toLowerCase())) : [];
  const sec = (k, t, h) => `<details ${UI['ab' + k] !== false ? 'open' : ''} data-sec="${k}"><summary>${t}</summary><div class="mdet">${h}</div></details>`;
  return `<div class="mitopo">${avConv(c, 80)}<h3>${esc(nomeConv(c))}</h3><small>${c.tipo === 'g' ? `${c.membros.length} participantes · criado por ${esc(pes(c.criador).nome)}` : esc(ST[o.status]?.[0] || '') + (o.msg ? ' · ' + esc(o.msg) : '')}</small>
    <div class="mibts"><button data-a="${mudo(c) ? 'reativar' : 'silenciar'}" data-cv="${c.id}"><span>${ico(mudo(c) ? 'sino' : 'sinoOff', 18)}</span>${mudo(c) ? 'Reativar' : 'Silenciar'}</button><button data-a="pesquisar"><span>${ico('busca', 18)}</span>Pesquisar</button><button data-acconv="${c.id}|fixar"><span>${ico('pin', 18)}</span>${c.fix ? 'Desafixar' : 'Fixar'}</button></div></div>
    ${UI.pesq ? `<div class="mbusca"><input placeholder="Pesquisar na conversa" data-in="achar" value="${esc(UI.achar)}"></div>${UI.achar ? `<div class="machados">${achados.length ? achados.map((m) => `<button data-irpara="${m.id}" data-cv="${c.id}"><b>${m.de === 'eu' ? 'Você' : esc(pes(m.de).nome)}</b> <small>${quando(m.t)}</small><span>${esc(TXT.get(m.id)).slice(0, 80)}</span></button>`).join('') : '<p class="mnada">Nada encontrado.</p>'}</div>` : ''}` : ''}
    ${sec('pers', 'Personalizar chat', `<div class="mtemas">${TEMAS.map((t) => `<button data-tema="${c.id}|${t[0]}" title="${t[1]}" class="${tema(c)[0] === t[0] ? 'on' : ''}" style="background:linear-gradient(135deg,${t[2]},${t[3]})"></button>`).join('')}</div>
      <div class="mrow0">Emoji rápido <span class="memos">${['like', '❤️', '🔥', '☕', '🚀', '✅', '😂'].map((e) => `<button data-emorap="${c.id}|${e}" class="${((c.emoji === '👍' ? 'like' : c.emoji) || 'like') === e ? 'on' : ''}">${e === 'like' ? ico('curtir', 18, 'cheio') : e}</button>`).join('')}</span></div>`)}
    ${fx.length ? sec('fix', `Mensagens fixadas (${fx.length})`, fx.map((m) => `<button class="mfixit" data-irpara="${m.id}" data-cv="${c.id}"><b>${m.de === 'eu' ? 'Você' : esc(pes(m.de).nome)}</b><span>${esc(resumoMsg(m)).slice(0, 80)}</span></button>`).join('')) : ''}
    ${c.tipo === 'g' ? sec('mem', `Participantes (${c.membros.length})`, c.membros.map(pes).map((p) => `<div class="mrow">${av(p, 36)}<span class="mrt"><b>${esc(p.nome)}</b><small>${c.admins.includes(p.id) ? 'Admin' : 'Participante'}</small></span>${adm && p.id !== 'eu' ? `<span class="mrb"><button class="mbtn cinza" data-admin="${c.id}|${p.id}">${c.admins.includes(p.id) ? 'Tirar admin' : 'Admin'}</button><button class="mbtn cinza" data-remover="${c.id}|${p.id}">Remover</button></span>` : ''}</div>`).join('') + (adm ? `<select data-add="${c.id}" class="madd"><option value="">＋ Adicionar pessoas</option>${P.filter((p) => !c.membros.includes(p.id)).map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')}</select>` : '')) : ''}
    ${sec('mid', `Mídia e arquivos (${midias.length})`, midias.length ? `<div class="mmid">${midias.map((m) => m.tipo === 'img' && MEM.get(m.id) ? `<img src="${MEM.get(m.id)}" alt="">` : `<a ${MEM.get(m.id) ? `href="${MEM.get(m.id)}" download="${esc(m.nome)}"` : ''} class="mmidf">${ico('arquivo', 16)} ${esc(m.nome)}</a>`).join('')}</div>` : '<p class="mnada">Nada enviado ainda.</p>')}
    ${sec('priv', 'Privacidade e segurança', `<label class="mlab"><span>${ico('tempo', 15)} Mensagens temporárias</span><select data-exp="${c.id}" ${c.tipo === 'g' && !adm ? 'disabled' : ''}>${EXP.map(([v, n]) => `<option value="${v}" ${c.exp === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <small class="mnota">${c.tipo === 'p' ? 'Qualquer um dos dois pode mudar.' : adm ? 'Você é admin: vale para todos.' : 'Só os admins do grupo mudam.'}</small>
      <p class="mnota">${avisoSeg(c)}</p>
      <button class="mbtn cinza perigo" data-acconv="${c.id}|apagarconv">${ico('lixo', 16)} Apagar conversa</button>
      ${c.tipo === 'p' ? `<button class="mbtn cinza" data-a="desfazer" data-cv="${c.id}">Desfazer amizade</button>` : `<button class="mbtn cinza" data-a="sairgrupo" data-cv="${c.id}">Sair do grupo</button>`}`)}`;
}
function perfilModal() {
  const eu = pes('eu');
  modal(`<h2>Meu perfil</h2><div style="text-align:center;margin:8px 0 14px">${av(eu, 96)}<div style="margin-top:10px"><label class="btn s">Trocar foto<input type="file" id="mpfoto" accept="image/*" hidden></label>${eu.foto ? ' <button class="btn s" id="mpsemfoto">Remover</button>' : ''}</div></div>
  <div class="fr"><label class="f">Status<select id="mpst">${Object.entries(ST).map(([k, [n]]) => `<option value="${k}" ${S.eu.status === k ? 'selected' : ''}>${k === 'disponivel' ? 'Disponível' : n}</option>`).join('')}</select></label><label class="f">Recado<input id="mprec" maxlength="60" value="${esc(S.eu.msg)}" placeholder="Ex.: volto às 14h"></label></div>
  <h3>Notificações</h3><label class="row" style="gap:8px"><input type="checkbox" id="mpsom" ${S.som ? 'checked' : ''} style="width:auto"> Som de mensagem nova</label>
  <p class="sm">${'Notification' in window ? (Notification.permission === 'granted' ? 'Notificações do navegador ativas.' : Notification.permission === 'denied' ? 'As notificações estão bloqueadas no navegador: libere nas configurações do site.' : '<button class="btn s" id="mpperm">Permitir notificações do navegador</button>') : 'Este navegador não tem notificações.'}</p>
  <div class="foot"><button class="btn p" data-close>Pronto</button></div>`);
  const g = (id) => document.getElementById(id);
  g('mpfoto').onchange = async (e) => { if (REAL && e.target.files[0]) { try { const blob = await (await fetch(await reduzir(e.target.files[0]))).blob(); await SV.fotoSrv(blob); await carregar(); } catch (er) { return falhou(er); } closeM(); perfilModal(); return desenharTudo(); } if (e.target.files[0]) { S.eu.foto = await reduzir(e.target.files[0]); salvar(); closeM(); perfilModal(); desenharTudo(); } };
  if (g('mpsemfoto')) g('mpsemfoto').onclick = () => { if (REAL) { closeM(); return SV.perfilSrv({ foto_path: null }).then(() => carregar()).then(() => { perfilModal(); desenharTudo(); }, falhou); } S.eu.foto = null; salvar(); closeM(); perfilModal(); desenharTudo(); };
  g('mpst').onchange = (e) => { if (REAL) srv(SV.perfilSrv({ status: e.target.value })); S.eu.status = e.target.value; salvar(); desenharTudo(); };
  g('mprec').onchange = (e) => { if (REAL) srv(SV.perfilSrv({ recado: e.target.value.trim() || null })); S.eu.msg = e.target.value.trim(); salvar(); desenharTudo(); };
  g('mpsom').onchange = (e) => { S.som = e.target.checked; try { localStorage.setItem('sto.chat.som', S.som ? '1' : '0'); } catch { /* ok */ } salvar(); };
  if (g('mpperm')) g('mpperm').onclick = () => Notification.requestPermission().then(() => { closeM(); perfilModal(); });
}

/* ---------- janelinhas flutuantes ---------- */
function desenharDock() {
  if (!S || !CTX?.perfil) return;
  let d = document.getElementById('mdock'); if (!d) { d = document.createElement('div'); d.id = 'mdock'; document.body.appendChild(d); }
  const cheio = UI.cheio;
  UI.mini = UI.mini.filter((id) => conv(id) && !conv(id).oculta); UI.minimiz = UI.minimiz.filter((id) => UI.mini.includes(id));
  const ro = guardarRolagem(), ae = document.activeElement, foco = ae?.closest?.('#mdock') ? ae.dataset.txt : null, focoCheio = ae?.closest?.('#chatapp') ? ae.dataset.txt : null;
  const abertas = cheio ? [] : UI.mini.filter((id) => !UI.minimiz.includes(id)), bolas = cheio ? [] : UI.mini.filter((id) => UI.minimiz.includes(id));
  abertas.forEach(lerConv);
  const n = chatNaoLidas();
  d.innerHTML = `${cheio ? '<div class="mfundo" data-a="recolher"></div><div class="mfull"><div id="chatapp" class="ms"></div></div>' : ''}${abertas.map((id) => { const c = conv(id); return `<div class="mwin" data-win="${id}">${cabecalho(c, true)}${fixadas(c)}<div class="mmsgs" data-cv="${id}">${bolhas(c, true)}</div>${compositor(c, true)}</div>`; }).join('')}
    <div class="mpilha">${bolas.map((id) => { const c = conv(id); return `<button class="mbola" data-abrirmini="${id}" title="${esc(nomeConv(c))}">${avConv(c, 48)}${S.nl[id] ? `<em>${S.nl[id]}</em>` : ''}<span data-fecharbola="${id}">${ico('x', 12)}</span></button>`; }).join('')}
    ${cheio ? '' : `<button class="mlanc" data-a="lancador" title="Chat">${ico('mensagem', 26, 'cheio')}${n ? `<em>${n}</em>` : ''}</button>`}</div>
    ${UI.lanc && !cheio ? `<div class="mpop"><div class="mpoph"><b>Chats</b>${'documentPictureInPicture' in window ? `<button class="mlink" data-a="destacar">${ico('pip', 15)} Destacar</button>` : ''}<button class="mlink" data-a="expandirtudo">${ico('expandir', 15)} Tela cheia</button></div>${S.convs.filter((c) => !c.arq && !c.oculta).map((c) => ({ c, u: ultima(c.id) })).sort((a, b) => (b.c.fix - a.c.fix) || ((b.u?.t || 0) - (a.u?.t || 0))).slice(0, 8).map(({ c, u }) => `<button class="mrow ${S.nl[c.id] ? 'nl' : ''}" data-abrirmini="${c.id}">${avConv(c, 44)}<span class="mrt"><b>${esc(nomeConv(c))}</b><small><span>${esc(resumoMsg(u))}</span>${u ? ' · ' + quando(u.t) : ''}</small></span>${S.nl[c.id] ? '<span class="mrr"><em></em></span>' : ''}</button>`).join('')}${S.recebidos.length ? `<button class="mrow" data-a="expandiramigos"><span class="mcirc">${ico('amigos', 18)}</span><span class="mrt"><b>${S.recebidos.length} pedido${S.recebidos.length > 1 ? 's' : ''} de amizade</b><small>Ver amigos</small></span></button>` : ''}</div>` : ''}`;
  if (cheio) desenharPagina(ro, focoCheio);
  restaurarRolagem(ro); if (foco) d.querySelector(`[data-txt="${foco}"]`)?.focus();
}
function abrirMini(cid) {
  if (UI.cheio) { UI.conv = cid; UI.amigos = false; return desenharTudo(); }
  UI.mini = [cid, ...UI.mini.filter((x) => x !== cid)].slice(0, 3); UI.minimiz = UI.minimiz.filter((x) => x !== cid);
  const abertas = UI.mini.filter((x) => !UI.minimiz.includes(x)); if (abertas.length > 2) UI.minimiz.push(abertas[abertas.length - 1]);
  UI.lanc = false; desenharDock(); setTimeout(() => document.querySelector(`#mdock [data-txt="${cid}"]`)?.focus(), 30);
}

/* ---------- janela flutuante sempre visível (Chrome/Edge: Document Picture-in-Picture) ---------- */
async function abrirPip() {
  if (PIP) { PIP.focus?.(); return; }
  if (!('documentPictureInPicture' in window)) return toast('A janela flutuante funciona no Chrome e no Edge do computador.');
  pipAberta = true; try { PIP = await window.documentPictureInPicture.requestWindow({ width: PIP_JANELA[0], height: PIP_JANELA[1] }); } catch { return toast('Clique em "Destacar" para abrir a janela flutuante.'); }
  pipPendente = false;
  const d = PIP.document;
  [...document.styleSheets].forEach((sh) => { try { const st = d.createElement('style'); st.textContent = [...sh.cssRules].map((r) => r.cssText).join('\n'); d.head.appendChild(st); } catch { if (sh.href) { const l = d.createElement('link'); l.rel = 'stylesheet'; l.href = sh.href; d.head.appendChild(l); } } });
  d.title = 'VORA · Chat'; d.body.className = 'mpipbody'; d.body.style.fontFamily = getComputedStyle(document.body).fontFamily; document.querySelectorAll('link[rel="stylesheet"], link[rel="preconnect"]').forEach((l) => d.head.appendChild(l.cloneNode())); d.body.innerHTML = '<div id="mpip"></div><div id="toast"></div>';
  d.addEventListener('click', clique); d.addEventListener('keydown', tecla); d.addEventListener('input', digitou); d.addEventListener('change', mudou);
  PIP.addEventListener('pagehide', () => { PIP = null; PIPC = null; pipAberta = false; UI.emPip = false; desenharTudo(); });
  desenharPip();
}
function desenharPip() {
  if (!PIP || !S) return;
  const r = PIP.document.getElementById('mpip'); if (!r) return;
  const box = r.querySelector('.mmsgs'), fim = !box || box.scrollHeight - box.scrollTop - box.clientHeight < 90, top = box?.scrollTop;
  const ae = PIP.document.activeElement, foco = ae?.dataset?.txt, pos = ae?.selectionStart;
  if (PIPC && !conv(PIPC)) PIPC = null;
  UI.emPip = true;
  if (!pipAberta) {   // só a bolinha, igual à do chat; abre quando a pessoa clicar
    const n = chatNaoLidas(), u = S.convs.map((x) => ultima(x.id)).filter((m) => m && m.de !== 'eu').sort((a, b) => b.t - a.t)[0];
    r.innerHTML = `<button class="mpipbola ${n ? 'pulsa' : ''}" data-a="pipexpandir" title="Abrir o chat">${ico('mensagem', 30, 'cheio')}${n ? `<em>${n}</em>` : ''}</button>${n && u ? `<small class="mpipq">${esc(prim(pes(u.de).nome))}</small>` : ''}`;
    UI.emPip = false; return;
  }
  const c = conv(PIPC);
  if (c) lerConv(c.id);
  r.innerHTML = c ? `<div class="mpipc"><div class="mpiph"><button class="mcirc" data-a="pipvoltar" title="Voltar">${ico('voltar', 18)}</button>${cabecalho(c, true).replace(/<button class="mic" data-a="minimizar"[\s\S]*?<\/button><button class="mic" data-a="fecharmini"[\s\S]*?<\/button>/, '').replace(/<button class="mic" data-ligar[\s\S]*?<\/button><button class="mic" data-ligar[\s\S]*?<\/button>/, '').replace('data-a="expandir"', 'data-a="pipabrirvora"')}</div>${fixadas(c)}<div class="mmsgs" data-cv="${c.id}">${bolhas(c, true)}</div>${compositor(c, true)}</div>`
    : `<div class="mpipl"><div class="mltop"><h2>Chats</h2><span class="sp"></span></div><div class="mlist">${S.convs.filter((x) => !x.arq && !x.oculta).map((x) => ({ c: x, u: ultima(x.id) })).sort((a, b) => (b.c.fix - a.c.fix) || ((b.u?.t || 0) - (a.u?.t || 0))).map(({ c: x, u }) => linhaConv(x, u)).join('')}</div></div>`;
  UI.emPip = false;
  const b2 = r.querySelector('.mmsgs'); if (b2) b2.scrollTop = fim ? b2.scrollHeight : top;
  if (foco) { const t = r.querySelector(`[data-txt="${foco}"]`); if (t) { t.focus(); if (pos != null) t.setSelectionRange(pos, pos); } }
}
// com mensagem nova e a janela fechada, abre no próximo clique dentro do VORA (o navegador exige um clique)
document.addEventListener('pointerdown', () => { if (pipPendente && !PIP && S) setTimeout(abrirPip, 0); }, true);

/* ---------- eventos ---------- */
const dentro = (e) => e.target.closest?.('#mdock, #mpip');
function cvDe(el) { return el.dataset.cv || el.closest('[data-cv]')?.dataset.cv || el.closest('[data-win]')?.dataset.win || UI.conv; }
async function clique(e) {
  if (!dentro(e)) { if (UI.lanc || UI.menu || UI.pick || UI.rea) { UI.lanc = false; UI.menu = null; UI.pick = null; UI.rea = null; desenharTudo(); } return; }
  if (e.target.closest('label')) return;
  const fb = e.target.closest('[data-fecharbola]'); if (fb) { e.stopPropagation(); UI.mini = UI.mini.filter((x) => x !== fb.dataset.fecharbola); return desenharDock(); }
  const b = e.target.closest('button, [data-conv], [data-a]'); if (!b) { if (UI.menu || UI.pick || UI.rea) { UI.menu = null; UI.pick = null; UI.rea = null; desenharTudo(); } return; }
  const d = b.dataset, cid = cvDe(b), c = conv(cid);
  if (d.menuconv) { e.stopPropagation(); UI.menu = UI.menu === 'c' + d.menuconv ? null : 'c' + d.menuconv; return desenharPagina(); }
  if (d.acconv) { const [id, k] = d.acconv.split('|'), x = conv(id); UI.menu = null; if (k === 'apagarconv') return apagarConversa(x); acaoConv(x, k); return desenharTudo(); }
  if (d.conv && e.target.closest('#mpip')) { PIPC = d.conv; lerConv(d.conv); return desenharPip(); }
  if (d.conv) { UI.conv = d.conv; UI.amigos = false; UI.pesq = false; UI.achar = ''; UI.menu = null; return desenharTudo(); }
  if (d.abrirmini && e.target.closest('#mpip')) { PIPC = d.abrirmini; return desenharPip(); }
  if (d.abrirmini) return abrirMini(d.abrirmini);
  if (d.filtro) { UI.filtro = d.filtro; UI.amigos = false; return desenharPagina(); }
  if (REAL && d.aceitar) { toast(`Agora vocês são amigos: ${pes(d.aceitar).nome}`); return srv(SV.aceitarSrv(d.aceitar)); }
  if (REAL && d.recusar) return srv(SV.desfazerAmizadeSrv(d.recusar));
  if (REAL && d.adicionar) { toast('Pedido de amizade enviado.'); return srv(SV.pedirSrv(d.adicionar)); }
  if (REAL && d.conversar) { try { const cid = await SV.privadaSrv(d.conversar); await carregar(); UI.amigos = false; UI.busca = ''; return abrirMini(cid); } catch (er) { return falhou(er); } }
  if (d.aceitar) { S.recebidos = S.recebidos.filter((x) => x !== d.aceitar); S.amigos.push(d.aceitar); salvar(); toast(`Agora vocês são amigos: ${pes(d.aceitar).nome}`); return desenharTudo(); }
  if (d.recusar) { S.recebidos = S.recebidos.filter((x) => x !== d.recusar); salvar(); return desenharTudo(); }
  if (d.adicionar) { const id = d.adicionar; S.enviados.push(id); salvar(); toast('Pedido de amizade enviado.'); desenharTudo();
    return setTimeout(() => { if (!S.enviados.includes(id)) return; S.enviados = S.enviados.filter((x) => x !== id); S.amigos.push(id); salvar(); toast(`${pes(id).nome} confirmou seu pedido de amizade.`); if (S.som) som(); desenharTudo(); }, 6000); }
  if (d.conversar) { let x = S.convs.find((k) => k.tipo === 'p' && k.membros.includes(d.conversar)); if (!x) { x = { id: nid(), tipo: 'p', membros: ['eu', d.conversar], exp: 0, criada: agora(), fix: false, arq: false, mudo: 0, tema: 'coral', emoji: '👍', fixadas: [] }; S.convs.push(x); } x.oculta = false; salvar(); UI.amigos = false; UI.busca = ''; return abrirMini(x.id); }
  if (d.emo) { const [id, em] = d.emo.split('|'); UI.rasc[id] = (UI.rasc[id] || '') + em; return desenharTudo(); }
  if (REAL && d.apagafig) { e.stopPropagation(); const f = S.figs.find((x) => x.id === d.apagafig); return f && srv(SV.apagarFigSrv(f)); }
  if (d.apagafig) { e.stopPropagation(); S.figs = S.figs.filter((f) => f.id !== d.apagafig); salvar(); return desenharTudo(); }
  if (d.fig) { const [id, f] = d.fig.split('|'); UI.pick = null; const r = UI.resp[id]; delete UI.resp[id]; return enviar(id, 'eu', { tipo: 'fig', fig: f, figPath: S.figs.find((x) => x.id === f)?.path, resp: r }); }
  if (d.responder) { UI.resp[cid] = d.responder; desenharTudo(); return document.querySelector(`[data-txt="${cid}"]`)?.focus(); }
  if (d.semresp) { delete UI.resp[d.semresp]; return desenharTudo(); }
  if (d.reagirm) { e.stopPropagation(); UI.rea = UI.rea === d.reagirm ? null : d.reagirm; UI.menu = null; return desenharTudo(); }
  if (d.menumsg) { e.stopPropagation(); UI.menu = UI.menu === 'm' + d.menumsg ? null : 'm' + d.menumsg; UI.rea = null; return desenharTudo(); }
  if (REAL && d.reagir) { const [id, em] = d.reagir.split('|'), m = S.msgs.find((x) => x.id === id); UI.rea = null; return srv(SV.reagirSrv(id, em, (m?.rea[em] || []).includes('eu'))); }
  if (d.reagir) { const [id, em] = d.reagir.split('|'), m = S.msgs.find((x) => x.id === id); if (m) { Object.keys(m.rea).forEach((k) => { if (k !== em) m.rea[k] = m.rea[k].filter((x) => x !== 'eu'); }); const l = (m.rea[em] ||= []); m.rea[em] = l.includes('eu') ? l.filter((x) => x !== 'eu') : [...l, 'eu']; salvar(); } UI.rea = null; return desenharTudo(); }
  if (d.reapop) { const m = S.msgs.find((x) => x.id === d.reapop); return modal(`<h2>Reações</h2>${Object.entries(m.rea).filter(([, l]) => l.length).map(([em, l]) => l.map((id) => `<div class="mrow">${av(pes(id), 36, false)}<span class="mrt"><b>${esc(pes(id).nome)}</b></span><span style="font-size:22px">${em}</span></div>`).join('')).join('')}<div class="foot"><button class="btn" data-close>Fechar</button></div>`); }
  if (d.acmsg) { const [id, k] = d.acmsg.split('|'); UI.menu = null; return acaoMsg(c, S.msgs.find((x) => x.id === id), k); }
  if (d.irpara) { if (!UI.cheio) { UI.cheio = true; UI.conv = cid; UI.mini = UI.mini.filter((x) => x !== cid); } UI.foco = d.irpara; return desenharTudo(); }
  if (REAL && d.votar) { const [id, i] = d.votar.split('|'), m = S.msgs.find((x) => x.id === id); if (!m) return; const meus = m.opcoes.map((o, j) => (o.v.includes('eu') ? j : -1)).filter((j) => j >= 0); const k = +i; const nov = meus.includes(k) ? meus.filter((j) => j !== k) : m.multi ? [...meus, k] : [k]; return srv(SV.votarSrv(id, nov)); }
  if (d.votar) { const [id, i] = d.votar.split('|'), m = S.msgs.find((x) => x.id === id); if (m) { if (!m.multi) m.opcoes.forEach((o, j) => { if (j !== +i) o.v = o.v.filter((x) => x !== 'eu'); }); const o = m.opcoes[+i]; o.v = o.v.includes('eu') ? o.v.filter((x) => x !== 'eu') : [...o.v, 'eu']; salvar(); } return desenharTudo(); }
  if (d.mencionar) { const [id, nome] = d.mencionar.split('|'); UI.rasc[id] = (UI.rasc[id] || '').replace(/@[^@\s]*$/, '@' + nome + ' '); UI.mencao = null; desenharTudo(); return document.querySelector(`[data-txt="${id}"]`)?.focus(); }
  if (REAL && d.tema) { const [id, t] = d.tema.split('|'); return srv(SV.configSrv(id, { tema: t })); }
  if (REAL && d.emorap) { const [id, em] = d.emorap.split('|'); return srv(SV.configSrv(id, { emoji: em === '👍' ? 'like' : em })); }
  if (REAL && d.admin) { const [id, p2] = d.admin.split('|'); return srv(SV.membroSrv(id, p2, conv(id).admins.includes(p2) ? 'tiraradmin' : 'admin')); }
  if (REAL && d.remover) { const [id, p2] = d.remover.split('|'); return srv(SV.membroSrv(id, p2, 'remover')); }
  if (d.tema) { const [id, t] = d.tema.split('|'), x = conv(id); x.tema = t; sis(id, `Você mudou o tema para ${TEMAS.find((k) => k[0] === t)[1]}`); return desenharTudo(); }
  if (d.emorap) { const [id, em] = d.emorap.split('|'), x = conv(id); x.emoji = em; sis(id, `Você definiu o emoji rápido${em === 'like' ? ' como curtida' : ' como ' + em}`); return desenharTudo(); }
  if (d.admin) { const [id, p] = d.admin.split('|'), x = conv(id); x.admins = x.admins.includes(p) ? x.admins.filter((k) => k !== p) : [...x.admins, p]; sis(id, x.admins.includes(p) ? `Você tornou ${pes(p).nome} admin do grupo` : `${pes(p).nome} não é mais admin`); return desenharTudo(); }
  if (d.remover) { const [id, p] = d.remover.split('|'), x = conv(id); x.membros = x.membros.filter((k) => k !== p); x.admins = x.admins.filter((k) => k !== p); sis(id, `Você removeu ${pes(p).nome} do grupo`); return desenharTudo(); }
  if (d.ligar) return ligar(c, d.ligar);
  switch (d.a) {
    case 'enviar': return mandarTexto(cid);
    case 'rapido': { const r = UI.resp[cid]; delete UI.resp[cid]; return enviar(cid, 'eu', (!c.emoji || c.emoji === '👍' || c.emoji === 'like') ? { tipo: 'like', resp: r } : { tipo: 'txt', texto: c.emoji, resp: r }); }
    case 'emo': case 'figs': case 'mais': { const t = d.a === 'figs' ? 'fig' : d.a; e.stopPropagation(); UI.pick = UI.pick?.c === cid && UI.pick.t === t ? null : { c: cid, t }; return desenharTudo(); }
    case 'info': UI.painel = !UI.painel; return desenharPagina();
    case 'voltar': UI.conv = null; UI.painel = false; return desenharTudo();
    case 'amigos': UI.amigos = !UI.amigos; return desenharPagina();
    case 'perfil': return perfilModal();
    case 'novogrupo': return novoGrupo();
    case 'cripto': UI.cripto = !UI.cripto; return desenharTudo();
    case 'pesquisar': UI.pesq = !UI.pesq; UI.achar = ''; desenharPagina(); return document.querySelector('[data-in="achar"]')?.focus();
    case 'silenciar': return silenciar(c);
    case 'reativar': if (REAL) return srv(SV.partSrv(c.id, { mudo_ate: null })); c.mudo = 0; salvar(); selo(); return desenharTudo();
    case 'enquete': UI.pick = null; return novaEnquete(c);
    case 'audio': UI.pick = null; return gravar(cid);
    case 'audparar': return pararGravacao(true);
    case 'audcancelar': return pararGravacao(false);
    case 'destacar': UI.lanc = false; return abrirPip();
    case 'pipvoltar': PIPC = null; return desenharPip();
    case 'pipexpandir': pipAberta = true; try { PIP.resizeTo(PIP_JANELA[0], PIP_JANELA[1]); } catch { /* o navegador recusou */ } return desenharPip();
    case 'pipbola': pipAberta = false; PIPC = null; try { PIP.resizeTo(PIP_BOLA[0], PIP_BOLA[1]); } catch { /* o navegador recusou */ } return desenharPip();
    case 'pipabrirvora': window.focus(); UI.cheio = true; UI.conv = PIPC; return desenharTudo();
    case 'lancador': e.stopPropagation(); UI.lanc = !UI.lanc; return desenharDock();
    case 'expandir': UI.mini = UI.mini.filter((x) => x !== cid); UI.conv = cid; UI.cheio = true; return desenharTudo();
    case 'expandirtudo': UI.lanc = false; UI.cheio = true; return desenharTudo();
    case 'expandiramigos': UI.lanc = false; UI.cheio = true; UI.amigos = true; return desenharTudo();
    case 'recolher': UI.cheio = false; UI.painel = false; if (UI.conv) { UI.mini = [UI.conv, ...UI.mini.filter((x) => x !== UI.conv)].slice(0, 3); UI.minimiz = UI.minimiz.filter((x) => x !== UI.conv); } return desenharTudo();
    case 'minimizar': UI.minimiz.push(cid); return desenharDock();
    case 'fecharmini': UI.mini = UI.mini.filter((x) => x !== cid); return desenharDock();
    case 'desfazer': return desfazerAmizade(c);
    case 'sairgrupo': return sairGrupo(c);
  }
}
function acaoConv(c, k) {
  if (REAL) {
    const o = k === 'fixar' ? { fix: !c.fix } : k === 'arquivar' ? { arq: !c.arq } : k === 'naolida' ? (S.nl[c.id] ? { nao_lida: false, lido_ate: new Date().toISOString() } : { nao_lida: true }) : k === 'reativar' ? { mudo_ate: null }
      : k.startsWith('mudo') ? { mudo_ate: k === 'mudosempre' ? 'infinity' : new Date(agora() + (k === 'mudo1' ? 36e5 : 288e5)).toISOString() } : null;
    if (k === 'arquivar') { toast(!c.arq ? 'Conversa arquivada. Volta sozinha quando chegar mensagem nova.' : 'Conversa desarquivada.'); if (!c.arq && UI.conv === c.id) UI.conv = null; }
    if (k === 'naolida' && !S.nl[c.id] && UI.conv === c.id) UI.conv = null;
    if (o) srv(SV.partSrv(c.id, o)); return;
  }
  if (k === 'fixar') c.fix = !c.fix;
  if (k === 'arquivar') { c.arq = !c.arq; toast(c.arq ? 'Conversa arquivada. Volta sozinha quando chegar mensagem nova.' : 'Conversa desarquivada.'); if (c.arq && UI.conv === c.id) UI.conv = null; }
  if (k === 'naolida') { if (S.nl[c.id]) lerConv(c.id); else { S.nl[c.id] = 1; if (UI.conv === c.id) UI.conv = null; } }
  if (k.startsWith('mudo')) c.mudo = k === 'mudosempre' ? -1 : agora() + (k === 'mudo1' ? 36e5 : 288e5);
  if (k === 'reativar') c.mudo = 0;
  salvar(); selo();
}
function confirmar(titulo, texto, botao, ok) {
  modal(`<h2>${titulo}</h2><p>${texto}</p><div class="foot"><button class="btn" data-close>Cancelar</button><button class="btn d" id="mconf">${botao}</button></div>`);
  document.getElementById('mconf').onclick = () => { closeM(); ok(); desenharTudo(); };
}
const textoApagar = (c, oQue) => c.tipo === 'g' ? `${oQue} só para você. O grupo continua para os outros participantes.` : `<b>Isso não pode ser desfeito.</b> ${oQue} para você.`;
function apagarConversa(c) {
  confirmar('Apagar a conversa?', `Tem certeza que quer apagar a conversa com <b>${esc(nomeConv(c))}</b>? ${textoApagar(c, 'A conversa será apagada')}`, 'Apagar conversa', () => {
    if (REAL) { if (UI.conv === c.id) { UI.conv = null; UI.painel = false; } toast('Conversa apagada.'); return srv(SV.limparSrv(c.id)); }
    const ms = S.msgs.filter((m) => m.c === c.id);
    if (c.tipo === 'g') ms.forEach((m) => { (m.ocultos ||= []).push('eu'); });
    else { reter(c, ms); S.msgs = S.msgs.filter((m) => m.c !== c.id); ms.forEach((m) => { TXT.delete(m.id); MEM.delete(m.id); }); }
    c.oculta = true; c.fixadas = []; delete S.nl[c.id]; if (UI.conv === c.id) { UI.conv = null; UI.painel = false; } salvar(); selo(); toast('Conversa apagada.');
  });
}
function desfazerAmizade(c) {
  const o = outro(c);
  confirmar('Desfazer amizade?', `Você e <b>${esc(o.nome)}</b> deixam de ser amigos e a conversa é apagada. ${textoApagar(c, 'A conversa será apagada')}`, 'Desfazer amizade', () => {
    if (REAL) { UI.conv = null; UI.painel = false; return srv(Promise.all([SV.desfazerAmizadeSrv(o.id), SV.limparSrv(c.id)])); }
    const ms = S.msgs.filter((m) => m.c === c.id); reter(c, ms);
    S.amigos = S.amigos.filter((x) => x !== o.id); S.convs = S.convs.filter((x) => x.id !== c.id); S.msgs = S.msgs.filter((m) => m.c !== c.id); UI.conv = null; UI.painel = false; salvar(); selo();
  });
}
function sairGrupo(c) { confirmar('Sair do grupo?', `Você sai de <b>${esc(c.nome)}</b> e deixa de receber as mensagens.`, 'Sair do grupo', () => { if (REAL) { UI.conv = null; UI.painel = false; toast('Você saiu do grupo.'); return srv(SV.sairSrv(c.id)); } S.convs = S.convs.filter((x) => x.id !== c.id); UI.conv = null; UI.painel = false; salvar(); selo(); toast('Você saiu do grupo.'); }); }
function silenciar(c) {
  modal(`<h2>Silenciar "${esc(nomeConv(c))}"</h2><p class="sm mut">Você não recebe som nem notificação. Menções a você (@) ainda avisam.</p><div class="mlistaop">${[['mudo1', 'Por 1 hora'], ['mudo8', 'Por 8 horas'], ['mudosempre', 'Até eu reativar']].map(([k, n]) => `<button class="btn" data-k="${k}">${n}</button>`).join('')}</div><div class="foot"><button class="btn" data-close>Cancelar</button></div>`);
  document.querySelectorAll('.mlistaop [data-k]').forEach((b) => { b.onclick = () => { acaoConv(c, b.dataset.k); closeM(); desenharTudo(); }; });
}
function acaoMsg(c, m, k) {
  if (!m) return;
  if (REAL && k === 'salvarfig') { toast('Figurinha salva nas suas figurinhas.'); return m.path && srv(SV.salvarFigSrv(m.path)); }
  if (REAL && k === 'fixarmsg') return srv(SV.fixarMsgSrv(c.id, m.id, (c.fixadas || []).includes(m.id)));
  if (k === 'salvarfig') { const u = fig(m.fig).match(/src="([^"]+)"/); if (u && !S.figs.some((f) => f.id === m.fig)) { S.figs.unshift({ id: m.fig, url: u[1] }); salvar(); } return toast('Figurinha salva nas suas figurinhas.'); }
  if (k === 'copiar') { navigator.clipboard?.writeText(TXT.get(m.id) || ''); return toast('Copiado.'); }
  if (k === 'fixarmsg') { c.fixadas ||= []; const ja = c.fixadas.includes(m.id); c.fixadas = ja ? c.fixadas.filter((x) => x !== m.id) : [...c.fixadas, m.id]; sis(c.id, ja ? 'Você desafixou uma mensagem' : 'Você fixou uma mensagem'); return desenharTudo(); }
  if (k === 'apagar') {
    const aviso = '<b>Não pode ser desfeito.</b>';
    modal(`<h2>Remover mensagem?</h2><p class="sm">${m.de === 'eu' ? '"Para todos" apaga para todo mundo da conversa. "Para você" some só da sua tela.' : 'Some só da sua tela.'}</p><p class="sm mut">${aviso}</p><div class="mlistaop">${m.de === 'eu' ? '<button class="btn d" id="aptodos">Remover para todos</button>' : ''}<button class="btn" id="apmim">Remover para você</button></div><div class="foot"><button class="btn" data-close>Cancelar</button></div>`);
    document.getElementById('apmim').onclick = () => { if (REAL) { closeM(); return srv(SV.ocultarSrv(m.id)); } reter(c, [m]); (m.ocultos ||= []).push('eu'); salvar(); closeM(); desenharTudo(); };
    const at = document.getElementById('aptodos'); if (at) at.onclick = () => { if (REAL) { closeM(); return srv(SV.apagarSrv(m.id)); } reter(c, [m]); m.apagada = true; delete m.enc; TXT.delete(m.id); MEM.delete(m.id); m.tipo = 'txt'; salvar(); closeM(); desenharTudo(); };
    return;
  }
  if (k === 'encaminhar') {
    modal(`<h2>Encaminhar</h2><div class="mfw">${S.convs.filter((x) => !x.arq && !x.oculta).map((x) => `<label class="mrow">${avConv(x, 40)}<span class="mrt"><b>${esc(nomeConv(x))}</b></span><input type="checkbox" value="${x.id}" style="width:auto"></label>`).join('')}</div><div class="foot"><button class="btn" data-close>Cancelar</button><button class="btn p" id="mfwok">Enviar</button></div>`, true);
    document.getElementById('mfwok').onclick = async () => {
      const ids = [...document.querySelectorAll('.mfw input:checked')].map((x) => x.value); if (!ids.length) return toast('Escolha pelo menos uma conversa.');
      closeM(); for (const id of ids) { const novo = await enviar(id, 'eu', { path: m.path, figPath: m.tipo === 'fig' ? m.path : undefined, tipo: m.tipo, texto: m.tipo === 'txt' ? TXT.get(m.id) : undefined, fig: m.fig, nome: m.nome, tam: m.tam, pergunta: m.pergunta, multi: m.multi, opcoes: m.opcoes ? m.opcoes.map((o) => ({ t: o.t, v: [] })) : undefined, enc2: true }); if (MEM.get(m.id)) MEM.set(novo.id, MEM.get(m.id)); }
      toast(`Encaminhada para ${ids.length} conversa${ids.length > 1 ? 's' : ''}.`); desenharTudo();
    };
  }
}
function tecla(e) {
  const t = e.target; if (!t.dataset?.txt) return;
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (UI.mencao?.c === t.dataset.txt) { const b = document.querySelector('.mmenpop button'); if (b) return b.click(); } mandarTexto(t.dataset.txt); }
  if (e.key === 'Escape') { if (UI.mencao || UI.pick) { UI.mencao = null; UI.pick = null; return desenharTudo(); } if (UI.cheio && t.closest('#chatapp')) document.querySelector('#mdock [data-a="recolher"]')?.click(); }
}
function escFecha(e) { if (e.key === 'Escape' && (UI.menu || UI.rea || UI.lanc)) { UI.menu = null; UI.rea = null; UI.lanc = false; return desenharTudo(); } if (e.key === 'Escape' && UI.cheio && !document.getElementById('ov')?.classList.contains('on') && !e.target.dataset?.txt) document.querySelector('#mdock [data-a="recolher"]')?.click();
}
function digitou(e) {
  const t = e.target;
  if (t.dataset?.in === 'busca' || t.dataset?.in === 'achar') { const k = t.dataset.in; UI[k] = t.value; desenharPagina(); const i = document.querySelector(`[data-in="${k}"]`); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } return; }
  if (!t.dataset?.txt) return;
  const id = t.dataset.txt, antes = !!(UI.rasc[id] || '').trim(); UI.rasc[id] = t.value;
  if (REAL && t.value && (!UI.tDigEnv || agora() - UI.tDigEnv > 2500)) { UI.tDigEnv = agora(); SV.avisarDigitando(id); }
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
    t.value = '';
    if (REAL) { toast('Enviando…'); return enviar(cid, 'eu', { tipo: f.type.startsWith('image/') ? 'img' : 'arq', nome: f.name, tam: f.size, resp: r }, f); }
    const url = URL.createObjectURL(f), m = await enviar(cid, 'eu', { tipo: f.type.startsWith('image/') ? 'img' : 'arq', nome: f.name, tam: f.size, resp: r }); MEM.set(m.id, url); desenharTudo();
  }
  if (t.dataset.novafig && t.files[0]) { const cid = t.dataset.novafig, f = t.files[0]; t.value = ''; return criarFigurinha(f, cid); }
  if (REAL && t.dataset.exp) return srv(SV.configSrv(t.dataset.exp, { exp: +t.value }));
  if (REAL && t.dataset.add && t.value) return srv(SV.membroSrv(t.dataset.add, t.value, 'adicionar'));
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
  <div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Criar grupo</button></div></form>`, true);
  document.getElementById('ngb').oninput = (e) => document.querySelectorAll('#ngl [data-n]').forEach((l) => { l.style.display = l.dataset.n.includes(e.target.value.toLowerCase()) ? '' : 'none'; });
  document.getElementById('fng').onsubmit = (ev) => {
    ev.preventDefault(); const ms = [...document.querySelectorAll('#ngl input:checked')].map((x) => x.value); if (!ms.length) return toast('Escolha pelo menos uma pessoa.');
    if (REAL) { (async () => { try { const cid = await SV.grupoSrv(document.getElementById('ngn').value.trim(), ms, +document.getElementById('nge').value); closeM(); await carregar(); abrirMini(cid); } catch (er) { falhou(er); } })(); return; }
    const c = { id: nid(), tipo: 'g', nome: document.getElementById('ngn').value.trim(), membros: ['eu', ...ms], admins: ['eu'], criador: 'eu', exp: +document.getElementById('nge').value, criada: agora(), fix: false, arq: false, mudo: 0, tema: 'coral', emoji: '👍', fixadas: [] };
    S.convs.push(c); sis(c.id, 'Você criou o grupo.'); if (c.exp) sis(c.id, `Mensagens temporárias: ${expNome(c.exp)}`);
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
// figurinha a partir de uma imagem: recorte quadrado, cantos arredondados, contorno branco e legenda opcional
function criarFigurinha(arq, cid) {
  const img = new Image(), url = URL.createObjectURL(arq);
  img.onload = () => {
    const st = { zoom: 1, x: 0.5, y: 0.5, legenda: '', forma: 'arred' };
    modal(`<h2>Criar figurinha</h2><div class="mfcria"><canvas id="mfcv" width="320" height="320"></canvas><div class="mfopc">
      <label class="f">Legenda (opcional)<input id="mfleg" maxlength="24" placeholder="Ex.: Bora, time!"></label>
      <label class="f">Zoom<input type="range" id="mfzoom" min="1" max="3" step="0.05" value="1"></label>
      <label class="f">Posição horizontal<input type="range" id="mfx" min="0" max="1" step="0.01" value="0.5"></label>
      <label class="f">Posição vertical<input type="range" id="mfy" min="0" max="1" step="0.01" value="0.5"></label>
      <div class="f"><span>Formato</span><div class="seg" id="mfforma" style="margin-top:6px"><button type="button" class="on" data-v="arred">Arredondado</button><button type="button" data-v="circ">Círculo</button><button type="button" data-v="livre">Sem moldura</button></div></div></div></div>
      <div class="foot"><button class="btn" data-close>Cancelar</button><button class="btn" id="mfsalvar">Só salvar</button><button class="btn p" id="mfenviar">Salvar e enviar</button></div>`, true);
    const cv = document.getElementById('mfcv'), g = cv.getContext('2d');
    const desenhar = () => {
      const S0 = 320, pad = st.forma === 'livre' ? 0 : 10, r = Math.min(img.width, img.height) / st.zoom, sx = (img.width - r) * st.x, sy = (img.height - r) * st.y;
      g.clearRect(0, 0, S0, S0); g.save();
      const forma = (inset) => { g.beginPath(); if (st.forma === 'circ') g.arc(S0 / 2, S0 / 2, S0 / 2 - inset, 0, Math.PI * 2); else if (st.forma === 'arred') g.roundRect(inset, inset, S0 - inset * 2, S0 - inset * 2, 54 - inset); else g.rect(inset, inset, S0 - inset * 2, S0 - inset * 2); };
      if (pad) { forma(0); g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 8; g.fill(); g.shadowBlur = 0; }
      forma(pad); g.clip(); g.drawImage(img, sx, sy, r, r, pad, pad, S0 - pad * 2, S0 - pad * 2); g.restore();
      if (st.legenda) { g.font = '800 34px system-ui, sans-serif'; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = 8; g.strokeStyle = '#111116'; g.fillStyle = '#fff'; g.strokeText(st.legenda, S0 / 2, S0 - 34); g.fillText(st.legenda, S0 / 2, S0 - 34); }
    };
    desenhar();
    document.getElementById('mfleg').oninput = (e) => { st.legenda = e.target.value; desenhar(); };
    document.getElementById('mfzoom').oninput = (e) => { st.zoom = +e.target.value; desenhar(); };
    document.getElementById('mfx').oninput = (e) => { st.x = +e.target.value; desenhar(); };
    document.getElementById('mfy').oninput = (e) => { st.y = +e.target.value; desenhar(); };
    document.getElementById('mfforma').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; st.forma = b.dataset.v; document.querySelectorAll('#mfforma button').forEach((x) => x.classList.toggle('on', x === b)); desenhar(); };
    const guardar = async () => {
      if (REAL) { const blob = await new Promise((ok) => cv.toBlob(ok, 'image/webp', 0.85)); const f = await SV.figuraSrv(blob); S.figs.unshift({ ...f, rid: f.id.slice(2) }); S.figsVistas[f.id] = f.url; recarregar(); return f; }
      const id = 'u:' + nid(), dado = cv.toDataURL('image/webp', 0.85); S.figs.unshift({ id, url: dado }); salvar(); return { id };
    };
    document.getElementById('mfsalvar').onclick = async () => { try { await guardar(); } catch (er) { return falhou(er); } closeM(); toast('Figurinha criada.'); UI.pick = { c: cid, t: 'fig' }; desenharTudo(); };
    document.getElementById('mfenviar').onclick = async () => { let f; try { f = await guardar(); } catch (er) { return falhou(er); } closeM(); UI.pick = null; const r = UI.resp[cid]; delete UI.resp[cid]; enviar(cid, 'eu', { tipo: 'fig', fig: f.id, figPath: f.path, resp: r }); };
    URL.revokeObjectURL(url);
  };
  img.src = url;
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
  g.rec.onstop = async () => { g.st.getTracks().forEach((t) => t.stop()); if (env && g.partes.length && REAL) { const r = UI.resp[g.c]; delete UI.resp[g.c]; return enviar(g.c, 'eu', { tipo: 'aud', nome: 'audio.webm', resp: r }, new Blob(g.partes, { type: g.rec.mimeType })); } if (env && g.partes.length) { const url = URL.createObjectURL(new Blob(g.partes, { type: g.rec.mimeType })), r = UI.resp[g.c]; delete UI.resp[g.c]; const m = await enviar(g.c, 'eu', { tipo: 'aud', resp: r }); MEM.set(m.id, url); } desenharTudo(); };
  g.rec.stop();
}

/* ---------- chamadas de voz e vídeo ----------
   Na demonstração as outras pessoas são simuladas. No sistema, por enquanto, só STO e T.I. ligam (entre si). */
const LIGA = ['admin', 'ti'], PAPEL_LIGA = ['STO', 'T.I.'];
const usaLigacoes = () => !REAL || LIGA.includes(CTX?.perfil?.perfil);
function podeLigar(c) {
  if (!c || !usaLigacoes()) return false;
  return !REAL || c.membros.filter((x) => x !== 'eu').every((id) => PAPEL_LIGA.includes(pes(id).papel));
}
const fmtDur = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
async function abrirReal(c, tipo, id) {
  chamada = { real: true, id, c, tipo, ps: c.membros.filter((x) => x !== 'eu'), con: {}, ini: null, mic: true, cam: tipo === 'video', st: null, rem: {}, est: {}, els: {}, aud: {}, antes: S.eu.status };
  const k = chamada;
  const ov = document.createElement('div'); ov.id = 'mcall'; ov.className = 'mcall'; ov.style.setProperty('--g', grad(c)); document.body.appendChild(ov);
  let aud = document.getElementById('mcaud'); if (!aud) { aud = document.createElement('div'); aud.id = 'mcaud'; aud.hidden = true; document.body.appendChild(aud); }
  try { k.st = await navigator.mediaDevices.getUserMedia({ audio: true, video: tipo === 'video' }); }
  catch { try { k.st = await navigator.mediaDevices.getUserMedia({ audio: true }); k.cam = false; toast('Sem acesso à câmera: a chamada segue só com voz.'); } catch { toast('Sem acesso ao microfone.'); } }
  ov.addEventListener('click', cliqueChamada); ov.addEventListener('change', (e) => e.stopPropagation());
  telaChamada();
  try {
    k.sala = await LIG.entrarSala({
      chamadaId: id, eu: CTX.perfil.id, stream: k.st,
      aoRemoto: (sid, st) => { if (chamada !== k) return; const pid = SV.idLocal(sid); k.rem[pid] = st; k.con[pid] = true; if (!k.ini) k.ini = agora(); telaChamada(true); },
      aoConectou: (sid) => { if (chamada !== k) return; const pid = SV.idLocal(sid); k.con[pid] = true; if (!k.ini) k.ini = agora(); telaChamada(true); },
      aoSaiu: (sid) => { if (chamada !== k) return; const pid = SV.idLocal(sid); delete k.rem[pid]; k.con[pid] = false; k.aud[pid]?.remove(); delete k.aud[pid]; delete k.els[pid]; telaChamada(true); },
      aoEstado: (sid, e) => { if (chamada !== k) return; k.est[SV.idLocal(sid)] = e; telaChamada(true); },
    });
    k.sala.estado({ mic: k.mic, cam: k.cam && !!k.st?.getVideoTracks().length, tela: false });
  } catch (e) { toast(e?.message || 'Não foi possível conectar a ligação.'); return encerrar(); }
  k.tick = setInterval(() => { if (chamada !== k) return; const t = document.querySelector('#mcall [data-tt]'); if (t) t.textContent = k.ini ? fmtDur(Math.floor((agora() - k.ini) / 1000)) : 'Chamando…'; }, 1000);
  // ninguém atendeu em 45 s
  k.espera = setTimeout(() => { if (chamada === k && !k.ini) { toast('Ninguém atendeu.'); encerrar(); } }, 45e3);
}
// mídia das outras pessoas: o som fica num lugar fixo (não corta ao redesenhar); o vídeo é preso no quadro da pessoa
function prenderMidia() {
  const k = chamada; if (!k?.real) return;
  const aud = document.getElementById('mcaud');
  for (const [pid, st] of Object.entries(k.rem)) {
    if (!k.aud[pid]) { const a = document.createElement('audio'); a.autoplay = true; a.srcObject = st; aud.appendChild(a); a.play().catch(() => {}); k.aud[pid] = a; }
    else if (k.aud[pid].srcObject !== st) k.aud[pid].srcObject = st;
    const e = k.est[pid] || {}, vt = (e.cam !== false || e.tela) && st.getVideoTracks().find((t) => t.readyState === 'live' && !t.muted);
    const lugar = document.querySelector(`#mcall [data-v="${pid}"]`); if (!lugar) continue;
    lugar.closest('.mct')?.classList.toggle('comv', !!vt);
    if (!vt) continue;
    let v = k.els[pid]; if (!v) { v = document.createElement('video'); v.autoplay = true; v.muted = true; v.playsInline = true; k.els[pid] = v; }
    if (v.srcObject !== st) v.srcObject = st;
    if (v.parentNode !== lugar) { lugar.appendChild(v); v.play().catch(() => {}); }
  }
}
function cliqueChamada(e) {
  const b = e.target.closest('button'); if (!b || !chamada) return; const k = chamada;
  if (b.dataset.cc === 'mic') { k.mic = !k.mic; k.st?.getAudioTracks().forEach((t) => { t.enabled = k.mic; }); k.sala?.estado({ mic: k.mic }); }
  if (b.dataset.cc === 'cam') {
    if (k.tipo !== 'video' || !k.st?.getVideoTracks().length) return paraVideo();
    k.cam = !k.cam; k.st.getVideoTracks().forEach((t) => { t.enabled = k.cam; }); k.sala?.estado({ cam: k.cam });
  }
  if (b.dataset.cc === 'fim') return encerrar();
  if (b.dataset.cc === 'tela') return compartilhar();
  telaChamada(true);
}
/* chamada chegando */
let tocando = null;
function somToque() {
  try {
    const ac = (somToque.ac ||= new (window.AudioContext || window.webkitAudioContext)()); ac.resume?.();
    const t0 = ac.currentTime;
    [[523, 0], [659, 0.18], [784, 0.36]].forEach(([f, d]) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.2, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.3); o.connect(g).connect(ac.destination); o.start(t0 + d); o.stop(t0 + d + 0.32); });
  } catch { /* sem som */ }
}
function fecharToque() { if (!tocando) return; clearInterval(tocando.som); clearTimeout(tocando.fim); tocando.n?.close?.(); document.getElementById('mring')?.remove(); tocando = null; }
async function chegouChamada(ch) {
  if (!ch || ch.status !== 'tocando' || chamada?.id === ch.id || tocando?.id === ch.id) return;
  if (chamada) { LIG.estado(ch.id, 'recusou'); return; }   // já em outra ligação: ocupado
  const c = conv(ch.conversa_id); if (!c) { await carregar(); }
  const cv = conv(ch.conversa_id); if (!cv) return;
  fecharToque();
  const quem = pes(SV.idLocal(ch.de)), tipo = ch.video ? 'video' : 'voz';
  tocando = { id: ch.id };
  const r = document.createElement('div'); r.id = 'mring'; r.className = 'mring';
  r.innerHTML = `${av(quem, 52, false)}<div class="mringt"><b>${esc(cv.tipo === 'g' ? nomeConv(cv) : quem.nome)}</b><small>${tipo === 'video' ? 'Chamada de vídeo' : 'Ligação de voz'}${cv.tipo === 'g' ? ' · ' + esc(quem.nome) : ''}</small></div>
    <button class="mrno" data-rg="nao" title="Recusar">${ico('desligar', 22)}</button><button class="mrsim" data-rg="sim" title="Atender">${ico(tipo === 'video' ? 'video' : 'fone', 22)}</button>`;
  document.body.appendChild(r);
  r.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-rg]'); if (!b) return; const id = tocando?.id; fecharToque(); if (!id) return;
    if (b.dataset.rg === 'nao') return LIG.estado(id, 'recusou');
    const { error } = await LIG.estado(id, 'dentro'); if (error) return toast(error.message);
    abrirReal(cv, tipo, id);
  });
  somToque(); tocando.som = setInterval(somToque, 2200);
  tocando.fim = setTimeout(fecharToque, 45e3);
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try { tocando.n = new Notification(`${quem.nome} está ligando`, { body: tipo === 'video' ? 'Chamada de vídeo' : 'Ligação de voz', tag: 'lig-' + ch.id, requireInteraction: true }); tocando.n.onclick = () => { window.focus(); }; } catch { /* ok */ }
  }
}
async function mudouChamada(t, row) {
  if (!row) return;
  if (t === 'part' && row.perfil_id === CTX.perfil.id && row.estado === 'tocando') return chegouChamada(await LIG.chamadaDe(row.chamada_id));
  if (t === 'part' && chamada?.real && row.chamada_id === chamada.id && row.perfil_id !== CTX.perfil.id && row.estado === 'recusou' && chamada.c.tipo !== 'g' && !chamada.ini) { toast('Ligação recusada.'); return encerrar(true); }
  if (t === 'cham' && row.status === 'encerrada') {
    if (tocando?.id === row.id) fecharToque();
    if (chamada?.real && chamada.id === row.id) encerrar(true);
  }
}
function vigiarLigacoes() {
  if (!REAL || !usaLigacoes()) return;
  LIG.ouvirChamadas((t, row) => { mudouChamada(t, row).catch(() => {}); });
  LIG.tocandoParaMim(CTX.perfil.id).then((l) => l[0] && chegouChamada(l[0])).catch(() => {});
}

async function ligar(c, tipo) {
  if (!c) return; if (chamada) return toast('Já existe uma chamada em andamento.');
  if (REAL) {
    if (!podeLigar(c)) return;
    let id; try { id = await LIG.ligar(c.id, tipo === 'video'); } catch (e) { return toast(e?.message || 'Não foi possível ligar.'); }
    return abrirReal(c, tipo, id);
  }
  const ps = c.membros.filter((x) => x !== 'eu');
  chamada = { c, tipo, ps, con: {}, ini: null, mic: true, cam: tipo === 'video', st: null, antes: S.eu.status };
  S.eu.status = 'ligacao'; salvar();
  const ov = document.createElement('div'); ov.id = 'mcall'; ov.className = 'mcall'; ov.style.setProperty('--g', grad(c)); document.body.appendChild(ov);
  try { chamada.st = await navigator.mediaDevices.getUserMedia({ audio: true, video: tipo === 'video' }); } catch { toast(tipo === 'video' ? 'Sem acesso à câmera/microfone: a chamada segue sem sua imagem.' : 'Sem acesso ao microfone.'); }
  ps.forEach((p, i) => setTimeout(() => { if (!chamada) return; chamada.con[p] = true; if (!chamada.ini) chamada.ini = agora(); telaChamada(); }, 2200 + i * 900));
  chamada.tm = setInterval(() => { if (!chamada) return; chamada.fala = ps[Math.floor(Math.random() * ps.length)]; telaChamada(); }, 1400);
  ov.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || !chamada) return;
    if (b.dataset.cc === 'mic') { chamada.mic = !chamada.mic; chamada.st?.getAudioTracks().forEach((t) => { t.enabled = chamada.mic; }); }
    if (b.dataset.cc === 'cam') { if (chamada.tipo !== 'video') return paraVideo(); chamada.cam = !chamada.cam; chamada.st?.getVideoTracks().forEach((t) => { t.enabled = chamada.cam; }); }
    if (b.dataset.cc === 'fim') return encerrar();
    if (b.dataset.cc === 'tela') return compartilhar();
    telaChamada(); });
  ov.addEventListener('change', (e) => { if (e.target.id === 'mcadd' && e.target.value) { const id = e.target.value; chamada.ps.push(id); setTimeout(() => { if (chamada) { chamada.con[id] = true; telaChamada(); } }, 1500); telaChamada(); } });
  telaChamada();
}
// ligação de voz vira chamada de vídeo ao ligar a câmera
async function paraVideo() {
  const k = chamada; if (!k) return;
  try {
    const v = await navigator.mediaDevices.getUserMedia({ video: true }); const tr = v.getVideoTracks()[0];
    if (k.st) k.st.addTrack(tr); else k.st = v;
    k.tipo = 'video'; k.cam = true; k.virouVideo = true; document.getElementById('mcall').dataset.n = ''; toast('A ligação virou chamada de vídeo.');
    if (k.real) { if (!k.tela) k.sala?.video(tr); k.sala?.estado({ cam: true }); LIG.marca(k.id, 'video'); }
    telaChamada();
  } catch { toast('Sem acesso à câmera.'); }
}
// compartilhar a tela (apresentações)
async function compartilhar() {
  const k = chamada; if (!k) return;
  if (k.tela) return pararTela();
  if (!navigator.mediaDevices?.getDisplayMedia) return toast('Este navegador não compartilha a tela.');
  try {
    k.tela = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    k.tela.getVideoTracks()[0].onended = () => pararTela();
    if (k.real) { k.sala?.video(k.tela.getVideoTracks()[0]); k.sala?.estado({ tela: true }); LIG.marca(k.id, 'tela'); }
    k.apresentou = true; telaChamada(); toast('Você está apresentando a sua tela.');
  } catch { /* cancelou a escolha */ }
}
function pararTela() { const k = chamada; if (!k?.tela) return; k.tela.getTracks().forEach((t) => t.stop()); k.tela = null; if (k.real) { k.sala?.video(k.st?.getVideoTracks()[0] || null); k.sala?.estado({ tela: false }); } telaChamada(); }
function telaChamada(forcar) {
  const ov = document.getElementById('mcall'); if (!ov || !chamada) return;
  const k = chamada, dur = k.ini ? Math.floor((agora() - k.ini) / 1000) : 0, tt = k.ini ? `${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, '0')}` : 'Chamando…';
  const fora = k.real ? [] : S.amigos.filter((x) => !k.ps.includes(x)), temCam = k.tipo === 'video' && k.st?.getVideoTracks().length;
  const tiles = k.ps.map((id) => {
    const e = (k.est || {})[id] || {}, sub = !k.con[id] ? (k.real && k.ini ? 'fora da ligação' : 'chamando…') : k.real ? (e.tela ? 'apresentando a tela' : e.cam ? '' : 'câmera desligada') : (k.tipo === 'video' ? 'câmera desligada (simulado)' : 'conectado');
    return `<div class="mct ${k.fala === id && k.con[id] ? 'fala' : ''} ${k.con[id] ? '' : 'esp'} ${e.tela ? 'palco' : ''}">${k.real ? `<div class="mctv" data-v="${id}"></div>` : ''}${av(pes(id), k.tela ? 40 : k.ps.length > 2 ? 72 : 110, false)}<b>${esc(pes(id).nome)}${k.real && e.mic === false ? ` <i class="mcmut">${ico('micOff', 13)}</i>` : ''}</b><small>${sub}</small></div>`;
  }).join('');
  const chave = `${k.ps.length}|${!!k.tela}|${k.tipo}`;
  if (ov.dataset.n !== chave) {
    ov.dataset.n = chave;
    ov.innerHTML = `<div class="mctop"><b>${esc(nomeConv(k.c))}</b><span data-tt>${tt}</span><small>${k.tipo === 'video' ? 'Chamada de vídeo' : 'Ligação de voz'} · ${ico('cadeado', 13)} criptografada${k.real ? '' : ' · demonstração'}</small></div>
    ${k.tela ? `<div class="mcpalco"><video data-tela autoplay muted playsinline></video><span class="mcbadge">${ico('tela', 14)} Você está apresentando para ${k.ps.length} pessoa${k.ps.length > 1 ? 's' : ''} <button data-cc="tela">Parar</button></span></div>` : ''}
    <div class="mcgrid ${k.tela ? 'faixa' : ''}" data-grid>${tiles}</div>
    <div class="mcme" data-me>${temCam ? '<video data-cam autoplay muted playsinline></video>' : ''}<span class="mcmeav">${av(pes('eu'), 56, false)}</span><small>Você</small><i class="mcmudo">${ico('micOff', 14)}</i></div>
    <div class="mcbar"><button data-cc="mic" title="Microfone"></button><button data-cc="cam" title="${k.tipo === 'video' ? 'Câmera' : 'Ligar a câmera (vira chamada de vídeo)'}"></button><button data-cc="tela" title="Compartilhar a tela"></button>
    ${fora.length ? `<label class="mcadd" title="Adicionar pessoa">${ico('addPessoa', 24)}<select id="mcadd"><option value="">Adicionar</option>${fora.map((id) => `<option value="${id}">${esc(pes(id).nome)}</option>`).join('')}</select></label>` : ''}<button data-cc="fim" class="fim" title="Encerrar">${ico('desligar', 26)}</button></div>`;
    const vc = ov.querySelector('[data-cam]'); if (vc && k.st) vc.srcObject = k.st;
    const vt = ov.querySelector('[data-tela]'); if (vt && k.tela) vt.srcObject = k.tela;
  } else if (!k.real || forcar) { ov.querySelector('[data-grid]').innerHTML = tiles; ov.querySelector('[data-tt]').textContent = tt; }
  if (k.real) prenderMidia();
  const me = ov.querySelector('[data-me]'); me.classList.toggle('semcam', !(temCam && k.cam)); me.classList.toggle('mudo', !k.mic);
  ov.querySelectorAll('.mcbar [data-cc]').forEach((b) => {
    const c = b.dataset.cc;
    if (c === 'mic') { b.classList.toggle('off', !k.mic); b.innerHTML = ico(k.mic ? 'mic' : 'micOff', 24); b.title = k.mic ? 'Desligar microfone' : 'Ligar microfone'; }
    if (c === 'cam') { const on = k.tipo === 'video' && k.cam; b.classList.toggle('off', k.tipo === 'video' && !k.cam); b.innerHTML = ico(on ? 'video' : 'videoOff', 24); b.title = k.tipo !== 'video' ? 'Ligar a câmera (vira chamada de vídeo)' : on ? 'Desligar câmera' : 'Ligar câmera'; }
    if (c === 'tela') { b.classList.toggle('ativo', !!k.tela); b.innerHTML = ico(k.tela ? 'telaOff' : 'tela', 24); b.title = k.tela ? 'Parar de apresentar' : 'Compartilhar a tela'; }
  });
}
function encerrar(deFora) {
  const k = chamada; if (!k) return; chamada = null; clearInterval(k.tm);
  if (k.real) {
    clearInterval(k.tick); clearTimeout(k.espera); k.sala?.sair(); if (!deFora) LIG.estado(k.id, 'saiu');
    k.st?.getTracks().forEach((t) => t.stop()); k.tela?.getTracks().forEach((t) => t.stop());
    document.getElementById('mcall')?.remove(); document.getElementById('mcaud')?.remove();
    return recarregar();
  }
  k.st?.getTracks().forEach((t) => t.stop()); k.tela?.getTracks().forEach((t) => t.stop()); document.getElementById('mcall')?.remove();
  S.eu.status = k.antes === 'ligacao' ? 'disponivel' : k.antes;
  const dur = k.ini ? Math.floor((agora() - k.ini) / 1000) : 0;
  S.msgs.push({ id: nid(), c: k.c.id, de: 'eu', t: agora(), tipo: 'cham', _s: `${k.virouVideo ? 'Ligação de voz que virou vídeo' : k.tipo === 'video' ? 'Chamada de vídeo' : 'Ligação de voz'}${k.ps.length > 1 ? ' em grupo' : ''}${k.apresentou ? ' com apresentação de tela' : ''} · ${dur ? `${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, '0')}` : 'não atendida'}` });
  salvar(); desenharTudo();
}
