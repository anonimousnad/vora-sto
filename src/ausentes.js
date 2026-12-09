/* Quem está de férias (ou afastado) agora, para sair do ritmo de contas e de todos os alertas de resultado.
   Fontes: marcação "Férias"/"Afastamento" na produtividade (vale até aparecer produtividade de novo),
   férias lançadas em Funcionários e justificativas do ponto. Devolve Map agente_id → { motivo, desde }. */
import { sb, tudo } from './sb.js';
import { today, addD } from './ui.js';

const MOTIVOS = ['Férias', 'Afastamento'];
let cache = null, quando = 0;

export async function afastados() {
  if (cache && Date.now() - quando < 60e3) return cache;
  const hoje = today(), desde = addD(hoje, -120), out = new Map();
  try {
    const [mk, fe, pj] = await Promise.all([
      sb.from('marcacoes_dia').select('data, agente_id, status').in('status', MOTIVOS).gte('data', desde).order('data', { ascending: false }),
      sb.from('ferias').select('inicio, fim, funcionarios!inner(agente_id)').eq('tipo', 'gozo').eq('status', 'confirmada').lte('inicio', hoje).gte('fim', hoje),
      sb.from('ponto_justificativas').select('inicio, fim, tipo, agente_id, perfis(agente_id)').in('tipo', MOTIVOS).lte('inicio', hoje).gte('fim', hoje),
    ]);
    // produtividade: a última marcação de cada agente vale até ele voltar a produzir
    const ult = {}; for (const m of mk.data || []) if (!ult[m.agente_id]) ult[m.agente_id] = m;
    const ids = Object.keys(ult);
    if (ids.length) {
      const min = Object.values(ult).reduce((a, m) => (m.data < a ? m.data : a), hoje);
      const pd = await tudo(() => sb.from('produtividade_dia').select('agente_id, data').in('agente_id', ids).gt('data', min).order('data'));
      const voltou = {}; for (const p of pd.data || []) voltou[p.agente_id] = p.data > (voltou[p.agente_id] || '') ? p.data : voltou[p.agente_id];
      for (const m of Object.values(ult)) if (!voltou[m.agente_id] || voltou[m.agente_id] <= m.data) out.set(m.agente_id, { motivo: m.status, desde: m.data });
    }
    for (const f of fe.data || []) { const id = f.funcionarios?.agente_id; if (id && !out.has(id)) out.set(id, { motivo: 'Férias', desde: f.inicio, ate: f.fim }); }
    for (const j of pj.data || []) { const id = j.agente_id || j.perfis?.agente_id; if (id && !out.has(id)) out.set(id, { motivo: j.tipo, desde: j.inicio, ate: j.fim }); }
  } catch { /* sem acesso a alguma fonte: segue com o que conseguiu */ }
  cache = out; quando = Date.now();
  return out;
}
export const limparAfastados = () => { cache = null; };
