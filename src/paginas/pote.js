/* Pote de ouro: competição semanal entre equipes. O cofre enche com a meta do dia batida e com clientes de perfil alto.
   Ganha o time com mais pontos (mínimo definido na promoção); 30% para quem mais colocou contas no time vencedor,
   10% para quem mais pontuou no escritório (outra pessoa) e 60% para o happy hour do time. */
import { sb } from '../sb.js';
import { esc, today, fdy, lembrar } from '../ui.js';
import { formDiasUteis } from '../mesconfig.js';

const UI = lembrar('pote', { sem: null }, ['sem']);
const brl0 = (v) => 'R$ ' + Math.round(+v || 0).toLocaleString('pt-BR');
const DS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const segunda = (iso) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const soma = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

/* pote desenhado em SVG; nivel de 0 a 1; linha do mínimo opcional */
// escala dos potes: o mínimo fica no meio e a equipe líder com folga até a borda
export const escalaPote = (min, eqs) => Math.max(min * 2, ...eqs.map((e) => +e.pontos * 1.4));
export function pote(nivel, minimo, id, grande) {
  const topo = 46, fundo = 150, h = (fundo - topo) * Math.max(0, Math.min(0.86, nivel)), y = fundo - h;   // nunca enche até a borda (não transborda)
  const ym = minimo != null ? fundo - (fundo - topo) * Math.min(1, minimo) : null;
  return `<svg viewBox="0 0 180 170" class="pote${grande ? ' g' : ''}" aria-hidden="true">
    <defs><clipPath id="pc${id}"><path d="M30 46 Q22 60 22 92 Q22 150 90 152 Q158 150 158 92 Q158 60 150 46 Z"/></clipPath>
    <linearGradient id="pg${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F7C948"/><stop offset="1" stop-color="#D99A0E"/></linearGradient></defs>
    <path d="M30 46 Q22 60 22 92 Q22 150 90 152 Q158 150 158 92 Q158 60 150 46 Z" fill="#26262c"/>
    <g clip-path="url(#pc${id})"><rect x="0" y="${y}" width="180" height="${h + 4}" fill="url(#pg${id})" class="pfill"/>
      ${h > 6 ? `<ellipse cx="90" cy="${y}" rx="80" ry="5" fill="#FBE08A" opacity=".85"/>` : ''}
      ${h > 14 ? [[60, y + 12], [104, y + 20], [82, y + 34], [124, y + 9]].filter(([, cy]) => cy < fundo - 6).map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="5" fill="#FBE08A" opacity=".55"/>`).join('') : ''}</g>
    ${ym != null && minimo < 1 ? `<line x1="26" x2="154" y1="${ym}" y2="${ym}" stroke="#fff" stroke-dasharray="4 4" opacity=".55"/>` : ''}
    <rect x="18" y="34" width="144" height="14" rx="7" fill="#33333b"/>
    <path d="M44 152 L36 164 M136 152 L144 164" stroke="#26262c" stroke-width="7" stroke-linecap="round"/></svg>`;
}

export async function paginaPote() {
  const hoje = today(); UI.sem ||= segunda(hoje);
  const semanas = [...Array(8)].map((_, i) => soma(segunda(hoje), -7 * i));
  const { data: P, error } = await sb.rpc('pote_semana', { p_seg: UI.sem });
  const top = `<div class="top"><div><h1>Pote de ouro</h1><div class="sub">Competição entre equipes, de segunda a domingo.</div></div>
    <div class="ctrls"><select id="psem" aria-label="Semana">${semanas.map((s) => `<option value="${s}" ${s === UI.sem ? 'selected' : ''}>${fdy(s).slice(0, 5)} a ${fdy(soma(s, 6)).slice(0, 5)}${s === segunda(hoje) ? ' (esta semana)' : ''}</option>`).join('')}</select></div></div>`;
  if (error) return `${top}<div class="card">Não foi possível carregar: ${esc(error.message)}</div>`;
  if (!P) return `${top}<div class="card"><div class="empty">A promoção do pote de ouro não está cadastrada.</div></div>`;
  const par = P.parametros, eqs = P.equipes || [], min = +par.minimo || 50, aberta = P.fim >= hoje;
  const escala = escalaPote(min, eqs);
  const lider = eqs[0], venc = P.vencedor;
  const quem = (x) => `<span>${x ? `<b>${esc(x.nome)}</b> <span class="mut">${x.pontos} conta${+x.pontos === 1 ? '' : 's'}</span>` : '<span class="mut">—</span>'}</span>`;
  const cofreMax = Math.max(1000, +P.cofre * 1.25);
  const hero = `<div class="card mb phero">${pote(+P.cofre / cofreMax, null, 'c', true)}
    <div class="pht"><div class="lbl">No cofre ${aberta ? '<span class="tag yl">parcial · semana em andamento</span>' : '<span class="tag ok">semana encerrada</span>'}</div>
      <div class="pcv">${brl0(P.cofre)}</div>
      <div class="sm mut">${venc ? `${aberta ? 'Liderando' : 'Vencedor'}: <b style="color:var(--ink)">${esc(venc.nome)}</b> com ${venc.pontos} pontos` : lider && +lider.pontos > 0 ? `Ninguém chegou aos ${min} pontos ainda. Mais perto: ${esc(lider.nome)} (${lider.pontos})` : `O time precisa de ${min} pontos para levar o pote.`}</div>
      <div class="pdist">
        <div><span>${par.pct_agente}% · quem mais pontuou no time vencedor</span>${quem(P.agente_time)}<b>${brl0(+P.cofre * par.pct_agente / 100)}</b></div>
        <div><span>${par.pct_escritorio}% · quem mais pontuou no escritório</span>${quem(P.agente_escritorio)}<b>${brl0(+P.cofre * par.pct_escritorio / 100)}</b></div>
        <div><span>${par.pct_time}% · happy hour do time</span><span>${venc ? `<b>${esc(venc.nome)}</b>` : '<span class="mut">—</span>'}</span><b>${brl0(+P.cofre * par.pct_time / 100)}</b></div>
      </div></div></div>`;
  const times = eqs.map((e, k) => `<div class="card pteam${venc && venc.id === e.id ? ' win' : ''}">
    <div class="row" style="gap:8px"><h2 style="margin:0">${esc(e.nome)}</h2><span class="sp"></span>${venc && venc.id === e.id ? `<span class="tag co">${aberta ? 'liderando' : 'venceu'}</span>` : ''}</div>
    ${pote(+e.pontos / escala, min / escala, k)}
    <div class="ppts"><b>${e.pontos}</b> pontos <span class="mut">· mínimo ${min}</span></div>
    <div class="pdias">${(e.dias || []).map((d, i) => `<div class="${d.bateu ? 'ok' : ''}${d.data > hoje ? ' fut' : ''}" title="${fdy(d.data)}: ${d.contas} conta${d.contas === 1 ? '' : 's'}${d.altos ? `, ${d.altos} alto` : ''}"><span>${DS[i]}</span><b>${d.bateu ? '✓' : d.data > hoje ? '' : d.contas}</b>${d.altos ? `<i>${'★'.repeat(Math.min(3, d.altos))}</i>` : '<i></i>'}</div>`).join('') || '<p class="sm mut">Sem meta de equipe na planilha deste mês.</p>'}</div>
    <div class="sm mut">${e.dias_meta} dia${e.dias_meta === 1 ? '' : 's'} de meta${e.meta_dia ? ` (meta do dia: ${e.meta_dia} conta${e.meta_dia === 1 ? '' : 's'})` : ''} · ${e.altos} cliente${e.altos === 1 ? '' : 's'} alto/altíssimo</div></div>`).join('');
  const ranking = (P.agentes || []).length ? `<div class="card"><h2>Quem mais colocou contas</h2>${P.agentes.map((a, i) => `<div class="prow"><div class="prt"><b>${i + 1}º ${esc(a.nome)}</b><span class="sm mut">${esc(eqs.find((e) => e.id === a.equipe_id)?.nome || '')}${a.altos ? ` · ${a.altos} alto` : ''}</span></div><div class="prv"><b>${a.pontos} conta${+a.pontos === 1 ? '' : 's'}</b></div></div>`).join('')}</div>` : '';
  return `${top}${hero}<div class="grid pgrid mb">${times}</div>${ranking}
    <p class="sm mut"><b>Times:</b> meta do dia batida: ${par.ponto_meta} pontos e ${brl0(par.cofre_meta)} no cofre. Cliente alto ou altíssimo: ${par.ponto_alto} pontos e ${brl0(par.cofre_alto)} no cofre (sai se a validação recusar). <b>Cofre:</b> ${par.pct_agente}% para quem mais colocou contas no time vencedor, ${par.pct_escritorio}% para quem mais colocou contas no escritório (depois dele) e ${par.pct_time}% de happy hour para o time vencedor. Empate entre agentes: faturamento. A meta do dia (segunda a sábado) é a meta de contas do mês ÷ os dias úteis do mês. <button class="lgh" id="pdu">Dias úteis</button> Prêmios individuais entram no salário depois de 3 dias úteis.</p>`;
}

export function acoesPote(e, ctx, render) {
  if (ctx.rota !== 'pote') return;
  if (e.type === 'change' && e.target.id === 'psem') { UI.sem = e.target.value; render(); }
  if (e.type === 'click' && e.target.closest('#pdu')) formDiasUteis(null, render);
}
