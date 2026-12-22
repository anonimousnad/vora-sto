/* Regra do Rei da semana, com exceção por semana (parametros.semanas[segunda] = { minimo, faixas }) */
import { sb } from './sb.js';
let P = null, em = 0;
export async function reiRegra() {
  if (!P || Date.now() - em > 300e3) {
    const { data } = await sb.from('promocoes').select('parametros').eq('tipo', 'rei').limit(1).then((r) => r, () => ({ data: null }));
    P = data?.[0]?.parametros || {}; em = Date.now();
  }
  return P;
}
export const reiMin = (p, seg) => +(p?.semanas?.[seg]?.minimo ?? p?.minimo ?? 4);
export const reiValor = (p, seg, n) => { const f = (p?.semanas?.[seg]?.faixas || []).filter((x) => n >= +x.min).sort((a, b) => b.min - a.min)[0]; return f ? +f.valor : +(p?.valor ?? 300); };
