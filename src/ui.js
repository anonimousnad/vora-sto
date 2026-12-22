/* Utilitários de interface, ícones e marca (VORA STO) */
export const $=s=>document.querySelector(s);
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const hm=s=>{if(s==null)return '—';const t=Math.round(s/60),h=Math.floor(t/60),m=t%60;return h?`${h}h${String(m).padStart(2,'0')}`:`${m}min`};
export const fd=iso=>{const [y,m,d]=iso.slice(0,10).split('-');return `${d}/${m}`};
export const fdy=iso=>{const [y,m,d]=iso.slice(0,10).split('-');return `${d}/${m}/${y.slice(2)}`};
export const fdt=iso=>`${fdy(iso)} ${iso.slice(11,16)}`;
export const WD=['dom','seg','ter','qua','qui','sex','sáb'];
export const WDL=['domingo','segunda','terça','quarta','quinta','sexta','sábado'];
export const MES=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
export const dow=iso=>new Date(iso+'T12:00:00').getDay();
export const addD=(iso,n)=>{const d=new Date(iso+'T12:00:00');d.setDate(d.getDate()+n);return d.toISOString().slice(0,10)};
export const nf=n=>n==null?'—':n.toLocaleString('pt-BR');
export const n1=n=>n==null?'—':n.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
export const ini=n=>n.split(' ').filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase();
export const NOW=()=>new Date();
export const pl=(n,a,b)=>`${n} ${n===1?a:b}`;
export const isoNow=()=>{const d=new Date(),o=d.getTimezoneOffset();return new Date(d-o*6e4).toISOString().slice(0,16)};
export const today=()=>isoNow().slice(0,10);
export const uid=()=>Math.random().toString(36).slice(2,9);
export const toast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove('on'),3400)};
export const IC={
painel:'<path d="M4 13h6V4H4zM14 20h6v-9h-6zM14 4v4h6V4zM4 20h6v-4H4z"/>',
prod:'<path d="M4 19V9M10 19V5M16 19v-7M21 19H3"/>',
imp:'<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
qual:'<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
fb:'<path d="M5 5h14v10H9l-4 4z"/>',
hab:'<path d="M4 18l5-5 4 3 7-8"/><path d="M15 8h5v5"/>',
lid:'<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 4.5a3 3 0 010 6M18 14c2 .8 3 2.8 3 6"/>',
al:'<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>',
rel:'<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
cfg:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
bell:'<path d="M6 16V11a6 6 0 0112 0v5l2 2H4z"/><path d="M10 20a2 2 0 004 0"/>',
menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',chev:'<path d="M14.5 6l-6 6 6 6"/>',
audio:'<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2"/>',
check:'<path d="M5 12l5 5 9-10"/>',
box:'<path d="M3 7.5l9-4 9 4-9 4z"/><path d="M3 7.5v9l9 4 9-4v-9M12 11.5v9"/>',
clock:'<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
lock:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
star:'<path d="M12 4l2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8z"/>'};
export const ic=(k,s=19)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;
export const LOGO=(s=26,sub='STO')=>`<span class="wm" style="font-size:${s}px" role="img" aria-label="VORA${sub?' '+sub:''}"><svg class="lg" viewBox="0 0 112 36" style="height:.92em;width:auto;overflow:visible" aria-hidden="true"><text class="lv" x="0" y="33" font-family="Sora,Inter,sans-serif" font-weight="700" font-size="44" fill="currentColor">V</text><path class="lo" d="M52.4 10.9A13.2 13.2 0 1 1 29.6 10.9" fill="none" stroke="#FF5A3C" stroke-width="5.6" stroke-linecap="round"/><circle class="ld" cx="41" cy="4.3" r="3" fill="currentColor"/><text class="lr" x="62" y="33" font-family="Sora,Inter,sans-serif" font-weight="700" font-size="44" fill="currentColor">RA</text></svg>${sub?`<span>${sub}</span>`:''}</span>`;
export const fixLogos=()=>{for(const g of document.querySelectorAll('svg.lg')){try{const v=g.querySelector('.lv'),r=g.querySelector('.lr'),gap=5,R=13.2,h=R+2.8,cy=17.5;const wV=v.getComputedTextLength();if(!wV)continue;const cx=wV+gap+h,dx=R*Math.sin(Math.PI/6),y=cy-R*Math.cos(Math.PI/6);
 g.querySelector('.lo').setAttribute('d',`M${cx+dx} ${y}A${R} ${R} 0 1 1 ${cx-dx} ${y}`);const d=g.querySelector('.ld');d.setAttribute('cx',cx);d.setAttribute('cy',cy-R);
 const rx=cx+h+gap;r.setAttribute('x',rx);g.setAttribute('viewBox',`0 0 ${rx+r.getComputedTextLength()} 36`)}catch(e){}}};
document.fonts?.ready?.then(()=>fixLogos());
export const OWL=(s=20)=>`<svg width="${s}" height="${s}" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 12.5L8.5 5l4.3 4.2Q16 8.3 19.2 9.2L23.5 5l2 7.5Q28 22.5 16 28.5 4 22.5 6.5 12.5z"/><circle cx="12" cy="15.5" r="3.3"/><circle cx="20" cy="15.5" r="3.3"/><circle cx="12" cy="15.5" r=".9" fill="currentColor"/><circle cx="20" cy="15.5" r=".9" fill="currentColor"/><path d="M16 18.6l-1.2 2.2h2.4z" fill="#FF5A3C" stroke="#FF5A3C"/></svg>`;
export function modal(h,w){const d=$('#dlg');d.className='dlg'+(w?' w':'');d.innerHTML=`<button class="x" data-close aria-label="Fechar">×</button>`+h;$('#ov').classList.add('on');rascunho(d);d.querySelector('input:not([disabled]),select,textarea,button:not(.x)')?.focus()}
export function closeM(){const d=$('#dlg');if(d&&d._rasc&&(d._rasc.descartar||Date.now()-(d._rasc.enviado||0)<15e3))try{sessionStorage.removeItem(d._rasc.k)}catch{}$('#ov').classList.remove('on')}

/* Rascunho das janelas: o que foi digitado num formulário fica guardado (nesta aba do navegador).
   Se a janela fechar sem salvar (clique fora, Esc, tela recarregada), ao abrir o mesmo formulário de novo volta de onde parou.
   Some ao salvar ou ao clicar em Cancelar. Senhas, arquivos e o botão de emergência nunca são guardados. */
const SEM_RASCUNHO=['fsge','fsgc','fsgk'];
function rascunho(d){
  d._rasc=null;const f=d.querySelector('form[id]');if(!f||SEM_RASCUNHO.includes(f.id))return;
  const k='sto.rasc.'+f.id+'|'+(d.querySelector('h2')?.textContent||'').trim().slice(0,80);
  const campos=()=>[...f.querySelectorAll('input[id],select[id],textarea[id]')].filter(x=>!['password','file','hidden','submit','button'].includes(x.type));
  let salvo=null;try{salvo=JSON.parse(sessionStorage.getItem(k)||'null')}catch{}
  if(salvo&&typeof salvo==='object'){
    let n=0;for(const x of campos()){if(!(x.id in salvo))continue;const v=salvo[x.id];if(x.type==='checkbox'||x.type==='radio'){if(x.checked!==!!v){x.checked=!!v;n++}}else if(x.value!==v){x.value=v;n++}}
    if(n){const nt=document.createElement('p');nt.className='sm rasc';nt.innerHTML='Voltou de onde você parou. <button type="button" class="lgh" data-rascdel>começar do zero</button>';f.prepend(nt);
      nt.querySelector('[data-rascdel]').addEventListener('click',()=>{try{sessionStorage.removeItem(k)}catch{}for(const x of campos()){if(x.type==='checkbox'||x.type==='radio')x.checked=x.defaultChecked;else if(x.tagName==='SELECT'){const o=[...x.options].find(o=>o.defaultSelected);x.value=o?o.value:(x.options[0]?.value??'')}else x.value=x.defaultValue;x.dispatchEvent(new Event('change',{bubbles:true}))}nt.remove()})}
  }
  d._rasc={k,enviado:0,descartar:false};
  const guardar=()=>{const o={};for(const x of campos())o[x.id]=x.type==='checkbox'||x.type==='radio'?x.checked:x.value;try{sessionStorage.setItem(k,JSON.stringify(o))}catch{}};
  f.addEventListener('input',guardar);f.addEventListener('change',guardar);
  f.addEventListener('submit',()=>{if(d._rasc)d._rasc.enviado=Date.now()},true);
  d.querySelectorAll('[data-close]:not(.x)').forEach(b=>b.addEventListener('click',()=>{if(d._rasc)d._rasc.descartar=true},true));
}

/* Estado de tela que sobrevive ao recarregar (por aba do navegador): filtros, mês, equipe, aba escolhida.
   Uso: const UI = lembrar('pagina', { ...padrões }, ['chave1', 'chave2']) — só as chaves listadas são guardadas. */
export function lembrar(nome, obj, chaves) {
  const k = 'sto.ui.' + nome;
  try { const s = JSON.parse(sessionStorage.getItem(k) || '{}'); for (const c of chaves) if (c in s) obj[c] = s[c]; } catch { /* ignora */ }
  return new Proxy(obj, { set(o, p, v) { o[p] = v; if (chaves.includes(p)) { try { const s = {}; for (const c of chaves) s[c] = o[c]; sessionStorage.setItem(k, JSON.stringify(s)); } catch { /* ignora */ } } return true; } });
}
export function esquecerTelas() { try { Object.keys(sessionStorage).filter((x) => x.startsWith('sto.ui.') || x === 'sto.ficha').forEach((x) => sessionStorage.removeItem(x)); } catch { /* ignora */ } }
