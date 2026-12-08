/* Aniversário do agente: balões subindo na tela no primeiro acesso do dia, na data.
   O servidor só responde se hoje é o aniversário (nenhum dado pessoal vem para a tela). */
import { sb } from './sb.js';
import { esc, today } from './ui.js';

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
