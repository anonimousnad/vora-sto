/* Atualiza as promoções do mês (apuração no banco) no máximo a cada 10 minutos por navegador,
   para conquistas como a promoção do dia aparecerem em Resumo e nas notificações sem precisar abrir Promoções. */
import { sb } from './sb.js';
// o banco já apura sozinho a cada 5 min (cron); a tela só pede de novo se faz mais de 3 min (ou quando força, depois de editar)
export async function atualizarPromocoes(mes = null, forcar = false) {
  mes = (mes || new Date().toLocaleDateString('sv')).slice(0, 7) + '-01';
  const k = 'sto.promogerado.' + mes, agora = Date.now();
  try { if (!forcar && agora - (+localStorage.getItem(k) || 0) < 15 * 60 * 1000) return; localStorage.setItem(k, String(agora)); } catch { /* ok */ }
  await sb.rpc('gerar_promocoes', { p_mes: mes }).then(() => {}, () => {});
}
export const CONQUISTADA = ['carencia', 'validacao', 'revisao', 'validada'];
