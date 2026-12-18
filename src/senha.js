/* Confere se a senha já apareceu em vazamentos de dados (base pública Have I Been Pwned).
   Só os 5 primeiros caracteres do código embaralhado (SHA-1) saem do computador: a senha nunca é enviada.
   Se o serviço não responder, não bloqueia (devolve false). */
export async function senhaVazada(senha) {
  try {
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(senha)))].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 5000);
    const r = await fetch(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`, { headers: { 'Add-Padding': 'true' }, signal: ctl.signal });
    clearTimeout(t); if (!r.ok) return false;
    const fim = h.slice(5);
    return (await r.text()).split('\n').some((l) => { const [suf, n] = l.trim().split(':'); return suf === fim && +n > 0; });
  } catch { return false; }
}
export const AVISO_VAZADA = 'Essa senha já apareceu em vazamentos de dados na internet. Escolha outra.';
