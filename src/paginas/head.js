/* Meu perfil: para a administração, o perfil STO (salário + % sobre o líquido das equipes) e o perfil de cada head;
   para o líder, só o próprio perfil de head.
   Perfil do head (liderança): faturamento da equipe no mês, contas, ticket médio, salário, comissão e total,
   com calculadora de salário por faturamento. Comissão = % sobre o faturamento líquido (bruto menos o desconto).
   O líder vê só o próprio; a administração vê todos e define salário e percentuais. A diretoria não tem este módulo. */
import { sb } from '../sb.js';
import { $, esc, ini, MES, today, toast, modal, closeM } from '../ui.js';

const UI = { lid: null, mes: null, calc: '' };
const brl = (v) => (v == null ? '—' : 'R$ ' + (+v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const brl0 = (v) => (v == null ? '—' : 'R$ ' + Math.round(+v).toLocaleString('pt-BR'));
const pct = (v) => (+v).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';
let C = null;

function calcular(bruto, desc, com, sal) {
  const liq = bruto * (1 - desc / 100), comissao = liq * com / 100;
  return { liq, comissao, total: (sal || 0) + comissao };
}

export async function paginaHead(ctx) {
  const admin = ctx.perfil.perfil === 'admin';
  const hoje = today(); UI.mes ||= hoje.slice(0, 7);
  const meses = [...Array(6)].map((_, i) => { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const [ld, eq, rm, cf, st] = await Promise.all([
    sb.from('liderancas').select('*').eq('ativo', true).order('nome'),
    sb.from('equipes').select('id, nome'),
    sb.from('remuneracao_lideranca').select('*'),
    sb.from('configuracoes').select('*').in('chave', ['head_comissao_pct', 'head_desconto_liquido_pct']),
    admin ? sb.from('remuneracao_conta').select('*').eq('perfil_id', ctx.perfil.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const cfg = Object.fromEntries((cf.data || []).map((x) => [x.chave, +x.valor]));
  const desc = cfg.head_desconto_liquido_pct ?? 10;
  const heads = (admin ? (ld.data || []) : (ld.data || []).filter((x) => x.id === ctx.perfil.lideranca_id))
    .map((x) => ({ id: x.id, tipo: 'head', nome: x.nome, equipe_id: x.equipe_id, papel: 'Head', com: cfg.head_comissao_pct ?? 20, sal: (rm.data || []).find((r) => r.lideranca_id === x.id)?.salario ?? null }));
  const opcoes = admin ? [{ id: 'sto', tipo: 'sto', nome: ctx.perfil.nome, equipe_id: null, papel: 'STO', com: st.data?.comissao_pct != null ? +st.data.comissao_pct : 0, sal: st.data?.salario ?? null }, ...heads] : heads;
  if (!opcoes.length) return '<div class="card"><div class="empty">Sua conta não está vinculada a uma liderança.</div></div>';
  const l = opcoes.find((x) => x.id === UI.lid) || opcoes[0]; UI.lid = l.id;
  const com = l.com, sal = l.sal;
  const eqNome = l.tipo === 'sto' ? 'todas as equipes' : (eq.data || []).find((e) => e.id === l.equipe_id)?.nome || '';

  // faturamento da equipe nos últimos 6 meses
  const desde = `${meses[meses.length - 1]}-01`;
  let rc = []; for (let i = 0; ; i += 1000) { let q = sb.from('resultados_contas').select('mes, faturamento').gte('mes', desde); if (l.equipe_id) q = q.eq('equipe_id', l.equipe_id); const { data } = await q.order('id').range(i, i + 999); rc = rc.concat(data || []); if (!data || data.length < 1000) break; }
  const porMes = Object.fromEntries(meses.map((m) => [m, { fat: 0, n: 0 }]));
  for (const r of rc) { const m = String(r.mes).slice(0, 7); if (porMes[m]) { porMes[m].fat += +r.faturamento || 0; porMes[m].n++; } }
  const M = porMes[UI.mes] || { fat: 0, n: 0 };
  const R = calcular(M.fat, desc, com, sal);
  C = { desc, com, sal, tipo: l.tipo, nome: l.nome, perfil: ctx.perfil.id };
  if (UI.calc === '') UI.calc = M.fat ? String(Math.round(M.fat)) : '';

  const kpi = (l2, v, n, cls = '') => `<div class="kpi ${cls}"><div class="l">${l2}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  const nomeMes = (m) => `${MES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;
  const top = `<div class="top"><div><h1>${l.tipo === 'sto' ? 'Meu perfil' : admin ? 'Perfil do head' : 'Meu perfil'}</h1><div class="sub">Faturamento ${l.tipo === 'sto' ? 'de todas as equipes' : 'da equipe ' + esc(eqNome)}, comissão de ${pct(com)} sobre o líquido (bruto − ${pct(desc)}) e salário.</div></div>
    <div class="ctrls">${admin ? `<select id="hlid" aria-label="Perfil">${opcoes.map((x) => `<option value="${x.id}" ${x.id === l.id ? 'selected' : ''}>${x.tipo === 'sto' ? 'Meu perfil (STO)' : 'Head · ' + esc(x.nome)}</option>`).join('')}</select>` : ''}<select id="hmes" aria-label="Mês">${meses.map((m) => `<option value="${m}" ${m === UI.mes ? 'selected' : ''}>${nomeMes(m)}</option>`).join('')}</select></div></div>`;

  const cab = `<div class="card mb"><div class="row" style="gap:14px;flex-wrap:wrap"><span class="av" style="width:52px;height:52px;font-size:17px">${esc(ini(l.nome))}</span><div style="flex:1"><h2 style="margin:0">${esc(l.nome)}</h2><div class="sm mut">${l.papel} · ${esc(eqNome)}</div></div>
    ${admin ? `<button class="btn s" id="hedit">${l.tipo === 'sto' ? 'Salário e percentual' : 'Salário e percentuais'}</button>` : ''}</div></div>`;

  const blocos = `<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(11em,1fr))">
    ${kpi('Faturamento bruto', brl0(M.fat), nomeMes(UI.mes))}
    ${kpi('Faturamento líquido', brl0(R.liq), `bruto − ${pct(desc)}`)}
    ${kpi('Volume de contas', M.n)}
    ${kpi('Ticket médio', M.n ? brl0(M.fat / M.n) : '—')}</div>
    <div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(11em,1fr))">
    ${kpi('Salário fixo', sal == null ? '—' : brl(sal), sal == null ? 'ainda não definido' : '')}
    ${kpi('Comissão', brl(R.comissao), `${pct(com)} do líquido`)}
    ${kpi('Valor total', brl(R.total), sal == null ? 'só a comissão, sem o salário' : 'salário + comissão', 'hl')}</div>`;

  const v = +UI.calc.replace(/\D/g, '') || 0, X = calcular(v, desc, com, sal);
  const calc = `<div class="card"><h2>Calculadora de salário por faturamento</h2><p class="sm mut" style="margin-top:0">Digite um faturamento bruto ${l.tipo === 'sto' ? 'das equipes' : 'da equipe'} para ver quanto fica.</p>
    <div class="form" style="max-width:320px"><label class="f">Faturamento bruto (R$)<input id="hcalc" inputmode="numeric" value="${esc(v ? v.toLocaleString('pt-BR') : '')}" placeholder="Ex.: 150.000"></label></div>
    <div class="hcal" id="hres">${linhasCalc(v, X, sal)}</div></div>`;

  const hist = `<div class="card"><h2>Últimos 6 meses</h2><div class="scroll"><table class="t"><thead><tr><th>Mês</th><th class="r">Faturamento</th><th class="r">Contas</th><th class="r">Comissão</th><th class="r">Total</th></tr></thead><tbody>
    ${meses.map((m) => { const p = porMes[m], r = calcular(p.fat, desc, com, sal); return `<tr ${m === UI.mes ? 'class="sel"' : ''}><td>${MES[+m.slice(5) - 1].slice(0, 3)}/${m.slice(2, 4)}</td><td class="r">${brl0(p.fat)}</td><td class="r">${p.n}</td><td class="r">${p.n ? brl0(r.comissao) : '—'}</td><td class="r"><b>${p.n ? brl0(r.total) : '—'}</b></td></tr>`; }).join('')}
    </tbody></table></div></div>`;

  return `${top}${cab}${blocos}<div class="grid g2">${calc}${hist}</div>`;
}

function linhasCalc(v, X, sal) {
  const l = (a, b, f) => `<div class="${f ? 'tot' : ''}"><span>${a}</span><b>${b}</b></div>`;
  return l('Faturamento bruto', brl(v)) + l(`Desconto (${pct(C.desc)})`, '− ' + brl(v - X.liq)) + l('Faturamento líquido', brl(X.liq))
    + l(`Comissão (${pct(C.com)} do líquido)`, brl(X.comissao)) + l('Salário fixo', sal == null ? 'não definido' : brl(sal)) + l('Total', brl(X.total), true);
}

function formSto(render) {
  modal(`<h2>Salário e percentual</h2><form class="form" id="fsto">
  <div class="fr"><label class="f">Salário fixo (R$)<input id="ssal" inputmode="decimal" value="${C.sal != null ? String(C.sal).replace('.', ',') : ''}"></label><label class="f">Comissão (% do líquido)<input id="scom" inputmode="decimal" value="${String(C.com).replace('.', ',')}"></label></div>
  <p class="sm mut" style="margin:0">Só você vê estes valores.</p>
  <div class="err" id="serr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#fsto').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const num = (s) => (s.trim() === '' ? null : +s.trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
    const sal = num($('#ssal').value), com = num($('#scom').value);
    if ((sal != null && (isNaN(sal) || sal < 0)) || com == null || isNaN(com) || com < 0 || com > 100) return ($('#serr').textContent = 'Confira os valores: salário em reais e percentual entre 0 e 100.');
    const { error } = await sb.from('remuneracao_conta').upsert({ perfil_id: C.perfil, salario: sal, comissao_pct: com, atualizado_em: new Date().toISOString() });
    if (error) return ($('#serr').textContent = error.message);
    closeM(); toast('Salvo.'); render();
  });
}

function formEditar(render) {
  if (C.tipo === 'sto') return formSto(render);
  const l = UI.lid;
  Promise.all([sb.from('remuneracao_lideranca').select('*').eq('lideranca_id', l).maybeSingle(), sb.from('liderancas').select('nome').eq('id', l).single()]).then(([r, n]) => {
    modal(`<h2>Salário e percentuais</h2><form class="form" id="fhead">
    <label class="f">Salário fixo de ${esc(n.data?.nome || '')} (R$)<input id="hsal" inputmode="decimal" value="${r.data?.salario != null ? String(r.data.salario).replace('.', ',') : ''}" placeholder="Deixe em branco se ainda não definido"></label>
    <div class="fr"><label class="f">Comissão do head (% do líquido)<input id="hcom" inputmode="decimal" value="${String(C.com).replace('.', ',')}"></label><label class="f">Desconto do líquido (%)<input id="hdes" inputmode="decimal" value="${String(C.desc).replace('.', ',')}"></label></div>
    <p class="sm mut" style="margin:0">A comissão vale para todos os heads; o desconto vale para todos os perfis, inclusive o seu.</p>
    <div class="err" id="herr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
    $('#fhead').addEventListener('submit', async (ev) => {
      ev.preventDefault(); const num = (s) => (s.trim() === '' ? null : +s.trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
      const sal = num($('#hsal').value), comV = num($('#hcom').value), desV = num($('#hdes').value);
      if ((sal != null && (isNaN(sal) || sal < 0)) || comV == null || isNaN(comV) || desV == null || isNaN(desV) || comV < 0 || comV > 100 || desV < 0 || desV > 100) return ($('#herr').textContent = 'Confira os valores: salário em reais e percentuais entre 0 e 100.');
      const a = await sb.from('remuneracao_lideranca').upsert({ lideranca_id: l, salario: sal, atualizado_em: new Date().toISOString() });
      const b = await sb.from('configuracoes').upsert([{ chave: 'head_comissao_pct', valor: comV }, { chave: 'head_desconto_liquido_pct', valor: desV }]);
      if (a.error || b.error) return ($('#herr').textContent = (a.error || b.error).message);
      closeM(); toast('Salvo.'); render();
    });
  });
}

export function acoesHead(e, ctx, render) {
  if (ctx.rota !== 'head') return;
  const t = e.target;
  if (e.type === 'input' && t.id === 'hcalc') {
    const v = +t.value.replace(/\D/g, '') || 0; UI.calc = String(v);
    const pos = t.value.length - t.selectionStart; t.value = v ? v.toLocaleString('pt-BR') : ''; const p = Math.max(0, t.value.length - pos); t.setSelectionRange(p, p);
    $('#hres').innerHTML = linhasCalc(v, calcular(v, C.desc, C.com, C.sal), C.sal); return;
  }
  if (e.type === 'change') { if (t.id === 'hlid') { UI.lid = t.value; UI.calc = ''; render(); } if (t.id === 'hmes') { UI.mes = t.value; UI.calc = ''; render(); } return; }
  if (e.type === 'click' && t.closest('#hedit')) formEditar(render);
}
