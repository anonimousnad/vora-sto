/* "Rei da semana" vira "Rainha da semana" para mulheres. Automático pelo primeiro nome do agente;
   o cadastro do agente (Título no ranking) permite fixar Rei ou Rainha quando o nome engana. */
import { sb } from './sb.js';
const sem = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
// nomes femininos que não terminam em "a"
const FEM_NOMES = new Set(('isis ises iris lis liz thais tais beatriz raquel rachel isabel mabel ester esther ingrid carmen miriam mirian ruth rute '
  + 'celine michele michelle gisele giselle daniele danielle gabriele gabrielle rafaele rafaelle jaqueline jacqueline simone denise alice '
  + 'yasmin jasmin iasmin kelly keli sueli suely nathaly nataly natali natalie emily emilly evelyn evellyn karen caren kauane kauany '
  + 'tatiane viviane daiane cristiane eliane luciane rosane josiane ariane joice joyce agnes ines inez lourdes dolores mercedes '
  + 'raissa cleo manu malu lu nicole nicolle solange vitoria ivone ivonne nadir edith judite ketlin kethlen kathleen stefany stephanie '
  + 'sthefany mikaelly kamilly kemilly sabrine lorrane lorraine maite yasmim jasmim gislaine elaine helaine rosemeire rosemary').replace(/\(x\)/g, '').split(/\s+/));
// nomes masculinos que terminam em "a"
const MASC_A = new Set('luca lucca joshua nicola mustafa juca jonah andrea moisa jeova costa batista garcia peixoto'.replace(/\(x\)/g, '').split(/\s+/));
export function pareceMulher(nome) {
  const p = sem(nome).split(/\s+/)[0] || '';
  if (!p) return false;
  if (FEM_NOMES.has(p)) return true;
  if (MASC_A.has(p)) return false;
  return /a$/.test(p) || /(ane|ene|ine|iele|elle|ele|ise|ice|ilde|y)$/.test(p) && !/(henrique|felipe|filipe|jorge|vicente|alexandre|guilherme|wesley|ney|rodney|harry|henry|jeffrey|anthony|ary|davy|yuri)$/.test(p);
}
let FEM = new Set(), carregado = false;
export async function carregarTitulos(forcar = false) {
  if (carregado && !forcar) return;
  const { data, error } = await sb.from('agentes').select('*');
  if (error) return;
  FEM = new Set((data || []).filter((a) => (a.feminino == null ? pareceMulher(a.nome) : a.feminino)).map((a) => a.id)); carregado = true;
}
export const ehMulher = (id) => FEM.has(id);
export const rei = (id) => (FEM.has(id) ? 'Rainha' : 'Rei');
/* nome da promoção para quem ganhou: troca "Rei" por "Rainha" */
export const tituloPromo = (nome, id) => (FEM.has(id) ? String(nome || '').replace(/\bRei\b/g, 'Rainha').replace(/\brei\b/g, 'rainha') : nome || '');
