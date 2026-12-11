/* Aniversário do agente: balões subindo na tela no primeiro acesso do dia, na data.
   O servidor só responde se hoje é o aniversário (nenhum dado pessoal vem para a tela). */
import { sb } from './sb.js';
import { esc, today } from './ui.js';
import { rei } from './titulo.js';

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
export function comemorarLider(chave, titulo, nome, contas, voce = false) {
  try { if (localStorage.getItem('sto.lider.' + chave)) return; } catch { return; }
  // outra festa na tela (aniversário): espera ela fechar
  if (document.getElementById('festa')) return setTimeout(() => comemorarLider(chave, titulo, nome, contas, voce), 3000);
  try { localStorage.setItem('sto.lider.' + chave, '1'); } catch { return; }
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = document.createElement('div'); el.id = 'festa'; el.className = 'trof';
  const n = quieto ? 0 : 90;
  el.innerHTML = Array.from({ length: n }, (_, i) => {
    const x = (Math.random() * 100).toFixed(1), t = (2.6 + Math.random() * 2.4).toFixed(2), d = (Math.random() * 1.6).toFixed(2), w = Math.round(6 + Math.random() * 7), r = Math.round(Math.random() * 360);
    return `<i class="cf" style="left:${x}%;width:${w}px;height:${Math.round(w * 1.6)}px;background:${CORES[i % CORES.length]};animation-duration:${t}s;animation-delay:${d}s;--r:${r}deg"></i>`;
  }).join('') + `<div class="fcard" role="dialog" aria-label="${esc(titulo)}"><div class="tro">${trofeu}</div><h2>${voce ? `Você é ${titulo.startsWith('Rainha') ? 'a' : 'o'} ${esc(titulo)}!` : esc(titulo) + '!'}</h2><p>${voce ? `Você chegou a ${contas} contas e assumiu o 1º lugar da semana. Parabéns!` : `<b>${esc(nome)}</b> chegou a ${contas} contas e assumiu o 1º lugar da semana.`}</p><button class="btn p" id="festaok">Comemorar!</button></div>`;
  document.body.appendChild(el);
  const fechar = () => { el.classList.add('sai'); setTimeout(() => el.remove(), 600); };
  el.querySelector('#festaok').addEventListener('click', fechar);
  setTimeout(() => el.querySelectorAll('.cf').forEach((b) => b.remove()), 7000);
}

/* o agente que lidera a semana com 4 contas ou mais vê a própria comemoração, em qualquer tela */
export async function conferirLider(ctx) {
  const ag = ctx.perfil?.agente_id; if (!ag || ctx.perfil.perfil !== 'agente') return;
  const { data, error } = await sb.rpc('lider_semana'); if (error) return;
  const l = (data || [])[0]; if (!l || l.agente_id !== ag) return;
  setTimeout(() => comemorarLider(`${l.semana}.${ag}`, `${rei(ag)} da semana`, '', l.contas, true), 1200);
}
