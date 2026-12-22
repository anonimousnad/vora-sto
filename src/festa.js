/* Aniversário do agente: balões subindo na tela no primeiro acesso do dia, na data.
   O servidor só responde se hoje é o aniversário (nenhum dado pessoal vem para a tela). */
import { sb } from './sb.js';
import { esc, today } from './ui.js';
import { pareceMulher } from './titulo.js';
import { demoAtivo } from './demo.js';
// na demonstração a festa aparece de novo a cada perfil escolhido (não fica marcada como vista no navegador)
const VISTO = new Set();
const jaViu = (k) => (demoAtivo() ? VISTO.has(demoAtivo() + k) : localStorage.getItem(k));
const marcar = (k) => (demoAtivo() ? VISTO.add(demoAtivo() + k) : localStorage.setItem(k, '1'));
const dm = (d) => String(d).slice(8, 10) + '/' + String(d).slice(5, 7);

export async function conferirAniversario(ctx) {
  const p = ctx.perfil; if (!p || p.perfil !== 'agente') return;
  const chave = `sto.niver.${p.id}.${today()}`;
  try { if (localStorage.getItem(chave)) return; localStorage.setItem(chave, '1'); } catch { return; }
  const { data } = await sb.rpc('meu_aniversario');
  if (data?.aniversario) baloes(data.nome || p.nome.split(' ')[0]);
}

const CORES = ['#FF5A3C', '#FF8A6B', '#F2B544', '#2A2A33', '#F4F1EC', '#FF5A3C', '#7FC8A9', '#E86AA6'];
const balao = (cor) => `<svg viewBox="0 0 60 110" aria-hidden="true"><path d="M30 2C14 2 4 15 4 31c0 20 16 36 26 40 10-4 26-20 26-40C56 15 46 2 30 2z" fill="${cor}" stroke="rgba(0,0,0,.08)"/>
  <path d="M18 14c-5 4-7 10-7 16" stroke="rgba(255,255,255,.55)" stroke-width="4" stroke-linecap="round" fill="none"/>
  <path d="M26 71l4 6 4-6z" fill="${cor}"/><path d="M30 77c-4 9 4 15 0 24s3 9 0 9" stroke="rgba(40,40,50,.45)" stroke-width="1.2" fill="none"/></svg>`;

export function baloes(nome) {
  document.getElementById('festa')?.remove();
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = document.createElement('div'); el.id = 'festa';
  const n = quieto ? 14 : 22;   // com "reduzir animações" ligado no computador: menos balões, subindo devagar e sem balançar
  el.innerHTML = Array.from({ length: n }, (_, i) => {
    const x = Math.round(Math.random() * 96), t = ((quieto ? 9 : 5.5) + Math.random() * 4).toFixed(2), d = (Math.random() * 3.2).toFixed(2), s = Math.round(46 + Math.random() * 40), sw = (2.2 + Math.random() * 2).toFixed(2);
    return `<i class="bl" style="left:${x}%;width:${s}px;animation-duration:${t}s;animation-delay:${d}s"><b style="${quieto ? 'animation:none' : `animation-duration:${sw}s`}">${balao(CORES[i % CORES.length])}</b></i>`;
  }).join('') + `<div class="fcard" role="dialog" aria-label="Feliz aniversário"><div class="fem">🎉</div><h2>Feliz aniversário, ${esc(nome)}!</h2><p>Toda a VORA deseja um dia incrível pra você.</p><button class="btn p" id="festaok">Obrigado!</button></div>`;
  document.body.appendChild(el);
  const fechar = () => { el.classList.add('sai'); setTimeout(() => el.remove(), 600); };
  el.querySelector('#festaok').addEventListener('click', fechar);
  setTimeout(() => el.querySelectorAll('.bl').forEach((b) => b.remove()), 14000);
}

/* Rei ou Rainha da semana: quando alguém chega às contas do prêmio e assume o 1º lugar, troféu e confete na tela.
   Aparece uma vez por pessoa que vê a tela, para cada líder da semana. */
const trofeu = `<svg viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="tg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFE08A"/><stop offset=".5" stop-color="#F2B544"/><stop offset="1" stop-color="#C98A12"/></linearGradient></defs>
  <path d="M34 14h52v22c0 19-11 33-26 36-15-3-26-17-26-36z" fill="url(#tg)"/><path d="M34 22H18c0 16 8 26 20 28M86 22h16c0 16-8 26-20 28" stroke="#E0A52E" stroke-width="6" fill="none" stroke-linecap="round"/>
  <rect x="53" y="71" width="14" height="16" fill="#E0A52E"/><rect x="38" y="86" width="44" height="12" rx="3" fill="#2A2A33"/><rect x="32" y="97" width="56" height="10" rx="3" fill="#3A3A45"/>
  <path d="M60 26l4 9 10 1-7.5 7 2 10L60 48l-8.5 5 2-10-7.5-7 10-1z" fill="#fff" opacity=".9"/><path d="M42 20c-1 10 1 20 7 27" stroke="#fff" stroke-width="3" opacity=".45" fill="none" stroke-linecap="round"/></svg>`;
export function comemorarLider(chave, titulo, nome, contas, voce = false, semana = '') {
  try { if (jaViu('sto.lider.' + chave)) return; } catch { return; }
  // outra festa na tela (aniversário): espera ela fechar
  if (document.getElementById('festa')) return setTimeout(() => comemorarLider(chave, titulo, nome, contas, voce, semana), 400);
  try { marcar('sto.lider.' + chave); } catch { return; }
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = document.createElement('div'); el.id = 'festa'; el.className = 'trof';
  const n = quieto ? 40 : 90;   // com "reduzir animações" ligado no computador: menos confete, caindo mais devagar
  el.innerHTML = Array.from({ length: n }, (_, i) => {
    const x = (Math.random() * 100).toFixed(1), t = ((quieto ? 5 : 2.6) + Math.random() * 2.4).toFixed(2), d = (Math.random() * 1.6).toFixed(2), w = Math.round(6 + Math.random() * 7), r = Math.round(Math.random() * 360);
    return `<i class="cf" style="left:${x}%;width:${w}px;height:${Math.round(w * 1.6)}px;background:${CORES[i % CORES.length]};animation-duration:${t}s;animation-delay:${d}s;--r:${r}deg"></i>`;
  }).join('') + `<div class="fcard" role="dialog" aria-label="${esc(titulo)}"><div class="tro">${trofeu}</div><h2>${voce ? `Você é ${titulo.startsWith('Rainha') ? 'a' : 'o'} ${esc(titulo)}!` : `${esc(nome)} é ${titulo.startsWith('Rainha') ? 'a' : 'o'} ${esc(titulo)}!`}</h2><p>${voce ? `Você fechou a semana${semana ? ' de ' + esc(semana) : ''} em 1º lugar, com ${contas} contas. Parabéns!` : `Fechou a semana${semana ? ' de ' + esc(semana) : ''} em 1º lugar, com ${contas} contas.`}</p><button class="btn p" id="festaok">Comemorar!</button></div>`;
  document.body.appendChild(el);
  const fechar = () => { el.classList.add('sai'); setTimeout(() => el.remove(), 600); };
  el.querySelector('#festaok').addEventListener('click', fechar);
  setTimeout(() => el.querySelectorAll('.cf').forEach((b) => b.remove()), quieto ? 10000 : 7000);
}

/* Rei/Rainha da semana que fechou (a partir da segunda): quem ganhou vê "Você é..."; heads, STO, diretoria e suporte veem quem ganhou */
export async function conferirLider(ctx) {
  if (!['agente', 'lider', 'admin', 'diretoria', 'suporte'].includes(ctx.perfil?.perfil)) return;
  const { data, error } = await sb.rpc('lider_semana'); if (error) return;
  const l = (data || [])[0]; if (!l) return;
  const tit = (l.feminino ?? pareceMulher(l.nome)) ? 'Rainha' : 'Rei';
  setTimeout(() => comemorarLider(`${l.semana}.${l.agente_id}.${ctx.perfil.id}`, `${tit} da semana`, String(l.nome || '').trim().split(/\s+/)[0], l.contas, l.voce, dm(l.semana)), 1200);
}

/* Pote de ouro: a equipe que ganhou a semana que acabou de fechar vê moedas caindo e o pote, uma vez por semana. */
const moeda = `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" fill="#F2B544" stroke="#C98A12" stroke-width="2.5"/><circle cx="20" cy="20" r="12.5" fill="none" stroke="#FFE08A" stroke-width="2"/><text x="20" y="25.5" text-anchor="middle" font-size="14" font-weight="800" font-family="system-ui,sans-serif" fill="#9A6A0C">$</text><path d="M9 14c2-4 6-6 10-6" stroke="#fff" stroke-width="2.4" opacity=".6" fill="none" stroke-linecap="round"/></svg>`;
const pote = `<svg viewBox="0 0 140 120" aria-hidden="true"><ellipse cx="70" cy="38" rx="40" ry="9" fill="#F2B544"/>${[[48, 30], [62, 26], [78, 27], [92, 31], [56, 20], [72, 18], [86, 22], [66, 12]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="8" fill="#F2B544" stroke="#C98A12" stroke-width="1.6"/>`).join('')}
  <path d="M26 42c-6 0-10 4-10 9s4 9 10 9h4c-2 6-3 12-3 18 0 22 19 34 43 34s43-12 43-34c0-6-1-12-3-18h4c6 0 10-4 10-9s-4-9-10-9z" fill="#2A2A33"/><path d="M30 60h80" stroke="#3A3A45" stroke-width="4"/>
  <path d="M40 76c2 12 10 22 22 26" stroke="#fff" stroke-width="3" opacity=".18" fill="none" stroke-linecap="round"/></svg>`;
export function comemorarPote(chave, equipe, cofre, semana, minha = true) {
  try { if (jaViu('sto.pote.' + chave)) return; } catch { return; }
  if (document.getElementById('festa')) return setTimeout(() => comemorarPote(chave, equipe, cofre, semana, minha), 400);
  try { marcar('sto.pote.' + chave); } catch { return; }
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = document.createElement('div'); el.id = 'festa'; el.className = 'fpote';
  el.innerHTML = Array.from({ length: quieto ? 30 : 60 }, () => {
    const x = (Math.random() * 100).toFixed(1), t = ((quieto ? 5 : 2.4) + Math.random() * 2.2).toFixed(2), d = (Math.random() * 2.2).toFixed(2), s = Math.round(22 + Math.random() * 22), r = Math.round(Math.random() * 360);
    return `<i class="mo" style="left:${x}%;width:${s}px;animation-duration:${t}s;animation-delay:${d}s;--r:${r}deg">${moeda}</i>`;
  }).join('') + `<div class="fcard" role="dialog" aria-label="Pote de ouro"><div class="tro">${pote}</div><h2>${minha ? 'Sua equipe ganhou o pote de ouro!' : `${esc(equipe)} ganhou o pote de ouro!`}</h2><p>${minha ? `<b>${esc(equipe)}</b> foi` : 'Foi'} a equipe com mais pontos na semana de ${esc(semana)}.${+cofre ? ` <b>${(+cofre).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })}</b> no cofre.` : ''}</p><button class="btn p" id="festaok">Comemorar!</button></div>`;
  document.body.appendChild(el);
  const fechar = () => { el.classList.add('sai'); setTimeout(() => el.remove(), 600); };
  el.querySelector('#festaok').addEventListener('click', fechar);
  setTimeout(() => el.querySelectorAll('.mo').forEach((b) => b.remove()), quieto ? 11000 : 8000);
}
export async function conferirPote(ctx) {
  if (!['agente', 'closer', 'lider', 'admin', 'diretoria', 'suporte'].includes(ctx.perfil?.perfil)) return;
  // já comemorou o pote da semana que fechou: nem pergunta ao banco
  const seg = new Date(); seg.setDate(seg.getDate() - ((seg.getDay() + 6) % 7) - 7);
  try { if (jaViu(`sto.pote.${seg.toLocaleDateString('sv')}.${ctx.perfil.id}`)) return; } catch { /* segue */ }
  const { data, error } = await sb.rpc('pote_ganho'); if (error) return;
  const g = (data || [])[0]; if (!g) return;
  setTimeout(() => comemorarPote(`${g.semana}.${ctx.perfil.id}`, g.equipe, g.cofre, dm(g.semana), g.minha), 1500);
}
