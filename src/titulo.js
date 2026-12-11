/* "Rei da semana" vira "Rainha da semana" para agentes marcadas como mulher (Cadastro · Editar agente · Título no ranking). */
import { sb } from './sb.js';
let FEM = new Set(), carregado = false;
export async function carregarTitulos(forcar = false) {
  if (carregado && !forcar) return;
  const { data, error } = await sb.from('agentes').select('*');
  if (error) return;
  FEM = new Set((data || []).filter((a) => a.feminino).map((a) => a.id)); carregado = true;
}
export const ehMulher = (id) => FEM.has(id);
export const rei = (id) => (FEM.has(id) ? 'Rainha' : 'Rei');
/* nome da promoção para quem ganhou: troca "Rei" por "Rainha" */
export const tituloPromo = (nome, id) => (FEM.has(id) ? String(nome || '').replace(/\bRei\b/g, 'Rainha').replace(/\brei\b/g, 'rainha') : nome || '');
