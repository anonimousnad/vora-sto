/* Financeiro (diretoria e administração): por equipe, o salário final do head e de cada agente no mês,
   com o resumo do cálculo. Head: fixo + % sobre o líquido da equipe. Agente: fixo + % sobre o líquido das próprias contas.
   Líquido = bruto − desconto. Os percentuais e salários vêm do que a administração cadastrou. */
import { sb } from '../sb.js';
import { esc, ini, MES, today } from '../ui.js';

const UI = { mes: null, aberto: {} };
const brl = (v) => (v == null ? '—' : 'R$ ' + (+v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const brl0 = (v) => (v == null ? '—' : 'R$ ' + Math.round(+v).toLocaleString('pt-BR'));
const pct = (v) => (+v).toLocaleString('pt-BR', { maximumFractionDigits: 3 }) + '%';
const nomeMes = (m) => `${MES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;

export async function paginaFinanceiro() {
  const hoje = today(); UI.mes ||= hoje.slice(0, 7);
  const meses = [...Array(6)].map((_, i) => { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const [eq, ld, ag, cf, rl, rg] = await Promise.all([
    sb.from('equipes').select('id, nome').eq('ativo', true).order('ordem'),
    sb.from('liderancas').select('id, nome, equipe_id').eq('ativo', true),
    sb.from('agentes').select('id, nome, equipe_id, ativo').eq('papel', 'agente').order('nome'),
    sb.from('configuracoes').select('*').in('chave', ['head_comissao_pct', 'head_desconto_liquido_pct']),
    sb.from('remuneracao_lideranca').select('*'),
    sb.from('remuneracao_agente_regra').select('*').maybeSingle(),
  ]);
  let rc = []; for (let i = 0; ; i += 1000) { const { data } = await sb.from('resultados_contas').select('agente_id, equipe_id, faturamento').eq('mes', `${UI.mes}-01`).order('id').range(i, i + 999); rc = rc.concat(data || []); if (!data || data.length < 1000) break; }
  const cfg = Object.fromEntries((cf.data || []).map((x) => [x.chave, +x.valor]));
  const desc = cfg.head_desconto_liquido_pct ?? 10, comH = cfg.head_comissao_pct ?? 20;
  const regra = rg.data || {}; const salA = regra.salario != null ? +regra.salario : null, comA = regra.comissao_pct != null ? +regra.comissao_pct : null;
  const regraOk = salA != null || comA != null;
  const liq = (v) => v * (1 - desc / 100);

  let totFat = 0, totFolha = 0, totHeads = 0, totAg = 0;
  const blocos = (eq.data || []).map((e) => {
    const R = rc.filter((r) => r.equipe_id === e.id), fat = R.reduce((s, r) => s + (+r.faturamento || 0), 0);
    const h = (ld.data || []).find((l) => l.equipe_id === e.id);
    const salH = h ? (rl.data || []).find((r) => r.lideranca_id === h.id)?.salario : null;
    const comHv = liq(fat) * comH / 100, totH = (salH != null ? +salH : 0) + comHv;
    const ags = (ag.data || []).filter((a) => a.equipe_id === e.id && (a.ativo || R.some((r) => r.agente_id === a.id))).map((a) => {
      const meu = R.filter((r) => r.agente_id === a.id), f = meu.reduce((s, r) => s + (+r.faturamento || 0), 0);
      const c = comA != null ? liq(f) * comA / 100 : 0;
      return { a, n: meu.length, f, c, tot: regraOk ? (salA || 0) + c : null };
    }).sort((x, y) => (y.tot ?? 0) - (x.tot ?? 0) || y.n - x.n);
    const folhaAg = ags.reduce((s, x) => s + (x.tot || 0), 0), folha = (h ? totH : 0) + folhaAg;
    totFat += fat; totFolha += folha; totHeads += h ? totH : 0; totAg += folhaAg;
    const aberto = UI.aberto[e.id] !== false;
    const linhaHead = h ? `<div class="fnh"><span class="av">${esc(ini(h.nome))}</span><div class="fnt"><b>${esc(h.nome)}</b><span class="sm mut">Head · fixo ${salH != null ? brl0(salH) : 'a definir'} + ${pct(comH)} de ${brl0(liq(fat))} líquido = ${brl0(comHv)} de comissão</span></div><div class="fnv">${brl(totH)}</div></div>` : '';
    const linhasAg = ags.map((x) => `<div class="fnl"><div class="fnt"><b>${esc(x.a.nome)}</b>${x.a.ativo ? '' : ' <span class="tag ln">desligado</span>'}<span class="sm mut">${x.n} conta${x.n !== 1 ? 's' : ''} · ${brl0(x.f)}${regraOk ? ` · fixo ${salA != null ? brl0(salA) : '—'}${comA != null ? ` + ${pct(comA)} de ${brl0(liq(x.f))} = ${brl0(x.c)}` : ''}` : ''}</span></div><div class="fnv">${x.tot == null ? '<span class="mut">a definir</span>' : brl(x.tot)}</div></div>`).join('');
    return `<div class="card mb"><button class="fnhd" data-fneq="${e.id}"><h2 style="margin:0">${esc(e.nome)}</h2><span class="sp"></span>
      <span class="fnk"><small>Faturamento</small><b>${brl0(fat)}</b></span><span class="fnk"><small>Folha da equipe</small><b>${brl0(folha)}</b></span><span class="fnk"><small>Folha ÷ faturamento</small><b>${fat ? pct(Math.round(folha / fat * 1000) / 10) : '—'}</b></span><span class="fnc">${aberto ? '▾' : '▸'}</span></button>
      ${aberto ? `<div class="fnb">${linhaHead}${ags.length ? `<div class="fng">Agentes · ${ags.length}</div>${linhasAg}` : ''}<div class="fnf"><span>Total da equipe${regraOk ? '' : ' (sem os agentes, regra a definir)'}</span><b>${brl(folha)}</b></div></div>` : ''}</div>`;
  }).join('');

  const kpi = (l, v, n, cls = '') => `<div class="kpi ${cls}"><div class="l">${l}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  return `<div class="top"><div><h1>Financeiro</h1><div class="sub">Salário final de heads e agentes por equipe. Líquido = faturamento − ${pct(desc)}.</div></div>
    <div class="ctrls"><select id="fnmes" aria-label="Mês">${meses.map((m) => `<option value="${m}" ${m === UI.mes ? 'selected' : ''}>${nomeMes(m)}</option>`).join('')}</select></div></div>
    <div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(11em,1fr))">${kpi('Faturamento', brl0(totFat), nomeMes(UI.mes))}${kpi('Folha de heads', brl0(totHeads))}${kpi('Folha de agentes', regraOk ? brl0(totAg) : 'a definir', regraOk ? '' : 'regra salarial ainda não cadastrada')}${kpi('Folha total', brl0(totFolha), totFat ? `${pct(Math.round(totFolha / totFat * 1000) / 10)} do faturamento` : '', 'hl')}</div>
    ${blocos}
    <p class="sm mut">Head: fixo + ${pct(comH)} do líquido da equipe. Agente: ${regraOk ? `fixo ${salA != null ? brl0(salA) : '—'}${comA != null ? ` + ${pct(comA)} do líquido das próprias contas` : ''}` : 'regra salarial ainda não cadastrada'}. Os valores do mês corrente mudam conforme os resultados entram.</p>`;
}

export function acoesFinanceiro(e, ctx, render) {
  if (ctx.rota !== 'financeiro') return;
  if (e.type === 'change' && e.target.id === 'fnmes') { UI.mes = e.target.value; return render(); }
  const b = e.type === 'click' && e.target.closest('[data-fneq]');
  if (b) { const id = b.dataset.fneq; UI.aberto[id] = UI.aberto[id] === false; render(); }
}
