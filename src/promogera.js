/* Atualiza as promoções do mês (apuração no banco) no máximo a cada 10 minutos por navegador,
   para conquistas como a promoção do dia aparecerem em Resumo e nas notificações sem precisar abrir Promoções. */
import { sb } from './sb.js';
export async function atualizarPromocoes() {
  const k = 'sto.promogerado', agora = Date.now();
  try { if (agora - (+localStorage.getItem(k) || 0) < 10 * 60 * 1000) return; localStorage.setItem(k, String(agora)); } catch { /* ok */ }
  const mes = new Date().toLocaleDateString('sv').slice(0, 7) + '-01';
  await sb.rpc('gerar_promocoes', { p_mes: mes }).then(() => {}, () => {});
}
export const CONQUISTADA = ['carencia', 'validacao', 'revisao', 'validada'];
