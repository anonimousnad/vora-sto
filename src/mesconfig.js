/* Configurações manuais da virada de mês: avisa quem precisa agir e permite resolver ali mesmo.
   · dias úteis do mês (base da meta do dia do pote): head, suporte, financeiro e STO
   · folha do mês anterior ainda não disparada: financeiro
   · metas do mês do closer */
import { sb } from './sb.js';
import { $, esc, MES, toast, modal, closeM } from './ui.js';
import { aviso } from './avisos.js';

const nomeMes = (m) => `${MES[+m.slice(5, 7) - 1].toLowerCase()} de ${m.slice(0, 4)}`;
const mesDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
export const DU = ['admin', 'lider', 'suporte', 'financeiro'];

export async function pendenciasMes(ctx) {
  const p = ctx.perfil; if (!p) return [];
  const hoje = new Date(), atual = mesDe(hoje), prox = mesDe(new Date(hoje.getFullYear(), hoje.getMonth() + 1, 1)), ant = mesDe(new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1));
  const out = [];
  if (DU.includes(p.perfil)) {
    const { data } = await sb.from('dias_uteis_mes').select('mes, dias').in('mes', [atual, prox]);
    const tem = (m) => (data || []).some((x) => String(x.mes).slice(0, 10) === m);
    if (!tem(atual)) out.push({ t: `Dias úteis de ${nomeMes(atual)} não definidos`, x: 'A meta do dia do pote está usando 23 dias.', acao: 'du', mes: atual });
    if (hoje.getDate() >= 20 && !tem(prox)) out.push({ t: `Defina os dias úteis de ${nomeMes(prox)}`, x: 'Base da meta do dia do pote de ouro no próximo mês.', acao: 'du', mes: prox });
  }
  if (p.perfil === 'financeiro' && hoje.getDate() <= 10) {
    const { data } = await sb.from('folha_meses').select('status').eq('mes', ant).maybeSingle();
    if (!data || data.status === 'aberta') out.push({ t: `Folha de ${nomeMes(ant)} ${data ? 'ainda não foi disparada' : 'ainda não foi preparada'}`, x: 'Prepare, ajuste e dispare a confirmação.', rota: 'folha' });
  }
  if (p.perfil === 'closer' && p.agente_id) {
    const { data } = await sb.from('metas_closer').select('mes').eq('closer_id', p.agente_id).eq('mes', atual).maybeSingle();
    if (!data) out.push({ t: `Defina suas metas de ${nomeMes(atual)}`, x: 'Sem metas do mês, vale a última que você definiu.', rota: 'head' });
  }
  return out;
}

export function faixaPendencias(lista) {
  if (!lista.length) return '';
  return `<div class="mcfg">${lista.map((x, i) => `<div><span class="dot"></span><span><b>${esc(x.t)}</b> <span class="mut">${esc(x.x)}</span></span><button class="btn s" data-mcfg="${i}">${x.acao === 'du' ? 'Definir' : 'Abrir'}</button></div>`).join('')}</div>`;
}

export function avisarPendencias(ctx, lista) {
  const k = `sto.mcfg.${ctx.perfil.id}.${new Date().toLocaleDateString('sv')}`;
  try { if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch { return; }
  for (const x of lista) aviso(x.t, x.x, x.rota || '');
}

export async function formDiasUteis(mes, render) {
  const hoje = new Date(), meses = [0, 1, 2].map((k) => mesDe(new Date(hoje.getFullYear(), hoje.getMonth() + k, 1)));
  const { data } = await sb.from('dias_uteis_mes').select('mes, dias').in('mes', meses);
  const val = (m) => (data || []).find((x) => String(x.mes).slice(0, 10) === m)?.dias ?? '';
  modal(`<h2>Dias úteis do mês</h2><p class="sm mut" style="margin-top:0">Base da meta do dia do pote de ouro: meta de contas do mês ÷ dias úteis. Conte os sábados trabalhados.</p>
    <form class="form" id="fdu">${meses.map((m) => `<label class="f">${nomeMes(m)}<input type="number" min="1" max="31" data-du="${m}" value="${val(m)}" placeholder="Ex.: 23"${m === mes ? ' autofocus' : ''}></label>`).join('')}
    <div class="err" id="duerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#fdu').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const linhas = [...document.querySelectorAll('[data-du]')].filter((i) => i.value.trim()).map((i) => ({ mes: i.dataset.du, dias: +i.value }));
    if (linhas.some((x) => !(x.dias >= 1 && x.dias <= 31))) return ($('#duerr').textContent = 'Use um número de 1 a 31.');
    if (!linhas.length) return closeM();
    const { error } = await sb.from('dias_uteis_mes').upsert(linhas.map((x) => ({ ...x, definido_em: new Date().toISOString() })), { onConflict: 'mes' });
    if (error) return ($('#duerr').textContent = error.message);
    closeM(); toast('Dias úteis salvos.'); render();
  });
}
