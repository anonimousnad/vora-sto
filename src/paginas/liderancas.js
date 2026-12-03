/* Gestão de lideranças: continuidade do acompanhamento, sem ranking */
import { sb } from '../sb.js';
import { esc, ini, ic } from '../ui.js';

export async function lidStats() {
  const [ld, eq, ag, fb, so, oc] = await Promise.all([
    sb.from('liderancas').select('*').eq('ativo', true).order('nome'),
    sb.from('equipes').select('*'),
    sb.from('agentes').select('id, equipe_id, papel, ativo'),
    sb.from('feedbacks').select('agente_id, status, prazo, aplicado_em, atribuido_a, criado_em, conteudo'),
    sb.from('solicitacoes').select('*'),
    sb.from('ocorrencias').select('aplicacao_responsavel, providencia, aplicada_em'),
  ]);
  return (ld.data || []).map((l) => {
    const minha = 'lid:' + l.id;
    const fs = (fb.data || []).filter((f) => f.atribuido_a === minha && f.status !== 'cancelado');
    const apl = fs.filter((f) => f.status === 'aplicado');
    const pend = fs.filter((f) => f.status === 'pendente');
    const venc = pend.filter((f) => f.prazo && new Date(f.prazo) < new Date()).length;
    const sol = fs.filter((f) => f.conteudo?.origem === 'sto_sol');
    const solApl = sol.filter((f) => f.status === 'aplicado');
    const noPrazo = solApl.filter((f) => f.prazo && f.aplicado_em <= f.prazo).length;
    const tempos = solApl.filter((f) => f.aplicado_em).map((f) => (new Date(f.aplicado_em) - new Date(f.criado_em)) / 36e5);
    const ult = apl.map((f) => f.aplicado_em).sort().pop() || null;
    const acP = (so.data || []).filter((x) => x.para === minha && x.status === 'aberta').length;
    const ocP = (oc.data || []).filter((o) => o.aplicacao_responsavel === l.id && o.providencia && o.providencia !== 'Sem providência' && !o.aplicada_em).length;
    return { l, equipe: (eq.data || []).find((e) => e.id === l.equipe_id), nAg: (ag.data || []).filter((a) => a.papel === 'agente' && a.ativo && a.equipe_id === l.equipe_id).length,
      apl: apl.length, pend: pend.length - venc, venc, sol: sol.length, solApl: solApl.length, noPrazo, tm: tempos.length ? tempos.reduce((a, b) => a + b, 0) / tempos.length : null, ult, acP, ocP };
  });
}

export async function paginaLiderancas() {
  let st; try { st = await lidStats(); } catch (e) { return `<div class="card">${esc(e.message)}</div>`; }
  return `<div class="top"><div><h1>Gestão de lideranças</h1><div class="sub">Continuidade do acompanhamento, sem ranking. Nenhum indicador sozinho define a efetividade de uma liderança.</div></div></div>
  <div class="grid g2 mb">${st.map((s) => {
    const dias = s.ult ? Math.floor((Date.now() - new Date(s.ult)) / 864e5) : null; const pct = s.solApl ? Math.round(s.noPrazo / s.solApl * 100) : null;
    const emDia = !s.venc && dias != null && dias <= 7;
    return `<div class="card"><div class="row"><span class="av" style="width:44px;height:44px">${esc(ini(s.l.nome))}</span><div><h2 style="margin:0">${esc(s.l.nome)}</h2><div class="sm mut">${esc(s.equipe?.nome || '')} · ${s.nAg} agentes${s.l.obs ? ' · ' + esc(s.l.obs) : ''}</div></div><span class="sp"></span><div class="ring" style="--p:${pct ?? 0}" title="Solicitados aplicados dentro do prazo"><span>${pct == null ? '—' : pct + '%'}</span></div></div>
    <div class="kpis" style="margin:14px 0 12px;grid-template-columns:repeat(auto-fit,minmax(8em,1fr))"><div class="kpi"><div class="l">Último aplicado</div><div class="v" style="font-size:20px">${dias == null ? '—' : dias === 0 ? 'hoje' : dias + ' dias'}</div></div><div class="kpi"><div class="l">Aplicados</div><div class="v" style="font-size:20px">${s.apl}</div></div><div class="kpi"><div class="l">Solicitados pelo STO</div><div class="v" style="font-size:20px">${s.sol}</div></div><div class="kpi"><div class="l">Pendentes</div><div class="v" style="font-size:20px">${s.pend}${s.venc ? ` <span class="tag co">${s.venc} vencido${s.venc > 1 ? 's' : ''}</span>` : ''}</div></div><div class="kpi"><div class="l">Ocorrências a aplicar</div><div class="v" style="font-size:20px">${s.ocP}</div></div><div class="kpi"><div class="l">Tempo médio de resposta</div><div class="v" style="font-size:20px">${s.tm == null ? '—' : Math.round(s.tm) + 'h'}</div></div></div>
    <div class="agora"><div class="${s.pend + s.venc ? 'y' : ''}"><b>${s.pend + s.venc}</b><span>cards a aplicar${s.venc ? ` (${s.venc} vencido)` : ''}</span></div><div class="${s.acP ? 'y' : ''}"><b>${s.acP}</b><span>acompanhamentos pedidos</span></div><div class="${s.ocP ? 'y' : ''}"><b>${s.ocP}</b><span>ocorrências a aplicar</span></div></div>
    <div class="grid g2" style="gap:8px"><div class="seal ${emDia ? 'on' : ''}">${ic('check')}<div><b>Acompanhamento em dia</b><div class="mut">${emDia ? 'Sem vencidos e com aplicação recente' : 'Há pendência ou nenhuma aplicação nos últimos 7 dias'}</div></div></div>
    <div class="seal ${s.sol && s.solApl === s.sol ? 'on' : ''}">${ic('star')}<div><b>Solicitações atendidas</b><div class="mut">${s.solApl} de ${s.sol}</div></div></div></div></div>`;
  }).join('') || '<div class="card"><div class="empty">Nenhuma liderança cadastrada.</div></div>'}</div>`;
}

/* faixa compacta da liderança, usada no topo de cada equipe em Equipes */
export function faixaLideranca(s) {
  const dias = s.ult ? Math.floor((Date.now() - new Date(s.ult)) / 864e5) : null; const pct = s.solApl ? Math.round(s.noPrazo / s.solApl * 100) : null;
  const it = [['Último aplicado', dias == null ? '—' : dias === 0 ? 'hoje' : dias + ' dias'], ['Aplicados', s.apl], ['Pendentes', s.pend + s.venc + (s.venc ? ` <span class="tag co">${s.venc} vencido${s.venc > 1 ? 's' : ''}</span>` : '')],
    ['Solicitados no prazo', pct == null ? '—' : pct + '%'], ['Acompanhamentos', s.acP], ['Ocorrências a aplicar', s.ocP], ['Tempo de resposta', s.tm == null ? '—' : Math.round(s.tm) + 'h']];
  return `<div class="lidf"><div class="who"><span class="av">${esc(ini(s.l.nome))}</span><div><b>${esc(s.l.nome)}</b><div class="sm mut">Liderança</div></div></div>${it.map(([l, v]) => `<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div></div>`).join('')}</div>`;
}
