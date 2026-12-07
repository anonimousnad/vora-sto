/* Financeiro: salário final de cada pessoa no mês, por equipe, com o resumo do cálculo e as promoções.
   - Diretoria: heads e agentes.  - Administração e setor financeiro: também closers e STO.
   - O setor financeiro (e a administração) mudam as regras: salários, percentuais e metas; tudo fica no histórico.
   Promoções em validação aparecem como parcial, fora do total. */
import { sb } from '../sb.js';
import { $, esc, ini, MES, today, toast, modal, closeM, fdt } from '../ui.js';
import { calcularMes } from '../calculo.js';

const UI = { mes: null, aberto: {} };
const brl = (v) => (v == null ? '—' : 'R$ ' + (+v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const brl0 = (v) => (v == null ? '—' : 'R$ ' + Math.round(+v).toLocaleString('pt-BR'));
const pct = (v) => (+v).toLocaleString('pt-BR', { maximumFractionDigits: 3 }) + '%';
const nomeMes = (m) => `${MES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;
const numBR = (s) => (String(s ?? '').trim() === '' ? null : +String(s).trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
const STAT = { andamento: 'em andamento', carencia: 'em carência', validacao: 'a validar', revisao: 'em revisão', validada: 'validada' };
let D = null;

export async function paginaFinanceiro(ctx) {
  const pf = ctx.perfil.perfil, edita = pf === 'financeiro' || pf === 'admin', tudo = pf !== 'diretoria';
  const hoje = today(); UI.mes ||= hoje.slice(0, 7);
  const meses = [...Array(6)].map((_, i) => { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  sb.rpc('gerar_promocoes', { p_mes: `${UI.mes}-01` }).then(() => {});
  let C;
  try { C = await calcularMes(UI.mes, { sto: tudo, closers: tudo, contas: tudo }); } catch (e) { return `<div class="card">Não foi possível calcular: ${esc(e.message)}</div>`; }
  D = { C, edita };
  const P = C.pessoas;
  const soma = (f, k) => P.filter(f).reduce((s, x) => s + (x[k] || 0), 0);
  const linha = (x, destaque) => {
    const promos = x.promos.length ? `<div class="fnp">${x.promos.map((p) => `<span class="tag ${p.status === 'validada' ? 'ok' : 'yl'}" title="${esc(p.detalhe || '')}">${esc(p.nome)} ${brl0(p.valor)}${p.status === 'validada' ? '' : ' · ' + STAT[p.status]}</span>`).join('')}</div>` : '';
    const extra = (x.desconto ? `<small class="neg">− ${brl0(x.desconto)} em ocorrências</small>` : '') + (x.promoParcial ? `<small>+ ${brl0(x.promoParcial)} em validação</small>` : '');
    return `<div class="fnl ${destaque ? 'fnh' : ''}" data-fnp>${destaque ? `<span class="av">${esc(ini(x.nome))}</span>` : ''}<div class="fnt"><b>${esc(x.nome)}</b>${x.desligado ? ' <span class="tag ln">desligado</span>' : ''}${destaque ? ` <span class="sm mut">${x.papel}</span>` : ''}
      <div class="fdet"><span class="sm mut">${destaque ? '' : `${x.contas} conta${x.contas !== 1 ? 's' : ''} · ${brl0(x.fat)} · `}${esc(x.explica)}${x.comissao ? ` = ${brl0(x.comissao)} de comissão` : ''}</span>${promos}${extra ? `<div class="fnv2">${extra}</div>` : ''}</div></div>
      <div class="fnv">${x.regraOk ? brl(x.total) : '<span class="mut">a definir</span>'}</div></div>`;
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
  const closers = P.filter((x) => x.papel === 'Closer'), sto = P.filter((x) => x.papel === 'STO');
  const totFolha = P.reduce((s, x) => s + (x.regraOk ? x.total : 0), 0);
  const kpi = (l, v, n, cls = '') => `<div class="kpi ${cls}"><div class="l">${l}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  return `<div class="top"><div><h1>Financeiro</h1><div class="sub">Salário final por pessoa${tudo ? '' : ' (heads e agentes)'}. Líquido = faturamento − ${pct(C.desc)}. Promoções em validação ficam à parte, fora do total.</div></div>
    <div class="ctrls"><select id="fnmes" aria-label="Mês">${meses.map((m) => `<option value="${m}" ${m === UI.mes ? 'selected' : ''}>${nomeMes(m)}</option>`).join('')}</select>${edita ? '<button class="btn s" id="fnhist">Histórico</button><button class="btn p" id="fnreg">Regras de remuneração</button>' : ''}</div></div>
    <div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">${kpi('Faturamento', brl0(C.fatTotal), nomeMes(UI.mes))}${kpi('Promoções validadas', brl0(soma(() => true, 'promoValidada')))}${kpi('Em validação', brl0(soma(() => true, 'promoParcial')), 'parcial, fora do total')}${kpi('Folha total', brl0(totFolha), C.fatTotal ? `${pct(Math.round(totFolha / C.fatTotal * 1000) / 10)} do faturamento` : '', 'hl')}</div>
    ${C.regraOk ? '' : '<div class="note mb">A regra salarial dos agentes ainda não foi cadastrada: os agentes aparecem como "a definir" e ficam fora da folha.</div>'}
    ${blocos}${closers.length ? card('closers', 'Closers', null, closers) : ''}${sto.length ? card('sto', 'STO', null, sto) : ''}`;
}

/* ---------- regras de remuneração ---------- */
async function formRegras(render) {
  const [cf, rl, rc, rg, st, ld, cl, mc, pf] = await Promise.all([
    sb.from('configuracoes').select('*').in('chave', ['head_comissao_pct', 'head_desconto_liquido_pct', 'closer_pct_meta1', 'closer_pct_meta2', 'meta_individual']),
    sb.from('remuneracao_lideranca').select('*'), sb.from('remuneracao_closer').select('*'), sb.from('remuneracao_agente_regra').select('*').maybeSingle(),
    sb.from('remuneracao_conta').select('*'), sb.from('liderancas').select('id, nome').eq('ativo', true).order('nome'),
    sb.from('agentes').select('id, nome').eq('papel', 'closer').eq('ativo', true).order('nome'), sb.from('metas_closer').select('*').eq('mes', `${UI.mes}-01`),
    sb.from('perfis').select('id, nome, perfil').eq('perfil', 'admin').eq('ativo', true),
  ]);
  const c = Object.fromEntries((cf.data || []).map((x) => [x.chave, x.valor]));
  const v = (x) => (x == null ? '' : String(x).replace('.', ','));
  const campo = (id, rot, val, ph = '') => `<label class="f">${rot}<input id="${id}" inputmode="decimal" value="${esc(v(val))}" placeholder="${ph}"></label>`;
  const stos = (pf.data || []).map((p) => ({ p, r: (st.data || []).find((x) => x.perfil_id === p.id) }));
  modal(`<h2>Regras de remuneração</h2><form class="form" id="freg2">
    <div class="lbl">Geral</div><div class="fr">${campo('g_des', 'Desconto do líquido (%)', c.head_desconto_liquido_pct)}${campo('g_ref', 'Referência de contas do agente', c.meta_individual)}</div>
    <div class="lbl" style="margin-top:8px">Agentes</div><div class="fr">${campo('a_sal', 'Salário fixo (R$)', rg.data?.salario, 'a definir')}${campo('a_com', 'Comissão (% do líquido das próprias contas)', rg.data?.comissao_pct, 'sem comissão')}</div>
    <div class="lbl" style="margin-top:8px">Heads</div><div class="fr">${campo('h_com', 'Comissão (% do líquido da equipe)', c.head_comissao_pct)}<span></span></div>
    <div class="fr" style="flex-wrap:wrap">${(ld.data || []).map((l) => campo('h_' + l.id, `Salário de ${esc(l.nome)} (R$)`, (rl.data || []).find((r) => r.lideranca_id === l.id)?.salario)).join('')}</div>
    <div class="lbl" style="margin-top:8px">Closers</div><div class="fr">${campo('c_p1', '% ao bater a meta 1', c.closer_pct_meta1)}${campo('c_p2', '% a mais na meta 2', c.closer_pct_meta2)}</div>
    ${(cl.data || []).map((x) => { const m = (mc.data || []).find((y) => y.closer_id === x.id); return `<div class="fr">${campo('c_' + x.id, `Salário de ${esc(x.nome)} (R$)`, (rc.data || []).find((r) => r.closer_id === x.id)?.salario)}
      <label class="f">Metas de ${nomeMes(UI.mes)}<span class="row" style="gap:6px"><select id="cu_${x.id}" style="width:auto"><option value="contas" ${m?.unidade !== 'faturamento' ? 'selected' : ''}>contas</option><option value="faturamento" ${m?.unidade === 'faturamento' ? 'selected' : ''}>R$</option></select><input id="cm1_${x.id}" inputmode="decimal" placeholder="meta 1" value="${esc(v(m?.meta1))}"><input id="cm2_${x.id}" inputmode="decimal" placeholder="meta 2" value="${esc(v(m?.meta2))}"></span></label></div>`; }).join('')}
    ${stos.length ? `<div class="lbl" style="margin-top:8px">STO</div>${stos.map(({ p, r }) => `<div class="fr">${campo('s_' + p.id, `Salário de ${esc(p.nome)} (R$)`, r?.salario)}${campo('sp_' + p.id, 'Comissão (% do líquido de todas as equipes)', r?.comissao_pct)}</div>`).join('')}` : ''}
    <p class="sm mut" style="margin:6px 0 0">Toda mudança fica no histórico, com data e quem alterou.</p>
    <div class="err" id="rerr2"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`, true);
  $('#freg2').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const err = $('#rerr2'); const g = (id) => numBR($('#' + id)?.value);
    const pctOk = (x) => x == null || (!isNaN(x) && x >= 0 && x <= 100), valOk = (x) => x == null || (!isNaN(x) && x >= 0);
    const cfgs = [['head_desconto_liquido_pct', g('g_des')], ['meta_individual', g('g_ref')], ['head_comissao_pct', g('h_com')], ['closer_pct_meta1', g('c_p1')], ['closer_pct_meta2', g('c_p2')]];
    if (cfgs.some(([k, x]) => x == null || !pctOk(k === 'meta_individual' ? 0 : x) || isNaN(x))) return (err.textContent = 'Confira os percentuais e a referência: não podem ficar em branco.');
    const ops = [];
    const mud = (k, x) => String(c[k] ?? '') !== String(x);
    const cfgMud = cfgs.filter(([k, x]) => mud(k, x)).map(([chave, valor]) => ({ chave, valor }));
    if (cfgMud.length) ops.push(sb.from('configuracoes').upsert(cfgMud));
    const aS = g('a_sal'), aC = g('a_com'); if (!valOk(aS) || !pctOk(aC)) return (err.textContent = 'Confira a regra dos agentes.');
    if (aS !== (rg.data?.salario != null ? +rg.data.salario : null) || aC !== (rg.data?.comissao_pct != null ? +rg.data.comissao_pct : null)) ops.push(sb.from('remuneracao_agente_regra').upsert({ id: 1, salario: aS, comissao_pct: aC, atualizado_em: new Date().toISOString() }));
    for (const l of ld.data || []) { const x = g('h_' + l.id), a = (rl.data || []).find((r) => r.lideranca_id === l.id)?.salario; if (!valOk(x)) return (err.textContent = `Confira o salário de ${l.nome}.`); if (x !== (a != null ? +a : null)) ops.push(sb.from('remuneracao_lideranca').upsert({ lideranca_id: l.id, salario: x, atualizado_em: new Date().toISOString() })); }
    for (const x of cl.data || []) {
      const s = g('c_' + x.id), a = (rc.data || []).find((r) => r.closer_id === x.id)?.salario; if (!valOk(s)) return (err.textContent = `Confira o salário de ${x.nome}.`);
      if (s !== (a != null ? +a : null)) ops.push(sb.from('remuneracao_closer').upsert({ closer_id: x.id, salario: s, atualizado_em: new Date().toISOString() }));
      const m1 = g('cm1_' + x.id), m2 = g('cm2_' + x.id), un = $('#cu_' + x.id).value, m = (mc.data || []).find((y) => y.closer_id === x.id);
      if (m1 != null && m2 != null && m2 <= m1) return (err.textContent = `A meta 2 de ${x.nome} precisa ser maior que a meta 1.`);
      if (m1 != null && (+m1 !== +m?.meta1 || (m2 ?? null) !== (m?.meta2 != null ? +m.meta2 : null) || un !== m?.unidade)) ops.push(sb.from('metas_closer').upsert({ closer_id: x.id, mes: `${UI.mes}-01`, unidade: un, meta1: m1, meta2: m2, atualizado_em: new Date().toISOString() }));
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
  const pl = e.target.closest('[data-fnp]'); if (pl) { pl.classList.toggle('on'); return; }
  const b = e.target.closest('[data-fneq]');
  if (b) { const id = b.dataset.fneq; UI.aberto[id] = UI.aberto[id] === false; return render(); }
  if (e.target.closest('#fnreg') && D?.edita) return formRegras(render);
  if (e.target.closest('#fnhist') && D?.edita) return verHistorico();
}
