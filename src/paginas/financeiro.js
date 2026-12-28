/* Financeiro: salário final de cada pessoa no mês, por equipe, com o resumo do cálculo e as promoções.
   - Diretoria: heads e agentes.  - Administração e setor financeiro: também closers e STO.
   - O setor financeiro (e a administração) mudam as regras: salários, percentuais e metas; tudo fica no histórico.
   Promoções em validação aparecem como parcial, fora do total. */
import { atualizarPromocoes } from '../promogera.js';
import { tituloPromo } from '../titulo.js';
import { sb } from '../sb.js';
import { $, esc, ini, MES, today, toast, modal, closeM, fdt, fdy, lembrar } from '../ui.js';
import { calcularMes } from '../calculo.js';
import { blocoCustos, trocarNatureza } from './custos.js';

const UI = lembrar('financeiro', { mes: null, aberto: {}, aba: 'sal' }, ['mes', 'aba']);
const brl = (v) => (v == null ? '—' : 'R$ ' + (+v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const brl0 = (v) => (v == null ? '—' : 'R$ ' + Math.round(+v).toLocaleString('pt-BR'));
const pct = (v) => (+v).toLocaleString('pt-BR', { maximumFractionDigits: 3 }) + '%';
const nomeMes = (m) => `${MES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;
const numBR = (s) => (String(s ?? '').trim() === '' ? null : +String(s).trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
const STAT = { andamento: 'em andamento', carencia: 'em carência', validacao: 'a validar', revisao: 'em revisão', validada: 'validada' };
let D = null;

export async function paginaFinanceiro(ctx) {
  const pf = ctx.perfil.perfil, edita = ['financeiro', 'diretoria', 'admin'].includes(pf), tudo = true;
  const hoje = today(); UI.mes ||= hoje.slice(0, 7);
  const meses = [...Array(6)].map((_, i) => { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  atualizarPromocoes(`${UI.mes}-01`);
  let C;
  try { C = await calcularMes(UI.mes, { sto: tudo, closers: tudo, contas: tudo, internos: tudo }); } catch (e) { return `<div class="card">Não foi possível calcular: ${esc(e.message)}</div>`; }
  D = { C, edita };
  const P = C.pessoas;
  const soma = (f, k) => P.filter(f).reduce((s, x) => s + (x[k] || 0), 0);
  const linha = (x, destaque) => {
    const promos = x.promos.length ? `<div class="fnp">${x.promos.map((p) => `<span class="tag ${p.status === 'validada' ? 'ok' : 'yl'}" title="${esc(p.detalhe || '')}">${esc(p.nome)} ${brl0(p.valor)}${p.status === 'validada' ? '' : ' · ' + STAT[p.status]}</span>`).join('')}</div>` : '';
    const extra = (x.desconto ? `<small class="neg">− ${brl0(x.desconto)} em ocorrências</small>` : '') + (x.promoParcial ? `<small>+ ${brl0(x.promoParcial)} em validação</small>` : '');
    return `<div class="fnl ${destaque ? 'fnh' : ''}" data-fnp>${destaque ? `<span class="av">${esc(ini(x.nome))}</span>` : ''}<div class="fnt"><button class="lgh fnnome" data-fndet="${esc(x.pessoa)}" title="Ver tudo de ${esc(x.nome)} no mês"><b>${esc(x.nome)}</b></button>${x.desligado ? ' <span class="tag ln">desligado</span>' : ''}${destaque ? ` <span class="sm mut">${x.papel}</span>` : ''}
      <div class="fdet"><span class="sm mut">${destaque ? '' : `${x.contas} conta${x.contas !== 1 ? 's' : ''} · ${brl0(x.fat)} · `}${esc(x.explica)}${x.comissao ? ` = ${brl0(x.comissao - (x.extras || []).reduce((s, e) => s + e.valor, 0))} de comissão` : ''}${(x.extras || []).map((e) => ` + ${esc(e.nome)} ${brl0(e.valor)}`).join('')}</span>${promos}${extra ? `<div class="fnv2">${extra}</div>` : ''}</div></div>
      <div class="fnv">${x.regraOk ? brl(x.total) : '<span class="mut">a definir</span>'}${D.edita && x.fixo == null ? `<button class="btn s fnsal" data-fnsal="${esc(x.pessoa)}" title="Salário fixo de ${esc(x.nome)}">Definir salário</button>` : ''}</div></div>`;
  };
  const card = (id, titulo, fat, gente, cabeca) => {
    const folha = gente.reduce((s, x) => s + (x.regraOk ? x.total : 0), 0) + (cabeca ? cabeca.total : 0), parcial = gente.reduce((s, x) => s + x.promoParcial, 0) + (cabeca?.promoParcial || 0);
    const aberto = UI.aberto[id] !== false;
    return `<div class="card mb"><button class="fnhd" data-fneq="${id}"><h2 style="margin:0">${esc(titulo)}</h2><span class="sp"></span>
      ${fat != null ? `<span class="fnk"><small>Faturamento</small><b>${brl0(fat)}</b></span>` : ''}<span class="fnk"><small>Folha</small><b>${brl0(folha)}</b></span>${fat ? `<span class="fnk"><small>Folha ÷ faturamento</small><b>${pct(Math.round(folha / fat * 1000) / 10)}</b></span>` : ''}<span class="fnc">${aberto ? '▾' : '▸'}</span></button>
      ${aberto ? `<div class="fnb">${cabeca ? linha(cabeca, true) : ''}${gente.length ? `${cabeca ? `<div class="fng">Agentes · ${gente.length}</div>` : ''}${gente.map((x) => linha(x)).join('')}` : ''}
      <div class="fnf"><span>Total${parcial ? ` <small class="mut">· mais ${brl0(parcial)} em validação</small>` : ''}</span><b>${brl(folha)}</b></div></div>` : ''}</div>`;
  };
  const blocos = C.equipes.map((e) => {
    const head = P.find((x) => x.papel === 'Head' && x.equipe_id === e.id);
    const ags = P.filter((x) => x.papel === 'Agente' && x.equipe_id === e.id).sort((a, b) => b.total - a.total || b.contas - a.contas);
    return card(e.id, e.nome, P.filter((x) => x.papel === 'Agente' && x.equipe_id === e.id).reduce((s, x) => s + x.fat, 0) || head?.fat || 0, ags, head);
  }).join('');
  const closers = P.filter((x) => x.papel === 'Closer'), sto = P.filter((x) => x.papel === 'STO'), internos = P.filter((x) => x.papel === 'Equipe interna');
  const totFolha = P.reduce((s, x) => s + (x.regraOk ? x.total : 0), 0);
  const kpi = (l, v, n, cls = '') => `<div class="kpi ${cls}"><div class="l">${l}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  return `<div class="top"><div><h1>Financeiro</h1><div class="sub">Salário final por pessoa${tudo ? '' : ' (heads e agentes)'}. Líquido = faturamento − ${pct(C.desc)} (heads, closers e STO); agentes ganham sobre o faturamento bruto. Promoções em validação ficam à parte, fora do total.</div></div>
    <div class="ctrls"><select id="fnmes" aria-label="Mês">${meses.map((m) => `<option value="${m}" ${m === UI.mes ? 'selected' : ''}>${nomeMes(m)}</option>`).join('')}</select>${edita ? '<button class="btn s" id="fnhist">Histórico</button><button class="btn s" id="fncom">Comissões</button><button class="btn p" id="fnreg">Regras de remuneração</button>' : ''}</div></div>
    <div class="seg mb"><button class="${UI.aba !== 'custos' ? 'on' : ''}" data-fnaba="sal">Salários</button><button class="${UI.aba === 'custos' ? 'on' : ''}" data-fnaba="custos">Custos</button></div>
    ${UI.aba === 'custos' ? await blocoCustos(UI.mes, C) : `<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">${kpi('Faturamento', brl0(C.fatTotal), nomeMes(UI.mes))}${kpi('Promoções validadas', brl0(soma(() => true, 'promoValidada')))}${kpi('Em validação', brl0(soma(() => true, 'promoParcial')), 'parcial, fora do total')}${kpi('Folha total', brl0(totFolha), C.fatTotal ? `${pct(Math.round(totFolha / C.fatTotal * 1000) / 10)} do faturamento` : '', 'hl')}</div>
    ${C.regraOk ? '' : '<div class="note mb">A regra salarial dos agentes ainda não foi cadastrada: os agentes aparecem como "a definir" e ficam fora da folha.</div>'}
    ${blocos}${closers.length ? card('closers', 'Closers', null, closers) : ''}${sto.length ? card('sto', 'STO', null, sto) : ''}${internos.length ? card('internos', 'Equipe interna', null, internos) : ''}`}`;
}

/* ---------- regras de remuneração ---------- */
export async function regrasRemuneracao(render) { if (!UI.mes) UI.mes = new Date().toLocaleDateString('sv').slice(0, 7); return formRegras(render); }
async function formRegras(render) {
  const [cf, rl, rc, rg, st, ld, cl, mc, pf, ags, eqs] = await Promise.all([
    sb.from('configuracoes').select('*').in('chave', ['head_comissao_pct', 'head_comissao_meta_pct', 'head_desconto_liquido_pct', 'closer_pct_base', 'closer_pct_meta_equipe', 'meta_individual']),
    sb.from('remuneracao_lideranca').select('*'), sb.from('remuneracao_closer').select('*'), sb.from('remuneracao_agente_regra').select('*').maybeSingle(),
    sb.from('remuneracao_conta').select('*'), sb.from('liderancas').select('id, nome').eq('ativo', true).order('nome'),
    sb.from('agentes').select('id, nome, meta_agentes, fat_auxilios, meta_por_agente, pct_base, pct_meta').eq('papel', 'closer').eq('ativo', true).order('nome'), sb.from('metas_closer').select('*').eq('mes', `${UI.mes}-01`),
    sb.from('perfis').select('id, nome, perfil').eq('perfil', 'admin').eq('ativo', true),
    sb.from('agentes').select('id, nome, equipe_id, ativo').eq('papel', 'agente').order('nome'), sb.from('equipes').select('id, nome'),
  ]);
  const c = Object.fromEntries((cf.data || []).map((x) => [x.chave, x.valor]));
  const v = (x) => (x == null ? '' : String(x).replace('.', ','));
  const campo = (id, rot, val, ph = '') => `<label class="f">${rot}<input id="${id}" inputmode="decimal" value="${esc(v(val))}" placeholder="${ph}"></label>`;
  const stos = (pf.data || []).map((p) => ({ p, r: (st.data || []).find((x) => x.perfil_id === p.id) }));
  modal(`<h2>Regras de remuneração</h2><form class="form" id="freg2">
    <div class="lbl">Geral</div><div class="fr">${campo('g_des', 'Desconto do líquido (%)', c.head_desconto_liquido_pct)}${campo('g_ref', 'Referência de contas do agente', c.meta_individual)}</div>
    <div class="lbl" style="margin-top:8px">Agentes</div><div class="fr">${campo('a_sal', 'Salário fixo (R$)', rg.data?.salario, 'a definir')}<span></span></div>
    <div class="plf"><div><div class="sm"><b>Faixas de comissão</b> <span class="mut">· % sobre todo o faturamento bruto, pela maior faixa alcançada</span></div>
      ${[...(rg.data?.faixas || []), {}, {}].map((f) => `<div class="plr"><span class="sm mut">a partir de</span><input data-fxmin inputmode="numeric" value="${f.min ?? ''}" aria-label="Contas da faixa"><span class="sm mut">contas →</span><input data-fxpct inputmode="decimal" value="${f.pct != null ? v(f.pct) : ''}" aria-label="Percentual da faixa"><span class="sm mut">%</span></div>`).join('')}</div>
    <div><div class="sm"><b>GOALs</b> <span class="mut">· cumulativos: cada meta alcançada soma o prêmio</span></div>
      ${[...(rg.data?.goals || []), {}, {}].map((g) => `<div class="plr"><span class="sm mut">ao atingir</span><input data-gc inputmode="numeric" value="${g.contas ?? ''}" aria-label="Contas do GOAL"><span class="sm mut">contas → R$</span><input data-gv inputmode="decimal" value="${g.valor != null ? v(g.valor) : ''}" aria-label="Prêmio do GOAL"></div>`).join('')}</div></div>
    <p class="sm mut" style="margin:0">Para tirar uma faixa ou um GOAL, apague os dois campos da linha.</p>
    <div class="lbl" style="margin-top:8px">Heads</div><div class="fr">${campo('h_com', 'Comissão (% do líquido da equipe)', c.head_comissao_pct)}${campo('h_comm', 'Comissão com a meta de contas batida (%)', c.head_comissao_meta_pct)}</div>
    <div class="fr" style="flex-wrap:wrap">${(ld.data || []).map((l) => campo('h_' + l.id, `Salário de ${esc(l.nome)} (R$)`, (rl.data || []).find((r) => r.lideranca_id === l.id)?.salario)).join('')}</div>
    <div class="lbl" style="margin-top:8px">Closers</div><div class="fr">${campo('c_pb', '% sobre o faturamento', c.closer_pct_base ?? 2)}${campo('c_pm', '% com a meta da equipe batida', c.closer_pct_meta_equipe ?? 3)}</div>
    <p class="sm mut" style="margin:-4px 0 6px">Valem para todos os closers, sobre o faturamento da equipe que atendem. Closer geral: meta somada das equipes. Para um closer com regra própria, abra a regra dele abaixo.</p>
    ${(cl.data || []).map((x) => { const resumo = [x.pct_base != null || x.pct_meta != null ? `${v(x.pct_base ?? c.closer_pct_base ?? 2)}% · ${v(x.pct_meta ?? c.closer_pct_meta_equipe ?? 3)}% com a meta` : 'percentuais padrão', x.meta_agentes?.length ? `meta: ${x.meta_por_agente || '?'} contas por agente (${x.meta_agentes.length})` : 'meta da equipe', x.fat_auxilios ? 'faturamento pelos auxílios' : 'faturamento da equipe'].join(' · ');
      return `<div class="fr">${campo('c_' + x.id, `Salário de ${esc(x.nome)} (R$)`, (rc.data || []).find((r) => r.closer_id === x.id)?.salario)}</div>
      <details class="clrg" style="margin:-2px 0 8px"><summary class="sm" style="cursor:pointer">Regra de ${esc(x.nome)} <span class="mut">· ${esc(resumo)}</span></summary>
        <div class="fr" style="margin-top:6px">${campo('cpb_' + x.id, '% sobre o faturamento', x.pct_base, 'padrão')}${campo('cpm_' + x.id, '% com a meta batida', x.pct_meta, 'padrão')}</div>
        <div class="sm mut" style="margin:6px 0 4px">Meta por agentes (opcional): marque os agentes e o número de contas que cada um precisa ter com ${esc(x.nome)} como auxílio. Sem ninguém marcado, vale a meta da equipe.</div>
        <div class="chips">${(ags.data || []).filter((a) => a.ativo || x.meta_agentes?.includes(a.id)).map((a) => `<label class="chip nb" style="cursor:pointer"><input type="checkbox" name="cma_${x.id}" value="${a.id}" ${x.meta_agentes?.includes(a.id) ? 'checked' : ''} style="margin:0 6px 0 0">${esc(a.nome)} <span class="mut">· ${esc((eqs.data || []).find((e) => e.id === a.equipe_id)?.nome || '')}</span></label>`).join('')}</div>
        <div class="fr" style="margin-top:6px"><label class="f">Contas por agente<input id="cmp_${x.id}" inputmode="numeric" value="${esc(v(x.meta_por_agente))}" placeholder="ex.: 4"></label><span></span></div>
        <label class="row" style="gap:8px;margin-top:4px"><input type="checkbox" id="cfa_${x.id}" ${x.fat_auxilios ? 'checked' : ''} style="width:auto"><span class="sm"><b>Faturamento pelos auxílios</b> · a comissão usa só as contas em que ${esc(x.nome)} entrou como auxílio, de qualquer agente</span></label></details>`; }).join('')}
    ${stos.length ? `<div class="lbl" style="margin-top:8px">STO</div>${stos.map(({ p, r }) => `<div class="fr">${campo('s_' + p.id, `Salário de ${esc(p.nome)} (R$)`, r?.salario)}${campo('sp_' + p.id, 'Comissão (% do líquido de todas as equipes)', r?.comissao_pct)}</div>`).join('')}` : ''}
    <p class="sm mut" style="margin:6px 0 0">Toda mudança fica no histórico, com data e quem alterou.</p>
    <div class="err" id="rerr2"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`, true);
  $('#freg2').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const err = $('#rerr2'); const g = (id) => numBR($('#' + id)?.value);
    const pctOk = (x) => x == null || (!isNaN(x) && x >= 0 && x <= 100), valOk = (x) => x == null || (!isNaN(x) && x >= 0);
    const cfgs = [['head_desconto_liquido_pct', g('g_des')], ['meta_individual', g('g_ref')], ['head_comissao_pct', g('h_com')], ['head_comissao_meta_pct', g('h_comm')], ['closer_pct_base', g('c_pb')], ['closer_pct_meta_equipe', g('c_pm')]];
    if (cfgs.some(([k, x]) => x == null || !pctOk(k === 'meta_individual' ? 0 : x) || isNaN(x))) return (err.textContent = 'Confira os percentuais e a referência: não podem ficar em branco.');
    const ops = [];
    const mud = (k, x) => String(c[k] ?? '') !== String(x);
    const cfgMud = cfgs.filter(([k, x]) => mud(k, x)).map(([chave, valor]) => ({ chave, valor }));
    if (cfgMud.length) ops.push(sb.from('configuracoes').upsert(cfgMud));
    const aS = g('a_sal'); if (!valOk(aS)) return (err.textContent = 'Confira o salário fixo dos agentes.');
    const pares = (a, b) => [...document.querySelectorAll(`#freg2 [${a}]`)].map((i, k) => [numBR(i.value), numBR(document.querySelectorAll(`#freg2 [${b}]`)[k].value)]).filter(([x, y]) => x != null || y != null);
    const fx = pares('data-fxmin', 'data-fxpct'), gl = pares('data-gc', 'data-gv');
    if (fx.some(([m, q]) => m == null || q == null || m < 0 || !pctOk(q) || m % 1)) return (err.textContent = 'Confira as faixas: contas (número inteiro) e percentual em cada linha.');
    if (fx.length && !fx.some(([m]) => m === 0)) return (err.textContent = 'A primeira faixa precisa começar em 0 contas.');
    if (new Set(fx.map(([m]) => m)).size !== fx.length) return (err.textContent = 'Há duas faixas começando no mesmo número de contas.');
    if (gl.some(([c2, x]) => c2 == null || x == null || c2 <= 0 || x <= 0 || c2 % 1)) return (err.textContent = 'Confira os GOALs: contas (número inteiro) e valor em cada linha.');
    const faixas = fx.sort((a, b) => a[0] - b[0]).map(([min, pc]) => ({ min, pct: pc })), goals = gl.sort((a, b) => a[0] - b[0]).map(([contas, valor]) => ({ contas, valor }));
    if (aS !== (rg.data?.salario != null ? +rg.data.salario : null) || JSON.stringify(faixas) !== JSON.stringify((rg.data?.faixas || []).map((f) => ({ min: +f.min, pct: +f.pct }))) || JSON.stringify(goals) !== JSON.stringify((rg.data?.goals || []).map((x) => ({ contas: +x.contas, valor: +x.valor }))))
      ops.push(sb.from('remuneracao_agente_regra').upsert({ id: 1, salario: aS, faixas: faixas.length ? faixas : null, goals: goals.length ? goals : null, comissao_pct: null, atualizado_em: new Date().toISOString() }));
    for (const l of ld.data || []) { const x = g('h_' + l.id), a = (rl.data || []).find((r) => r.lideranca_id === l.id)?.salario; if (!valOk(x)) return (err.textContent = `Confira o salário de ${l.nome}.`); if (x !== (a != null ? +a : null)) ops.push(sb.from('remuneracao_lideranca').upsert({ lideranca_id: l.id, salario: x, atualizado_em: new Date().toISOString() })); }
    for (const x of cl.data || []) {
      const s = g('c_' + x.id), a = (rc.data || []).find((r) => r.closer_id === x.id)?.salario; if (!valOk(s)) return (err.textContent = `Confira o salário de ${x.nome}.`);
      if (s !== (a != null ? +a : null)) ops.push(sb.from('remuneracao_closer').upsert({ closer_id: x.id, salario: s, atualizado_em: new Date().toISOString() }));
      const lista = [...document.querySelectorAll(`[name=cma_${x.id}]:checked`)].map((q) => q.value).sort(), fa = $('#cfa_' + x.id).checked;
      const pb = g('cpb_' + x.id), pm = g('cpm_' + x.id), mp = g('cmp_' + x.id);
      if (!pctOk(pb) || !pctOk(pm)) return (err.textContent = `Confira os percentuais de ${x.nome}.`);
      if (lista.length && !(mp >= 1)) return (err.textContent = `Informe quantas contas cada agente precisa ter com ${x.nome}.`);
      const nv = (q) => (q == null ? null : +q);
      if (JSON.stringify(lista) !== JSON.stringify([...(x.meta_agentes || [])].sort()) || fa !== !!x.fat_auxilios || nv(pb) !== nv(x.pct_base) || nv(pm) !== nv(x.pct_meta) || (lista.length ? Math.round(mp) : null) !== nv(x.meta_por_agente))
        ops.push(sb.rpc('definir_regra_closer', { p_closer: x.id, p_agentes: lista, p_fat_auxilios: fa, p_meta_por_agente: lista.length ? Math.round(mp) : null, p_pct_base: pb, p_pct_meta: pm }));
    }
    for (const { p, r } of stos) { const s = g('s_' + p.id), q = g('sp_' + p.id); if (!valOk(s) || !pctOk(q)) return (err.textContent = `Confira os valores de ${p.nome}.`); if (s !== (r?.salario != null ? +r.salario : null) || q !== (r?.comissao_pct != null ? +r.comissao_pct : null)) ops.push(sb.from('remuneracao_conta').upsert({ perfil_id: p.id, salario: s, comissao_pct: q, atualizado_em: new Date().toISOString() })); }
    if (!ops.length) { closeM(); return toast('Nada mudou.'); }
    const rs = await Promise.all(ops); const e2 = rs.find((r) => r.error); if (e2) return (err.textContent = e2.error.message);
    closeM(); toast('Regras salvas.'); render();
  });
}

async function verHistorico() {
  const { data } = await sb.from('log_remuneracao').select('*').order('em', { ascending: false }).limit(80);
  const nomes = {}; const ids = [...new Set((data || []).map((x) => x.por).filter(Boolean))];
  if (ids.length) { const { data: ps } = await sb.from('perfis').select('id, nome').in('id', ids); (ps || []).forEach((p) => (nomes[p.id] = p.nome)); }
  const T = { remuneracao_lideranca: 'Salário de head', remuneracao_closer: 'Salário de closer', remuneracao_agente_regra: 'Regra dos agentes', remuneracao_conta: 'Salário do STO', metas_closer: 'Metas de closer', configuracoes: 'Percentual' };
  const desc = (x) => { const a = x.antes || {}, d = x.depois || {}; const k = Object.keys(d).filter((c) => !['atualizado_em', 'criado_em'].includes(c) && JSON.stringify(a[c]) !== JSON.stringify(d[c]));
    return k.map((c) => `${c === 'valor' ? (d.chave || '') : c}: ${a[c] ?? '—'} → ${d[c] ?? '—'}`).join(' · ') || 'criado'; };
  modal(`<h2>Histórico de mudanças</h2>${(data || []).length ? `<div class="list">${data.map((x) => `<div class="li"><div class="tx"><b class="sm">${T[x.tabela] || x.tabela}</b> <span class="sm mut">· ${fdt(new Date(x.em).toLocaleString('sv').replace(' ', 'T'))} · ${esc(nomes[x.por] || 'sistema')}</span><div class="sm">${esc(desc(x))}</div></div></div>`).join('')}</div>` : '<div class="empty">Nenhuma mudança registrada ainda.</div>'}<div class="foot"><button class="btn" data-close>Fechar</button></div>`, true);
}

export function acoesFinanceiro(e, ctx, render) {
  if (ctx.rota !== 'financeiro') return;
  if (e.type === 'change' && e.target.id === 'fnmes') { UI.mes = e.target.value; return render(); }
  if (e.type !== 'click') return;
  const bn = e.target.closest('[data-cunat]'); if (bn) { if (bn.classList.contains('on')) return; return trocarNatureza(bn.dataset.cunat, bn.dataset.v).then((er) => { if (er) return toast(er.message); toast('Categoria atualizada.'); render(); }); }
  const ba = e.target.closest('[data-fnaba]'); if (ba) { UI.aba = ba.dataset.fnaba; return render(); }
  const bs = e.target.closest('[data-fnsal]'); if (bs && D?.edita) return formSalario(bs.dataset.fnsal, render);
  const bd = e.target.closest('[data-fndet]'); if (bd) return detalhePessoa(bd.dataset.fndet);
  const pl = e.target.closest('[data-fnp]'); if (pl) { pl.classList.toggle('on'); return; }
  const b = e.target.closest('[data-fneq]');
  if (b) { const id = b.dataset.fneq; UI.aberto[id] = UI.aberto[id] === false; return render(); }
  if (e.target.closest('#fnreg') && D?.edita) return formRegras(render);
  if (e.target.closest('#fnhist') && D?.edita) return verHistorico();
  if (e.target.closest('#fncom') && D?.edita) return verComissoes(render);
}

/* tudo o que levou a pessoa ao total do mês: fixo, comissão (base e %), GOALs e comissões extras, promoções do salário,
   ocorrências descontadas, ajustes da folha, e à parte as promoções da folha semanal e as contas do mês */
async function detalhePessoa(pessoa) {
  const x = D.C.pessoas.find((p) => p.pessoa === pessoa); if (!x) return;
  const tipo = pessoa.slice(0, pessoa.indexOf(':')), id = pessoa.slice(pessoa.indexOf(':') + 1), ini = `${UI.mes}-01`;
  const l = (a, b, cls = '') => `<div class="${cls}"><span>${a}</span><b>${b}</b></div>`;
  modal(`<h2>${esc(x.nome)}</h2><p class="sm mut" style="margin-top:0">${esc(x.papel)}${x.equipe ? ' · ' + esc(x.equipe) : ''} · ${nomeMes(UI.mes)}</p><div id="fndetc">Carregando…</div><div class="foot"><button class="btn" data-close>Fechar</button></div>`, true);
  const ags = tipo === 'ag' ? { col: 'agente_id', v: id } : tipo === 'clo' ? { col: 'auxiliar_id', v: id } : null;
  const [ct, fi, sem] = await Promise.all([
    ags ? sb.from('resultados_contas').select('data, marca, faturamento, potencial, agente_id').eq('mes', ini).eq(ags.col, ags.v).order('data') : Promise.resolve({ data: null }),
    sb.from('folha_itens').select('ajustes, total, status').eq('mes', ini).eq('pessoa', pessoa).maybeSingle(),
    ags ? sb.from('promo_registros').select('*, promocoes(nome, pagamento)').eq('mes_pagamento', ini).eq('agente_id', id) : Promise.resolve({ data: [] }),
  ]);
  const ext = (x.extras || []).reduce((s, e) => s + e.valor, 0), comBase = (x.comissao || 0) - ext;
  const aj = fi.data?.ajustes || [], ajT = aj.reduce((s, a) => s + (a.tipo === 'desconto' ? -a.valor : a.valor), 0);
  const semanais = (sem.data || []).filter((r) => r.promocoes?.pagamento === 'semanal' && !r.no_salario && !['recusada', 'cancelada'].includes(r.status));
  const calc = `<div class="hcal">
    ${l('Salário fixo', x.fixo != null ? brl(x.fixo) : 'a definir')}
    ${x.fat || comBase ? l(`Comissão <small class="mut">${esc(String(x.explica || '').replace(/^fixo [^+]*\+ ?/, '') || '')}</small>`, brl(comBase)) : ''}
    ${(x.extras || []).map((e) => l(`${esc(e.nome)} <small class="mut">${esc(e.como || '')}</small>`, brl(e.valor))).join('')}
    ${(x.promos || []).map((p) => l(`${esc(p.nome)} <small class="mut">${esc(p.detalhe || '')}${p.status === 'validada' ? '' : ' · ' + (STAT[p.status] || p.status) + ', fora do total'}</small>`, p.status === 'validada' ? brl(p.valor) : `<span class="mut">${brl(p.valor)}</span>`)).join('')}
    ${(x.descontos || []).map((d) => l(`Ocorrência · ${esc(d.nome || '')} <small class="mut">${fdy(d.data)}</small>`, '− ' + brl(d.valor), 'neg')).join('')}
    ${l('Total calculado', x.regraOk ? brl(x.total) : 'a definir', 'tot')}
    ${aj.map((a) => l(`${a.tipo === 'desconto' ? 'Desconto' : 'Acréscimo'} na folha · ${esc(a.motivo)} <small class="mut">${esc(a.descricao || '')}</small>`, (a.tipo === 'desconto' ? '− ' : '+ ') + brl(a.valor))).join('')}
    ${fi.data ? l('Total da folha', brl(fi.data.total), 'tot') : ''}</div>`;
  const semH = semanais.length ? `<div class="lbl" style="margin:14px 0 4px">Folha semanal (paga na semana, fora do salário)</div><div class="hcal">${semanais.map((r) => l(`${esc(tituloPromo(r.promocoes?.nome, r.agente_id))} <small class="mut">${esc(r.detalhe || '')}${r.pago_em ? ' · paga' : r.status === 'validada' ? ' · a pagar' : ' · ' + (STAT[r.status] || r.status)}</small>`, brl(r.valor))).join('')}${l('Total semanal no mês', brl(semanais.reduce((s, r) => s + +r.valor, 0)), 'tot')}</div>` : '';
  const C2 = ct.data;
  const contasH = C2 ? `<div class="lbl" style="margin:14px 0 4px">${tipo === 'clo' ? 'Contas em que entrou como auxílio' : 'Contas do mês'} · ${C2.length} · ${brl(C2.reduce((s, r) => s + (+r.faturamento || 0), 0))}</div>
    ${C2.length ? `<div class="scroll" style="max-height:260px"><table class="t"><thead><tr><th>Data</th><th>Marca</th><th>Potencial</th><th class="n">Faturamento</th></tr></thead><tbody>${C2.map((r) => `<tr><td>${r.data ? fdy(r.data) : '—'}</td><td>${esc(r.marca || '—')}</td><td>${esc(r.potencial || '—')}</td><td class="n">${brl(+r.faturamento || 0)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="sm mut">Nenhuma conta no mês.</p>'}` : '';
  const r = `${x.fat != null && tipo !== 'fun' ? `<p class="sm" style="margin-top:0">${x.contas ?? 0} conta${x.contas === 1 ? '' : 's'} · faturamento ${brl(x.fat || 0)}${tipo === 'ag' ? '' : ` · líquido ${brl((x.fat || 0) * (1 - D.C.desc / 100))}`}</p>` : ''}`;
  const el = $('#fndetc'); if (el) el.innerHTML = r + calc + semH + contasH;
}

/* salário fixo de uma pessoa, direto na linha dela: agente (salário próprio; vazio = padrão dos agentes),
   closer, head, STO ou equipe interna (salário da ficha) */
function formSalario(pessoa, render) {
  const x = D.C.pessoas.find((p) => p.pessoa === pessoa); if (!x) return;
  const [tipo, id] = [pessoa.slice(0, pessoa.indexOf(':')), pessoa.slice(pessoa.indexOf(':') + 1)];
  const dica = tipo === 'ag' ? 'Em branco: vale o salário padrão dos agentes (Regras de remuneração).' : tipo === 'fun' ? 'É o salário da ficha em Funcionários.' : '';
  modal(`<h2>Salário fixo · ${esc(x.nome)}</h2><p class="sm mut" style="margin-top:0">${esc(x.papel)}${x.equipe ? ' · ' + esc(x.equipe) : ''}</p>
    <form class="form" id="fsalp"><label class="f">Salário fixo (R$)<input id="fsalpv" inputmode="decimal" value="${x.fixo != null ? String(x.fixo).replace('.', ',') : ''}" placeholder="0,00"></label>
    ${dica ? `<p class="sm mut" style="margin:0">${dica}</p>` : ''}<div class="err" id="fsalperr"></div>
    <div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#fsalp').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const t = $('#fsalpv').value.trim(), v = t === '' ? null : +t.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
    if (v != null && (isNaN(v) || v < 0)) return ($('#fsalperr').textContent = 'Confira o valor.');
    const agora = new Date().toISOString();
    const r = tipo === 'ag' ? (v == null ? await sb.from('remuneracao_agente').delete().eq('agente_id', id) : await sb.from('remuneracao_agente').upsert({ agente_id: id, salario: v, atualizado_em: agora }))
      : tipo === 'clo' ? await sb.from('remuneracao_closer').upsert({ closer_id: id, salario: v, atualizado_em: agora })
      : tipo === 'lid' ? await sb.from('remuneracao_lideranca').upsert({ lideranca_id: id, salario: v, atualizado_em: agora })
      : tipo === 'sto' ? await sb.from('remuneracao_conta').upsert({ perfil_id: id, salario: v, atualizado_em: agora })
      : await sb.rpc('definir_salario', { p_id: id, p_valor: v });
    if (r.error) return ($('#fsalperr').textContent = r.error.message);
    closeM(); toast('Salário salvo.'); render();
  });
}

/* comissões adicionais fixas: valem todo mês (desde o mês de início) até serem encerradas */
const ALVO = { agentes: 'Agentes', heads: 'Heads (contas da equipe)', closers: 'Closers (contas das equipes que atendem)' };
async function verComissoes(render) {
  const [cr, eq] = await Promise.all([sb.from('comissoes_regras').select('*').order('criado_em'), sb.from('equipes').select('id, nome').eq('ativo', true).order('ordem')]);
  const L = cr.data || [], EQ = eq.data || [], mesAtual = new Date().toLocaleDateString('sv').slice(0, 7) + '-01';
  const desc = (r) => (r.tipo === 'percentual' ? `${String(r.parametros.pct).replace('.', ',')}% sobre o valor das contas do mês` : `${brl0(r.parametros.valor)} a cada ${r.parametros.a_cada} contas no mês`);
  const vig = (r) => !r.fim || r.fim >= mesAtual;
  modal(`<h2>Comissões</h2><p class="sm mut" style="margin-top:0">Comissões fixas que se somam à comissão de cada pessoa todo mês. Promoções com período (só do mês) ficam em Promoções.</p>
    <div id="crl">${L.map((r) => `<div class="prow"><div class="prt"><b>${esc(r.nome)}</b>${vig(r) ? '' : ' <span class="tag ln">encerrada</span>'}<span class="sm">${desc(r)}</span>
      <span class="sm mut">${ALVO[r.alvo]} · ${r.equipes ? r.equipes.map((x) => esc(EQ.find((e) => e.id === x)?.nome || x)).join(', ') : 'todas as equipes'} · desde ${nomeMes(String(r.inicio).slice(0, 7))}${r.fim ? ' até ' + nomeMes(String(r.fim).slice(0, 7)) : ''}</span></div>
      ${vig(r) ? `<div class="pra"><button class="btn s" data-cred="${r.id}">Editar</button><button class="btn s" data-crfim="${r.id}">Encerrar</button></div>` : ''}</div>`).join('') || '<div class="empty">Nenhuma comissão adicional ainda.</div>'}</div>
    <div class="foot"><button class="btn" data-close>Fechar</button><button class="btn p" id="crnova">Nova comissão</button></div>`, true);
  const form = (r) => {
    modal(`<h2>${r ? 'Editar comissão' : 'Nova comissão'}</h2><form class="form" id="fcr">
      <label class="f">Nome<input id="crn" maxlength="80" required value="${esc(r?.nome || '')}" placeholder="Ex.: Bônus por volume"></label>
      <label class="f">Tipo<select id="crt" ${r ? 'disabled' : ''}><option value="percentual" ${r?.tipo === 'percentual' ? 'selected' : ''}>Percentual sobre o valor das contas</option><option value="goal" ${r?.tipo === 'goal' ? 'selected' : ''}>Bônus a cada N contas</option></select></label>
      <div class="fr crk" data-k="percentual"><label class="f">Percentual (%)<input id="crp" inputmode="decimal" value="${r?.parametros?.pct != null ? String(r.parametros.pct).replace('.', ',') : ''}" placeholder="Ex.: 1"></label><span></span></div>
      <div class="fr crk" data-k="goal"><label class="f">A cada quantas contas<input id="cra" inputmode="numeric" value="${r?.parametros?.a_cada ?? ''}" placeholder="Ex.: 3"></label><label class="f">Bônus (R$)<input id="crv" inputmode="decimal" value="${r?.parametros?.valor ?? ''}" placeholder="Ex.: 100"></label></div>
      <div class="fr"><label class="f">Para<select id="cral">${Object.entries(ALVO).map(([k, n]) => `<option value="${k}" ${r?.alvo === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="f">Vale a partir de<input type="month" id="cri" value="${String(r?.inicio || mesAtual).slice(0, 7)}"></label></div>
      <div class="f"><span>Equipes</span><div class="chips" style="margin-top:6px">${EQ.map((e) => `<label class="chip nb" style="cursor:pointer"><input type="checkbox" name="cre" value="${e.id}" ${!r?.equipes || r.equipes.includes(e.id) ? 'checked' : ''} style="margin:0 6px 0 0">${esc(e.nome)}</label>`).join('')}</div></div>
      <div class="err" id="crerr"></div><div class="foot"><button type="button" class="btn" id="crvolta">Voltar</button><button class="btn p">Salvar</button></div></form>`);
    const mostra = () => document.querySelectorAll('.crk').forEach((d) => { d.style.display = d.dataset.k === $('#crt').value ? '' : 'none'; });
    mostra(); $('#crt').onchange = mostra; $('#crvolta').onclick = () => verComissoes(render);
    $('#fcr').addEventListener('submit', async (ev) => {
      ev.preventDefault(); const err = $('#crerr'), num = (x) => +String(x).trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
      const tp = $('#crt').value; let par;
      if (tp === 'percentual') { const v = num($('#crp').value); if (!(v > 0 && v <= 100)) return (err.textContent = 'Informe o percentual.'); par = { pct: v }; }
      else { const a2 = Math.round(num($('#cra').value)), v = num($('#crv').value); if (!(a2 >= 1) || !(v > 0)) return (err.textContent = 'Informe a quantidade de contas e o bônus.'); par = { a_cada: a2, valor: v }; }
      const eqs = [...document.querySelectorAll('[name=cre]:checked')].map((x) => x.value); if (!eqs.length) return (err.textContent = 'Escolha ao menos uma equipe.');
      const nome = $('#crn').value.trim(); if (!nome) return (err.textContent = 'Dê um nome.');
      const dados = { nome, alvo: $('#cral').value, equipes: eqs.length === EQ.length ? null : eqs, parametros: par, inicio: ($('#cri').value || mesAtual.slice(0, 7)) + '-01', ...(r ? {} : { tipo: tp }) };
      const q = r ? await sb.from('comissoes_regras').update(dados).eq('id', r.id) : await sb.from('comissoes_regras').insert(dados);
      if (q.error) return (err.textContent = q.error.message);
      toast('Comissão salva.'); render(); verComissoes(render);
    });
  };
  $('#crnova').onclick = () => form();
  $('#crl').onclick = async (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.cred) return form(L.find((x) => x.id === b.dataset.cred));
    if (b.dataset.crfim) {
      if (!confirm('Encerrar esta comissão? Ela vale até o fim deste mês e não entra mais a partir do próximo.')) return;
      const { error } = await sb.from('comissoes_regras').update({ fim: mesAtual }).eq('id', b.dataset.crfim); if (error) return toast(error.message);
      toast('Comissão encerrada.'); render(); verComissoes(render);
    }
  };
}
