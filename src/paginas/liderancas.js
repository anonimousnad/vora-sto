/* Heads: resumo curto no topo de cada equipe (Equipes) e detalhe completo ao clicar. Continuidade do acompanhamento, sem ranking. */
import { sb } from '../sb.js';
import { esc, ini, ic, fdy, fdt } from '../ui.js';

export async function lidStats() {
  const [ld, eq, ag, fb, so, oc, er] = await Promise.all([
    sb.from('liderancas').select('*').eq('ativo', true).order('nome'),
    sb.from('equipes').select('*'),
    sb.from('agentes').select('id, nome, equipe_id, papel, ativo'),
    sb.from('feedbacks').select('agente_id, status, prazo, aplicado_em, atribuido_a, criado_em, conteudo'),
    sb.from('solicitacoes').select('*'),
    sb.from('ocorrencias').select('agente_id, erro_id, tipo, motivo, data_auditoria, aplicacao_responsavel, providencia, aplicada_em'),
    sb.from('erros_catalogo').select('id, curto'),
  ]);
  const AG = (id) => (ag.data || []).find((a) => a.id === id)?.nome || '';
  const ER = (id) => (er.data || []).find((e) => e.id === id)?.curto || 'Ocorrência';
  return (ld.data || []).map((l) => {
    const minha = 'lid:' + l.id;
    const fs = (fb.data || []).filter((f) => f.atribuido_a === minha && f.status !== 'cancelado');
    const apl = fs.filter((f) => f.status === 'aplicado');
    const pendL = fs.filter((f) => f.status === 'pendente').sort((a, b) => (a.prazo || '').localeCompare(b.prazo || ''));
    const venc = pendL.filter((f) => f.prazo && new Date(f.prazo) < new Date()).length;
    const sol = fs.filter((f) => f.conteudo?.origem === 'sto_sol');
    const solApl = sol.filter((f) => f.status === 'aplicado');
    const noPrazo = solApl.filter((f) => f.prazo && f.aplicado_em <= f.prazo).length;
    const tempos = solApl.filter((f) => f.aplicado_em).map((f) => (new Date(f.aplicado_em) - new Date(f.criado_em)) / 36e5);
    const ult = apl.map((f) => f.aplicado_em).sort().pop() || null;
    const acL = (so.data || []).filter((x) => x.para === minha && x.status === 'aberta');
    const ocL = (oc.data || []).filter((o) => o.aplicacao_responsavel === l.id && o.providencia && o.providencia !== 'Sem providência' && !o.aplicada_em);
    const recentes = apl.slice().sort((a, b) => (b.aplicado_em || '').localeCompare(a.aplicado_em || '')).slice(0, 8);
    return { l, equipe: (eq.data || []).find((e) => e.id === l.equipe_id), nAg: (ag.data || []).filter((a) => a.papel === 'agente' && a.ativo && a.equipe_id === l.equipe_id).length,
      apl: apl.length, pend: pendL.length - venc, venc, sol: sol.length, solApl: solApl.length, noPrazo, tm: tempos.length ? tempos.reduce((a, b) => a + b, 0) / tempos.length : null, ult,
      acP: acL.length, ocP: ocL.length,
      pendL: pendL.map((f) => ({ ag: AG(f.agente_id), tx: f.conteudo?.tipo || 'Feedback', ideia: f.conteudo?.ideia || '', prazo: f.prazo, venc: f.prazo && new Date(f.prazo) < new Date() })),
      acL: acL.map((x) => ({ ag: AG(x.agente_id), tx: x.texto, prazo: x.prazo })),
      ocL: ocL.map((o) => ({ ag: AG(o.agente_id), tx: o.tipo === 'administrativa' ? (o.motivo || 'Administrativa') : ER(o.erro_id), prov: o.providencia, d: o.data_auditoria })),
      recentes: recentes.map((f) => ({ ag: AG(f.agente_id), tx: f.conteudo?.tipo || 'Feedback', d: f.aplicado_em })) };
  });
}

const diasDe = (s) => (s.ult ? Math.floor((Date.now() - new Date(s.ult)) / 864e5) : null);
const ultTx = (d) => (d == null ? 'nenhum ainda' : d === 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`);

/* resumo curto no topo da equipe; clicar abre o detalhe */
export function faixaLideranca(s) {
  const d = diasDe(s), aplicar = s.pend + s.venc;
  return `<button class="lidf" data-lid="${s.l.id}" title="Ver detalhes de ${esc(s.l.nome)}"><span class="av">${esc(ini(s.l.nome))}</span>
    <span class="lidn"><b>${esc(s.l.nome)}</b><span class="sm mut">Head</span></span>
    <span class="lidc">Último aplicado <b>${ultTx(d)}</b></span>
    <span class="lidc ${s.venc ? 'y' : ''}"><b>${aplicar}</b> a aplicar${s.venc ? ` · ${s.venc} vencido${s.venc > 1 ? 's' : ''}` : ''}</span>
    ${s.ocP ? `<span class="lidc y"><b>${s.ocP}</b> ocorrência${s.ocP > 1 ? 's' : ''} a aplicar</span>` : ''}
    <span class="sp"></span><span class="lidv">Ver detalhes ${ic('chev', 15)}</span></button>`;
}

/* detalhe completo (abre em janela) */
export function detalheLideranca(s) {
  const d = diasDe(s), pct = s.solApl ? Math.round(s.noPrazo / s.solApl * 100) : null, emDia = !s.venc && d != null && d <= 7;
  const lista = (t, it, vazio) => `<h3 style="margin:16px 0 4px">${t}</h3>${it.length ? `<div class="list">${it.join('')}</div>` : `<p class="sm mut" style="margin:0">${vazio}</p>`}`;
  return `<div class="row"><span class="av" style="width:44px;height:44px">${esc(ini(s.l.nome))}</span><div><h2 style="margin:0">${esc(s.l.nome)}</h2><div class="sm mut">${esc(s.equipe?.nome || '')} · ${s.nAg} agentes${s.l.obs ? ' · ' + esc(s.l.obs) : ''}</div></div></div>
  <div class="kpis" style="margin:14px 0 12px;grid-template-columns:repeat(auto-fit,minmax(8em,1fr))"><div class="kpi"><div class="l">Último aplicado</div><div class="v" style="font-size:20px">${d == null ? '—' : d === 0 ? 'hoje' : d + ' dias'}</div></div><div class="kpi"><div class="l">Aplicados</div><div class="v" style="font-size:20px">${s.apl}</div></div><div class="kpi"><div class="l">Solicitados pelo STO</div><div class="v" style="font-size:20px">${s.sol}</div></div><div class="kpi"><div class="l">Solicitados no prazo</div><div class="v" style="font-size:20px">${pct == null ? '—' : pct + '%'}</div></div><div class="kpi"><div class="l">Tempo médio de resposta</div><div class="v" style="font-size:20px">${s.tm == null ? '—' : Math.round(s.tm) + 'h'}</div></div></div>
  <div class="agora" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div class="${s.pend + s.venc ? 'y' : ''}"><b>${s.pend + s.venc}</b><span>cards a aplicar${s.venc ? ` (${s.venc} vencido${s.venc > 1 ? 's' : ''})` : ''}</span></div><div class="${s.acP ? 'y' : ''}"><b>${s.acP}</b><span>acompanhamentos pedidos</span></div><div class="${s.ocP ? 'y' : ''}"><b>${s.ocP}</b><span>ocorrências a aplicar</span></div></div>
  <div class="grid g2" style="gap:8px"><div class="seal ${emDia ? 'on' : ''}">${ic('check')}<div><b>Acompanhamento em dia</b><div class="mut">${emDia ? 'Sem vencidos e com aplicação recente' : 'Há pendência ou nenhuma aplicação nos últimos 7 dias'}</div></div></div>
  <div class="seal ${s.sol && s.solApl === s.sol ? 'on' : ''}">${ic('star')}<div><b>Solicitações atendidas</b><div class="mut">${s.solApl} de ${s.sol}</div></div></div></div>
  ${lista('Cards a aplicar', s.pendL.map((x) => `<div class="li"><span class="dot ${x.venc ? '' : 'g'}"></span><div class="tx"><b class="sm">${esc(x.ag)}</b> <span class="tag ${x.venc ? 'co' : 'ln'}">${x.venc ? 'Vencido' : 'Pendente'}</span><div class="sm">${esc(x.tx)}${x.ideia ? ' · ' + esc(x.ideia) : ''}</div>${x.prazo ? `<div class="sm mut">prazo ${fdt(x.prazo)}</div>` : ''}</div></div>`), 'Nenhum card pendente.')}
  ${lista('Acompanhamentos pedidos', s.acL.map((x) => `<div class="li"><span class="dot g"></span><div class="tx"><b class="sm">${esc(x.ag)}</b><div class="sm">${esc(x.tx)}</div>${x.prazo ? `<div class="sm mut">prazo ${fdy(x.prazo)}</div>` : ''}</div></div>`), 'Nenhum acompanhamento aberto.')}
  ${lista('Ocorrências a aplicar', s.ocL.map((x) => `<div class="li"><span class="dot"></span><div class="tx"><b class="sm">${esc(x.ag)}</b><div class="sm">${esc(x.tx)} · ${esc(x.prov)}</div><div class="sm mut">auditoria ${fdy(x.d)}</div></div></div>`), 'Nenhuma ocorrência a aplicar.')}
  ${lista('Últimos feedbacks aplicados', s.recentes.map((x) => `<div class="li"><span class="dot k"></span><div class="tx"><b class="sm">${esc(x.ag)}</b><div class="sm">${esc(x.tx)}</div><div class="sm mut">${x.d ? fdt(x.d) : ''}</div></div></div>`), 'Nenhum aplicado ainda.')}
  <div class="foot"><button class="btn" data-close>Fechar</button></div>`;
}
