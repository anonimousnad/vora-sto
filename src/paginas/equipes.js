/* Equipes (antes Ficha equipes + Lideranças): um card por equipe com os agentes em quadros; o quadro abre a ficha e o ponto laranja marca quem precisa de atenção */
const N = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
import { sb } from '../sb.js';
import { esc, ini, today, dow, modal } from '../ui.js';
import { FA } from './agente.js';
import { lidStats, faixaLideranca, detalheLideranca } from './liderancas.js';
let LS = [];

export async function paginaEquipes(ctx) {
  const perfil = ctx.perfil.perfil;
  const hoje = today(), mes = hoje.slice(0, 7), verLid = ['admin', 'diretoria'].includes(perfil);
  const [eq, ag, ld, cf, rc, rr, pd, fb, lsR] = await Promise.all([
    sb.from('equipes').select('*').eq('ativo', true).order('ordem'),
    sb.from('agentes').select('id, nome, papel, equipe_id, escopo_equipe_id, rotulo, ativo, ordem, avatar_path, agente_nomes(nome)').eq('ativo', true).order('ordem'),
    sb.from('liderancas').select('*'),
    sb.from('configuracoes').select('*'),
    sb.from('resultados_contas').select('agente_id').eq('mes', `${mes}-01`).range(0, 4999),
    sb.from('resultados_resumo').select('chave, valor').eq('mes', `${mes}-01`).like('chave', 'meta_agente:%'),
    sb.from('produtividade_dia').select('agente_id, tempo').gte('data', `${mes}-01`).lte('data', hoje).range(0, 4999),
    sb.from('feedbacks').select('agente_id, prazo').eq('status', 'pendente').lt('prazo', new Date().toISOString()),
    verLid ? lidStats().catch(() => []) : Promise.resolve([]),
  ]);
  const ls = lsR || []; LS = ls;
  if (eq.error || ag.error) return `<div class="card">Não foi possível carregar as equipes: ${esc((eq.error || ag.error).message)}</div>`;
  const meuEq = perfil === 'lider' ? ld.data.find((l) => l.id === ctx.perfil.lideranca_id)?.equipe_id : perfil === 'closer' ? ctx.escopo : null;
  // atenção: abaixo do ritmo da referência, tempo falado médio na faixa baixa ou feedback vencido
  const cfg = Object.fromEntries((cf.data || []).map((x) => [x.chave, x.valor]));
  const RES = Object.fromEntries((rr.data || []).map((x) => [x.chave, x.valor]));
  const [y, m] = mes.split('-').map(Number); let duTot = 0, duPass = 0;
  for (let k = 1; k <= new Date(y, m, 0).getDate(); k++) { const iso = `${mes}-${String(k).padStart(2, '0')}`; const w = dow(iso); if (w >= 1 && w <= 5) { duTot++; if (iso <= hoje) duPass++; } }
  const nC = {}; for (const r of rc.data || []) nC[r.agente_id] = (nC[r.agente_id] || 0) + 1;
  const tp = {}; for (const r of pd.data || []) { const x = (tp[r.agente_id] ||= { t: 0, n: 0 }); x.t += r.tempo; x.n++; }
  const venc = new Set((fb.data || []).map((f) => f.agente_id));
  const baixa = +(cfg.faixa_baixa_min ?? 90) * 60, temRes = (rc.data || []).length > 0;
  const motivos = (a) => {
    let ref = +(cfg.meta_individual ?? 7); for (const n of [a.nome, ...(a.agente_nomes || []).map((x) => x.nome)]) if (RES['meta_agente:' + N(n)] != null) { ref = +RES['meta_agente:' + N(n)]; break; }
    const esp = Math.floor(ref * duPass / Math.max(duTot, 1)), out = [];
    if (temRes && (nC[a.id] || 0) < esp) out.push(`abaixo do ritmo (${nC[a.id] || 0} de ${esp} contas esperadas)`);
    if (tp[a.id] && tp[a.id].t / tp[a.id].n < baixa) out.push('tempo falado na faixa baixa');
    if (venc.has(a.id)) out.push('feedback vencido');
    return out;
  };
  const quadro = (a) => { const mt = motivos(a); const dica = `Abrir ficha de ${a.nome}${mt.length ? '. Atenção: ' + mt.join(', ') : ''}`;
    return `<div class="fq" data-ficha="${a.id}" role="button" tabindex="0" title="${esc(dica)}" aria-label="${esc(dica)}">${mt.length ? '<span class="fqd" aria-hidden="true"></span>' : ''}<span class="av fqa">${esc(ini(a.nome))}</span><b>${esc(a.nome)}</b></div>`; };
  const blocos = eq.data.filter((e) => !meuEq || e.id === meuEq).map((e) => {
    const l = ld.data.find((x) => x.equipe_id === e.id); const ags = ag.data.filter((a) => a.papel === 'agente' && a.equipe_id === e.id);
    const st = (ls || []).find((x) => x.l.equipe_id === e.id);
    return `<div class="card mb"><div class="row mb"><h2 style="margin:0">${esc(e.nome)}</h2><span class="sp"></span><span class="sm mut">${l && !st ? 'Liderança ' + esc(l.nome) + ' · ' : ''}${ags.length} agente${ags.length !== 1 ? 's' : ''}</span></div>
    ${st ? faixaLideranca(st) : ''}<div class="fqg">${ags.map((a) => quadro(a)).join('') || '<div class="empty">Nenhum agente.</div>'}</div></div>`;
  }).join('');
  return `<div class="top"><div><h1>Equipes</h1><div class="sub"><span class="fqd" style="position:static;display:inline-block;vertical-align:middle;margin-right:6px"></span>precisa de atenção · passe o mouse para ver o motivo</div></div></div>${blocos}`;
}

export function acoesEquipes(e, ctx) {
  if (ctx.rota !== 'equipes') return;
  if (e.type === 'keydown' && !(e.key === 'Enter' || e.key === ' ')) return;
  if (e.type !== 'click' && e.type !== 'keydown') return;
  const lb = e.type === 'click' && e.target.closest('[data-lid]');
  if (lb) { const st = LS.find((x) => x.l.id === lb.dataset.lid); if (st) modal(detalheLideranca(st), true); return; }
  const b = e.target.closest('[data-ficha]'); if (!b) return;
  FA.id = b.dataset.ficha; FA.mes = null; location.hash = 'agente';
}
