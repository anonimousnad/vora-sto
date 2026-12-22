/* Cronômetro: o STO ou o suporte solta (relógio flutuante na tela deles; padrão 40 min) e a contagem aparece
   para todos, em destaque para agentes e closers. Quem colocar uma conta com horário dentro do cronômetro ganha o prêmio
   (a apuração é no banco, pela data e hora da conta na planilha; o ganhador entra em Promoções → A validar)
   e recebe um aviso na tela quando o prêmio aparece. */
import { sb } from './sb.js';
import { esc, toast, today } from './ui.js';
import { aviso } from './avisos.js';

const RELOGIO = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 2h6"/><path d="M12 2v3"/><circle cx="12" cy="14" r="8"/><path d="M12 14V9.5"/><circle cx="12" cy="14" r="0.6" fill="currentColor"/></svg>';
const brl = (v) => 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
let CTX = null, A = null, desvio = 0, tick = null, tPoll = null, pronto = false, EQS = null, fimVisto = null;

const solta = () => ['admin', 'suporte'].includes(CTX?.perfil?.perfil);
const veTopo = () => ['agente', 'closer', 'lider'].includes(CTX?.perfil?.perfil);   // a contagem no topo: agentes, closers e heads
const agora = () => Date.now() + desvio;
const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `${h ? h + ':' + String(m).padStart(2, '0') : m}:${String(s % 60).padStart(2, '0')}`; };

export function iniciarRelampago(ctx) {
  CTX = ctx;
  if (!ctx?.perfil || ctx.perfil.perfil === 'candidato') return;
  if (pronto) return; pronto = true;
  if (solta()) botao();
  liberarSom();
  buscar();
  // na hora em que alguém solta ou encerra, a tela de todos fica sabendo (sem esperar a próxima consulta)
  try { sb.channel('relampago').on('postgres_changes', { event: '*', schema: 'public', table: 'promocoes', filter: 'tipo=eq.relampago' }, () => buscar()).subscribe(); } catch { /* ok */ }
  tPoll = setInterval(buscar, 60000);   // o aviso na hora vem pelo realtime; isto é só reserva
  document.addEventListener('visibilitychange', () => { if (!document.hidden) buscar(); });
}

async function buscar() {
  if (document.hidden) return;   // aba escondida: confere quando voltar (visibilitychange)
  const { data, error } = await sb.rpc('relampago_ativo');
  if (error) return;
  const x = Array.isArray(data) ? data[0] : data;
  if (x?.agora) desvio = new Date(x.agora).getTime() - Date.now();
  const antes = A; A = x?.id ? { ...x, fimMs: new Date(x.fim).getTime() } : null;
  if (A && (!antes || antes.id !== A.id) && (veTopo() || solta())) somUmaVez(A);
  if (!A && antes && agora() >= antes.fimMs - 2000) esgotou(antes);
  desenhar();
  clearInterval(tick); if (A) tick = setInterval(passo, 250);
  premios();
}

/* aviso na tela para quem bateu o cronômetro (agente ou closer), uma vez por prêmio */
let ultPremio = 0;
async function premios() {
  const ag = CTX.perfil.agente_id;
  if (!ag || !['agente', 'closer'].includes(CTX.perfil.perfil) || Date.now() - ultPremio < 55000) return;
  ultPremio = Date.now();
  const d = new Date(today() + 'T12:00:00'); d.setDate(d.getDate() - 3);
  const { data } = await sb.from('promo_registros').select('id, valor, detalhe, status, promocoes!inner(tipo)')
    .eq('promocoes.tipo', 'relampago').eq('agente_id', ag).gte('referencia', d.toISOString().slice(0, 10)).not('status', 'in', '(recusada,cancelada)')
    .then((r) => r, () => ({ data: [] }));
  let vistos = []; try { vistos = JSON.parse(localStorage.getItem('sto.relampago.premios') || '[]'); } catch { /* ok */ }
  const novos = (data || []).filter((r) => !vistos.includes(r.id));
  if (!novos.length) return;
  for (const r of novos) aviso('Você bateu o cronômetro!', `Ganhou ${brl(r.valor)}. ${r.detalhe || ''} É pago depois de validado.`, 'eu', 'venda');
  somInicio();
  try { localStorage.setItem('sto.relampago.premios', JSON.stringify([...vistos, ...novos.map((r) => r.id)].slice(-50))); } catch { /* ok */ }
}
function passo() {
  if (!A) return clearInterval(tick);
  const r = A.fimMs - agora();
  document.querySelectorAll('[data-relt]').forEach((e) => { e.textContent = mmss(r); });
  document.getElementById('relamp')?.classList.toggle('fim', r <= 60000);
  if (r <= 0) { const v = A; A = null; clearInterval(tick); esgotou(v); desenhar(); }
}
function esgotou(v) {
  if (fimVisto === v.id) return; fimVisto = v.id;
  if (solta()) { toast('Cronômetro encerrado.'); return; }
  if (!veTopo()) return;
  const b = document.createElement('div'); b.id = 'relampfim'; b.className = 'relamp acabou';
  b.innerHTML = `<span class="relico">${RELOGIO}</span><div><b>Tempo esgotado!</b><small>Cronômetro encerrado.</small></div>`;
  document.getElementById('relampfim')?.remove(); document.body.appendChild(b);
  setTimeout(() => b.remove(), 8000);
}

function desenhar() {
  let el = document.getElementById('relamp');
  // STO e suporte veem a contagem só no relógio do canto; a faixa no topo é para agentes, closers e heads
  if (!A || !veTopo()) { el?.remove(); atualizarBotao(); return; }
  const destaque = ['agente', 'closer'].includes(CTX.perfil.perfil);
  if (!el) { el = document.createElement('div'); el.id = 'relamp'; document.body.appendChild(el); }
  el.className = 'relamp' + (destaque ? ' grande' : '');
  el.innerHTML = `<span class="relico">${RELOGIO}</span>
    <div class="relt"><small>Cronômetro${A.equipes ? ' · ' + esc(A.equipes) : ''}</small><b data-relt>${mmss(A.fimMs - agora())}</b></div>
    ${solta() ? '<button class="relx" data-relenc title="Encerrar o cronômetro agora">Encerrar</button>' : ''}`;
  el.querySelector('[data-relenc]')?.addEventListener('click', encerrar);
  atualizarBotao();
}

/* ---------- relógio flutuante (STO e suporte) ---------- */
function botao() {
  if (document.getElementById('relbtn')) return;
  const b = document.createElement('button'); b.id = 'relbtn'; b.className = 'relbtn'; b.title = 'Soltar cronômetro';
  b.innerHTML = RELOGIO + '<span data-relt></span>';
  b.addEventListener('click', () => (A ? encerrar() : painel()));
  document.body.appendChild(b); atualizarBotao();
}
function atualizarBotao() {
  const b = document.getElementById('relbtn'); if (!b) return;
  b.classList.toggle('on', !!A); b.title = A ? 'Cronômetro rodando: clique para encerrar' : 'Soltar cronômetro';
  if (!A) b.querySelector('[data-relt]').textContent = '';
}
async function painel() {
  document.getElementById('relpop')?.remove();
  if (!EQS) { const { data } = await sb.from('equipes').select('id, nome').order('ordem'); EQS = data || []; }
  const p = document.createElement('div'); p.id = 'relpop'; p.className = 'relpop form';
  p.innerHTML = `<div class="relph"><b>Cronômetro</b><button class="relpx" data-relfecha aria-label="Fechar">×</button></div>
    <p class="sm mut" style="margin:0 0 10px">Aparece na tela de todos agora. Quem colocar conta antes de zerar ganha o prêmio.</p>
    <div class="lbl">Tempo</div><div class="relmin">${[10, 20, 30, 40, 50, 60].map((m) => `<button type="button" data-relm="${m}" class="${m === 40 ? 'on' : ''}">${m} min</button>`).join('')}</div>
    <label class="f" style="margin-top:8px">Outro tempo (minutos)<input id="relmx" type="number" min="1" max="480" placeholder="Ex.: 25"></label>
    <div class="fr"><label class="f">Prêmio (R$)<input id="relv" inputmode="decimal" value="50"></label>
    <label class="f">Equipes<select id="releq"><option value="">Todas</option>${EQS.map((e) => `<option value="${esc(e.id)}">${esc(e.nome)}</option>`).join('')}</select></label></div>
    <div class="err" id="relerr"></div>
    <button class="btn p" data-relgo style="width:100%;margin-top:6px">Soltar agora</button>`;
  document.body.appendChild(p);
  p.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.relfecha !== undefined) return p.remove();
    if (t.dataset.relm) { p.querySelectorAll('[data-relm]').forEach((x) => x.classList.toggle('on', x === t)); p.querySelector('#relmx').value = ''; return; }
    if (t.dataset.relgo !== undefined) {
      const min = +p.querySelector('#relmx').value || +p.querySelector('[data-relm].on')?.dataset.relm || 0;
      const val = +String(p.querySelector('#relv').value).replace(/\./g, '').replace(',', '.');
      const eq = p.querySelector('#releq').value;
      if (!min || min < 1 || min > 480) return (p.querySelector('#relerr').textContent = 'Escolha um tempo entre 1 e 480 minutos.');
      if (!val || val <= 0) return (p.querySelector('#relerr').textContent = 'Informe o prêmio.');
      t.disabled = true;
      const { error } = await sb.rpc('relampago_soltar', { p_minutos: min, p_valor: val, p_equipes: eq ? [eq] : null });
      if (error) { t.disabled = false; return (p.querySelector('#relerr').textContent = error.message); }
      p.remove(); toast(`Cronômetro solto: ${min} min, ${brl(val)}.`); buscar();
    }
  });
}
async function encerrar() {
  if (!A) return;
  if (!confirm('Encerrar o cronômetro agora? As contas colocadas até este momento continuam valendo.')) return;
  const { error } = await sb.rpc('relampago_encerrar', { p_id: A.id });
  if (error) return toast(error.message);
  const v = A; A = null; esgotou(v); desenhar();
}

/* som: toca uma vez por cronômetro, quando ele é solto (quem abrir a tela no meio da contagem não ouve de novo).
   O navegador só deixa tocar som depois que a pessoa clicou na página: o primeiro clique já deixa o som liberado. */
let AC = null;
function liberarSom() {
  const lib = () => { try { AC ||= new (window.AudioContext || window.webkitAudioContext)(); AC.resume?.(); } catch { /* sem som */ } };
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, lib, { once: true, capture: true, passive: true }));
}
function somUmaVez(x) {
  let tocado = ''; try { tocado = localStorage.getItem('sto.relampago.som') || ''; } catch { /* ok */ }
  if (tocado === x.id) return;
  if (Date.now() + desvio - new Date(x.ini).getTime() > 120000) return;   // já estava rodando havia mais de 2 min
  try { localStorage.setItem('sto.relampago.som', x.id); } catch { /* ok */ }
  somInicio();
}
function somInicio() {
  try {
    AC ||= new (window.AudioContext || window.webkitAudioContext)();
    const tocar = () => {
      const t0 = AC.currentTime;
      // alarme curto e marcante: dois toques subindo
      [[784, 0], [988, 0.14], [1319, 0.28], [784, 0.62], [988, 0.76], [1319, 0.9]].forEach(([f, d]) => {
        const o = AC.createOscillator(), g = AC.createGain(); o.type = 'triangle'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.3, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.26);
        o.connect(g).connect(AC.destination); o.start(t0 + d); o.stop(t0 + d + 0.28);
      });
    };
    if (AC.state === 'suspended') AC.resume().then(tocar).catch(() => {}); else tocar();
  } catch { /* sem som */ }
}
