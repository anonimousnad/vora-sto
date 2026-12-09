/* Datas no padrão brasileiro dd/mm/aa em todo o sistema.
   - curta(iso) mostra 2026-12-09 como 09/12/26; mesCurto('2026-12') como 12/26.
   - lerData(texto) aceita 09/12/26, 09/12/2026, 091226, 2026-12-09 e o que vier colado; devolve ISO,
     null (vazio) ou undefined (inválida).
   - Todo <input type="date"> e <input type="month"> vira, sozinho, um campo de texto dd/mm/aa (ou mm/aa):
     o campo original continua na página, escondido e com o valor ISO, então o código que lê .value não muda. */

export const curta = (iso) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : iso || '');
export const mesCurto = (iso) => (iso && /^\d{4}-\d{2}/.test(iso) ? `${iso.slice(5, 7)}/${iso.slice(2, 4)}` : iso || '');
const ano = (y) => (String(y).length === 2 ? (+y > 30 ? '19' : '20') + y : String(y));

export function lerData(v) {
  const t = String(v ?? '').trim(); if (!t) return null;
  let d, m, y, x;
  if ((x = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) [, y, m, d] = x;
  else if ((x = t.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})$/))) [, d, m, y] = x;
  else if ((x = t.replace(/\D/g, '')).length === 8 || x.length === 6) { d = x.slice(0, 2); m = x.slice(2, 4); y = x.slice(4); }
  else return undefined;
  const iso = `${ano(y)}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, dt = new Date(iso + 'T12:00:00');
  return isNaN(dt) || dt.toLocaleDateString('sv') !== iso ? undefined : iso;
}

export function lerMes(v) {
  const t = String(v ?? '').trim(); if (!t) return null;
  let m, y, x;
  if ((x = t.match(/^(\d{4})[-/.](\d{1,2})/))) [, y, m] = x;
  else if ((x = t.match(/^(\d{1,2})[-/. ](\d{2}|\d{4})$/))) [, m, y] = x;
  else if ((x = t.replace(/\D/g, '')).length === 4 || x.length === 6) { m = x.slice(0, 2); y = x.slice(2); }
  else return undefined;
  return +m >= 1 && +m <= 12 ? `${ano(y)}-${String(m).padStart(2, '0')}` : undefined;
}

/* máscara enquanto digita: só números, barras automáticas */
export function mascaraData(valor, mes = false) {
  const d = String(valor).replace(/\D/g, '').slice(0, mes ? 6 : 8);
  if (mes) return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
  return d.length > 4 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
}

function trocar(orig) {
  const mes = orig.type === 'month';
  const t = document.createElement('input');
  t.type = 'text'; t.inputMode = 'numeric'; t.autocomplete = 'off'; t.maxLength = mes ? 7 : 10;
  t.placeholder = mes ? 'mm/aa' : 'dd/mm/aa'; t.dataset.br = mes ? 'mes' : 'data';
  t.className = orig.className; t.style.cssText = orig.style.cssText; t.required = orig.required; t.disabled = orig.disabled;
  if (orig.getAttribute('aria-label')) t.setAttribute('aria-label', orig.getAttribute('aria-label'));
  if (orig.title) t.title = orig.title;
  t.value = mes ? mesCurto(orig.value) : curta(orig.value);
  orig.required = false; orig.dataset.brOrig = '1'; orig.type = 'hidden';
  orig.after(t); t._orig = orig; orig._br = t;
  // se o código mudar o valor do campo original, o texto visível acompanha
  const VAL = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  Object.defineProperty(orig, 'value', { configurable: true, get() { return VAL.get.call(this); }, set(v) { VAL.set.call(this, v); t.value = mes ? mesCurto(v) : curta(v); } });
  const gravar = (v) => VAL.set.call(orig, v);
  const ler = () => (mes ? lerMes(t.value) : lerData(t.value));
  const passar = (tipo) => {
    const v = ler();
    t.setCustomValidity(v === undefined ? (mes ? 'Mês inválido. Use mm/aa.' : 'Data inválida. Use dd/mm/aa.') : '');
    if (v === undefined) return;
    const iso = v || '';
    if (orig.value !== iso || tipo === 'change') { gravar(iso); orig.dispatchEvent(new Event(tipo, { bubbles: true })); }
  };
  t.addEventListener('input', () => { const c = t.selectionStart === t.value.length; const m = mascaraData(t.value, mes); if (m !== t.value) { t.value = m; if (c) t.setSelectionRange(m.length, m.length); } if (ler() !== undefined) passar('input'); else t.setCustomValidity(''); });
  t.addEventListener('change', () => { const v = ler(); if (v) t.value = mes ? mesCurto(v) : curta(v); passar('change'); });
  t.addEventListener('paste', (e) => {
    const txt = (e.clipboardData || window.clipboardData)?.getData('text') || ''; const v = mes ? lerMes(txt) : lerData(txt);
    if (!v) return; e.preventDefault(); e.stopPropagation(); t.value = mes ? mesCurto(v) : curta(v); passar('input'); passar('change');
  }, true);
}

/* converte os campos de data da página e os que aparecerem depois (modais, formulários abertos na hora) */
export function datasBR() {
  const rodar = () => document.querySelectorAll('input[type=date]:not([data-br-orig]), input[type=month]:not([data-br-orig])').forEach(trocar);
  rodar();
  new MutationObserver(rodar).observe(document.body, { childList: true, subtree: true });
}
