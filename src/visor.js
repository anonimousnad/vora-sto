/* Mostra um HTML (apresentação ou material) num iframe isolado, pelo visor ver.html.
   O visor tem regras de segurança próprias: o conteúdo roda os scripts dele, mas sem acesso ao sistema nem à internet.
   Uso: mostrarHtml(iframe, html) — o iframe precisa ter sandbox="allow-scripts". */
export function mostrarHtml(f, html) {
  if (!f) return;
  const ouvir = (e) => {
    if (e.source !== f.contentWindow || e.data?.vora !== 'visor-pronto') return;
    f.contentWindow.postMessage({ vora: 'html', html }, '*');
  };
  window.removeEventListener('message', f._visor || (() => {}));
  f._visor = ouvir; window.addEventListener('message', ouvir);
  f.removeAttribute('srcdoc');
  f.src = new URL('./ver.html', document.baseURI).href;
}
