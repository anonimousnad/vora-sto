/* Caixa da empresa (Financeiro e Diretoria): entradas e saídas pela data do pagamento.
   Abas: Lançamentos · A pagar (vencimentos) · Solicitações (financeiro pede caixa à diretoria) · Gastos fixos · Categorias.
   Salários e promoções semanais pagos entram sozinhos; faturamento do mês entra sozinho (bruto da planilha).
   Mês fechado: nada muda (o banco bloqueia); dá para reabrir. Exporta a planilha (CSV) para o contador. */
import { sb } from '../sb.js';
import { $, esc, MES, today, toast, modal, closeM, fdy, lembrar } from '../ui.js';
import { calcularMes } from '../calculo.js';

const UI = lembrar('caixa', { mes: null, aba: 'lanc', filtro: '' }, ['mes', 'aba']);
const brl = (v) => 'R$ ' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nomeMes = (m) => `${MES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;
const fimMes = (m) => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).toLocaleDateString('sv');
const somaMes = (m, k) => { const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const num = (s) => { const t = String(s ?? '').trim(); if (t === '') return null; return +t.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'); };
const dias = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
const ORIGEM = { manual: 'lançado', fixo: 'gasto fixo', salario: 'salário', semanal: 'folha semanal', faturamento: 'planilha', aporte: 'solicitação' };
const SOL = { pendente: ['aguardando a diretoria', 'yl'], aprovada: ['aprovada · aguardando recebimento', 'ok'], recusada: ['recusada', 'co'], recebida: ['recebida', 'ok'], cancelada: ['cancelada', 'ln'] };
const DS = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
let D = null;
// fixo ou variável: marcação da categoria; categorias antigas sem marcação seguem esta sugestão
const FIXAS = new Set(['Salários', 'Aluguel', 'Energia', 'Água', 'Internet e telefonia', 'Impostos e taxas']);
const natureza = (c) => c?.natureza || (FIXAS.has(c?.nome) ? 'fixo' : 'variavel');

async function carregar(mes) {
  await sb.rpc('fin_gerar_mes', { p_mes: `${mes}-01` }).then(() => {}, () => {});
  const ini = `${mes}-01`, fim = fimMes(mes);
  const [cat, fx, pg, pv, fm, fi, so] = await Promise.all([
    sb.from('fin_categorias').select('*').order('ordem').order('nome'),
    sb.from('fin_fixos').select('*').order('nome'),
    sb.from('fin_lancamentos').select('*').eq('status', 'pago').gte('data_pagamento', ini).lte('data_pagamento', fim).order('data_pagamento', { ascending: false }),
    sb.from('fin_lancamentos').select('*').eq('status', 'previsto').order('vencimento'),
    sb.from('fin_meses').select('*').eq('mes', ini).maybeSingle(),
    // salários a pagar: folha do mês anterior (paga no mês) ainda sem pagamento
    sb.from('folha_itens').select('id, nome, total, pago_em, mes').eq('mes', `${somaMes(mes, -1)}-01`).is('pago_em', null),
    sb.from('fin_solicitacoes').select('*').order('solicitado_em', { ascending: false }).limit(200),
  ]);
  const er = [cat, fx, pg, pv].find((r) => r.error)?.error; if (er) throw er;
  // promoções semanais validadas ainda não pagas
  const { data: ps } = await sb.from('promo_registros').select('valor, promocoes(pagamento)').eq('status', 'validada').is('pago_em', null);
  return { sol: so.data || [], cat: cat.data || [], fx: fx.data || [], pago: pg.data || [], prev: pv.data || [], fechado: fm.data || null,
    salAberto: (fi.data || []).reduce((s, i) => s + +i.total, 0), semAberto: (ps || []).filter((r) => r.promocoes?.pagamento === 'semanal').reduce((s, r) => s + +r.valor, 0) };
}

export async function paginaCaixa(ctx) {
  const hoje = today(); UI.mes ||= hoje.slice(0, 7);
  const meses = [...Array(12)].map((_, i) => somaMes(hoje.slice(0, 7), -i));
  try { D = await carregar(UI.mes); } catch (e) { return `<div class="card">Não foi possível carregar o caixa: ${esc(e.message)}</div>`; }
  D.ctx = ctx;
  const C = (id) => D.cat.find((c) => c.id === id) || { nome: '—' };
  const ent = D.pago.filter((l) => l.tipo === 'entrada').reduce((s, l) => s + +l.valor, 0), sai = D.pago.filter((l) => l.tipo === 'saida').reduce((s, l) => s + +l.valor, 0);
  const fim = fimMes(UI.mes), noMes = (l) => l.vencimento >= `${UI.mes}-01` && l.vencimento <= fim;
  const prevMes = D.prev.filter(noMes), prevSai = prevMes.filter((l) => l.tipo === 'saida').reduce((s, l) => s + +l.valor, 0), prevEnt = prevMes.filter((l) => l.tipo === 'entrada').reduce((s, l) => s + +l.valor, 0);
  const vigente = UI.mes === hoje.slice(0, 7), extra = vigente ? D.salAberto + D.semAberto : 0;
  const previsto = ent - sai + prevEnt - prevSai - extra;
  const kpi = (l, v, n, cls = '') => `<div class="kpi ${cls}"><div class="l">${l}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  const top = `<div class="top"><div><h1>Caixa</h1><div class="sub">Entradas e saídas pela data do pagamento${D.fechado ? ' · <span class="tag ok">mês fechado</span>' : ''}</div></div>
    <div class="ctrls"><select id="cxmes" aria-label="Mês">${meses.map((m) => `<option value="${m}" ${m === UI.mes ? 'selected' : ''}>${nomeMes(m)}</option>`).join('')}</select>
    ${ctx.perfil.perfil === 'financeiro' ? '<button class="btn s" id="cxsol">Solicitar caixa</button>' : ''}<button class="btn s" id="cxcsv">Exportar planilha</button>${D.fechado ? '<button class="btn s" id="cxreabrir">Reabrir mês</button>' : '<button class="btn s" id="cxfechar">Fechar mês</button>'}
    ${D.fechado ? '' : '<button class="btn s" id="cxent">Nova entrada</button><button class="btn p s" id="cxsai">Nova saída</button>'}</div></div>`;
  const kpis = `<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">
    ${kpi('Entradas', brl(ent), 'recebidas no mês', 'hl')}${kpi('Saídas', brl(sai), 'pagas no mês')}${kpi('Saldo do mês', brl(ent - sai), ent - sai < 0 ? '<span class="neg">negativo</span>' : '')}
    ${kpi('Saldo previsto', brl(previsto), `até o fim do mês · faltam sair ${brl(prevSai + extra)}${extra ? ` (inclui ${brl(D.salAberto)} de salários e ${brl(D.semAberto)} da folha semanal a pagar)` : ''}`)}</div>`;
  const abas = [['lanc', 'Lançamentos'], ['custos', 'Custos'], ['pagar', `A pagar${D.prev.filter((l) => l.vencimento <= hoje).length ? ` · ${D.prev.filter((l) => l.vencimento <= hoje).length}` : ''}`], ['sol', `Solicitações${D.sol.filter((x) => x.status === (ctx.perfil.perfil === 'diretoria' ? 'pendente' : 'aprovada')).length ? ` · ${D.sol.filter((x) => x.status === (ctx.perfil.perfil === 'diretoria' ? 'pendente' : 'aprovada')).length}` : ''}`], ['fixos', 'Gastos fixos'], ['cat', 'Categorias']];
  const tabs = `<div class="seg mb">${abas.map(([k, n]) => `<button class="${UI.aba === k ? 'on' : ''}" data-cxaba="${k}">${n}</button>`).join('')}</div>`;
  let corpo = '';
  if (UI.aba === 'lanc') {
    const q = UI.filtro.toLowerCase(), L = D.pago.filter((l) => !q || (l.descricao + ' ' + C(l.categoria_id).nome).toLowerCase().includes(q));
    corpo = `<div class="card"><div class="row mb" style="gap:8px"><input id="cxbusca" placeholder="Buscar descrição ou categoria" value="${esc(UI.filtro)}" style="max-width:320px"><span class="sp"></span><span class="sm mut">${L.length} lançamento${L.length === 1 ? '' : 's'}</span></div>
      <div class="scroll"><table class="t"><thead><tr><th>Data</th><th>Categoria</th><th>Descrição</th><th>Origem</th><th class="n">Valor</th><th></th></tr></thead><tbody>
      ${L.map((l) => `<tr><td>${fdy(l.data_pagamento)}</td><td>${esc(C(l.categoria_id).nome)}</td><td>${esc(l.descricao || '—')}</td><td class="sm mut">${ORIGEM[l.origem]}</td>
        <td class="n ${l.tipo === 'saida' ? 'neg' : 'pos'}">${l.tipo === 'saida' ? '− ' : '+ '}${brl(l.valor)}</td>
        <td style="white-space:nowrap">${l.comprovante ? `<button class="lgh" data-cxcomp="${l.id}">comprovante</button> ` : ''}${D.fechado ? '' : `<button class="lgh" data-cxed="${l.id}">${l.origem === 'manual' ? 'editar' : 'anexar'}</button>`}</td></tr>`).join('') || '<tr><td colspan="6" class="mut">Nenhum lançamento pago neste mês.</td></tr>'}
      </tbody></table></div></div>`;
  } else if (UI.aba === 'custos') {
    corpo = await abaCustos(C);
  } else if (UI.aba === 'pagar') {
    const prox = D.prev.filter((l) => l.vencimento <= fim);
    corpo = `<div class="card"><h2>Contas a pagar</h2><p class="sm mut" style="margin-top:0">Gastos fixos previstos e lançamentos com vencimento. Vencidos em vermelho.</p>
      ${prox.length ? `<div class="list">${prox.map((l) => { const dd = dias(hoje, l.vencimento), venc = dd < 0;
        return `<div class="li ${venc ? 'lvenc' : ''}" ${venc ? 'style="border-radius:10px;padding-left:8px"' : ''}><span class="dot ${venc ? '' : 'g'}"></span><div class="tx"><b class="sm">${esc(l.descricao || C(l.categoria_id).nome)}</b>
          <div class="sm ${venc ? 'neg' : 'mut'}">${esc(C(l.categoria_id).nome)} · vence ${fdy(l.vencimento)} · ${venc ? `vencido há ${-dd} dia${dd === -1 ? '' : 's'}` : dd === 0 ? 'vence hoje' : `vence em ${dd} dia${dd === 1 ? '' : 's'}`}</div></div>
          <b>${brl(l.valor)}</b>${D.fechado ? '' : `<button class="btn s p" data-cxpagar="${l.id}">Pagar</button><button class="lgh" data-cxed="${l.id}">editar</button>`}</div>`; }).join('')}</div>` : '<div class="empty">Nada a pagar até o fim do mês.</div>'}
      ${vigente && extra ? `<p class="sm" style="margin:12px 0 0">Também a pagar: <b>${brl(D.salAberto)}</b> de salários (Folha → Salários) e <b>${brl(D.semAberto)}</b> da folha semanal (Folha → Semanal).</p>` : ''}</div>`;
  } else if (UI.aba === 'sol') {
    const fin = ctx.perfil.perfil === 'financeiro', dir = ctx.perfil.perfil === 'diretoria';
    corpo = `<div class="card"><div class="row mb"><h2 style="margin:0">Solicitações de caixa</h2><span class="sp"></span>${fin ? '<button class="btn p s" id="cxsol2">Solicitar caixa</button>' : ''}</div>
      <p class="sm mut" style="margin-top:0">O financeiro pede, a diretoria aprova (pode ajustar o valor) ou recusa, e o financeiro confirma quando o dinheiro entrar: aí vira entrada no caixa.</p>
      ${D.sol.length ? `<div class="list">${D.sol.map((x) => { const [st, cor] = SOL[x.status]; const atras = x.status === 'pendente' && x.precisa_em < hoje;
        return `<div class="li"><span class="dot ${x.status === 'pendente' ? '' : 'g'}"></span><div class="tx"><b class="sm">${esc(x.motivo)}</b>
          <div class="sm mut">Pedido em ${fdy(x.solicitado_em.slice(0, 10))} · precisa até <span class="${atras ? 'neg' : ''}">${fdy(x.precisa_em)}</span>${x.valor_aprovado && +x.valor_aprovado !== +x.valor ? ` · aprovado ${brl(x.valor_aprovado)} de ${brl(x.valor)}` : ''}${x.recebido_em ? ` · recebido em ${fdy(x.recebido_em)}` : ''}</div>
          ${x.resposta ? `<div class="sm">Diretoria: ${esc(x.resposta)}</div>` : ''}</div>
          <b>${brl(x.valor_aprovado || x.valor)}</b><span class="tag ${cor}">${st}</span>
          ${dir && x.status === 'pendente' ? `<button class="btn s p" data-cxsolr="${x.id}">Responder</button>` : ''}
          ${fin && x.status === 'aprovada' ? `<button class="btn s p" data-cxsolok="${x.id}">Confirmar recebimento</button>` : ''}
          ${fin && x.status === 'pendente' ? `<button class="lgh" data-cxsolx="${x.id}">cancelar</button>` : ''}</div>`; }).join('')}</div>` : '<div class="empty">Nenhuma solicitação.</div>'}</div>`;
  } else if (UI.aba === 'fixos') {
    corpo = `<div class="card"><div class="row mb"><h2 style="margin:0">Gastos fixos</h2><span class="sp"></span><button class="btn p s" id="cxnfx">Novo gasto fixo</button></div>
      <p class="sm mut" style="margin-top:0">A cada mês (ou semana) cada gasto aparece em "A pagar" com o vencimento. Ao pagar, informe a data e anexe o comprovante.</p>
      <div class="scroll"><table class="t"><thead><tr><th>Gasto</th><th>Categoria</th><th>Frequência</th><th class="n">Valor</th><th></th></tr></thead><tbody>
      ${D.fx.map((f) => `<tr class="${f.ativo ? '' : 'mut'}"><td><b>${esc(f.nome)}</b>${f.ativo ? '' : ' <span class="tag ln">pausado</span>'}</td><td>${esc(C(f.categoria_id).nome)}</td>
        <td>${f.frequencia === 'mensal' ? `mensal · vence dia ${f.dia}` : `semanal · toda ${DS[f.dia]}`}</td><td class="n">${f.valor != null ? brl(f.valor) : `${String(f.pct_faturamento).replace('.', ',')}% do faturamento`}</td>
        <td><button class="lgh" data-cxfx="${f.id}">editar</button></td></tr>`).join('') || '<tr><td colspan="5" class="mut">Nenhum gasto fixo.</td></tr>'}</tbody></table></div></div>`;
  } else {
    corpo = `<div class="card"><div class="row mb"><h2 style="margin:0">Categorias</h2><span class="sp"></span><button class="btn p s" id="cxncat">Nova categoria</button></div>
      <div class="grid g2" style="gap:14px">${['saida', 'entrada'].map((t) => `<div><div class="lbl">${t === 'saida' ? 'Saídas' : 'Entradas'}</div><div class="list">${D.cat.filter((c) => c.tipo === t).map((c) => `<div class="li"><div class="tx"><b class="sm">${esc(c.nome)}</b>${t === 'saida' ? ` <span class="tag ${natureza(c) === 'fixo' ? 'ln' : 'yl'}">${natureza(c) === 'fixo' ? 'fixo' : 'variável'}</span>` : ''}${c.sistema ? ' <span class="sm mut">· automática</span>' : ''}${c.ativo ? '' : ' <span class="tag ln">desativada</span>'}</div>${c.sistema && t === 'entrada' ? '' : `<button class="lgh" data-cxcat="${c.id}">editar</button>`}</div>`).join('')}</div></div>`).join('')}</div></div>`;
  }
  return `${top}${kpis}${tabs}${corpo}`;
}

/* ---------- solicitações de caixa ---------- */
function formSolicitar(render) {
  modal(`<h2>Solicitar caixa à diretoria</h2><form class="form" id="fsol">
    <div class="fr"><label class="f">Valor (R$)<input id="slv" inputmode="decimal" required placeholder="0,00"></label>
    <label class="f">Precisa até<input type="date" id="sld" required value="${today()}" min="${today()}"></label></div>
    <label class="f">Motivo<textarea id="slm" rows="3" required maxlength="600" placeholder="Ex.: pagar aluguel e energia que vencem dia 20"></textarea></label>
    <div class="err" id="slerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Enviar à diretoria</button></div></form>`);
  $('#fsol').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const v = num($('#slv').value);
    if (v == null || isNaN(v) || v <= 0) return ($('#slerr').textContent = 'Confira o valor.');
    const { error } = await sb.rpc('solicitar_caixa', { p_valor: v, p_motivo: $('#slm').value.trim(), p_precisa: $('#sld').value });
    if (error) return ($('#slerr').textContent = error.message);
    closeM(); UI.aba = 'sol'; toast('Solicitação enviada à diretoria.'); render();
  });
}
function formResponder(render, x) {
  modal(`<h2>Solicitação de caixa · ${brl(x.valor)}</h2><p class="sm">${esc(x.motivo)}<br><span class="mut">Precisa até ${fdy(x.precisa_em)}</span></p><form class="form" id="fslr">
    <label class="f">Valor aprovado (R$)<input id="srv" inputmode="decimal" value="${String(x.valor).replace('.', ',')}"><small class="mut">Pode aprovar um valor menor que o pedido.</small></label>
    <label class="f">Mensagem ao financeiro<textarea id="srm" rows="2" maxlength="400" placeholder="Obrigatória para recusar"></textarea></label>
    <div class="err" id="srerr"></div><div class="foot"><button type="button" class="btn" id="srno">Recusar</button><span class="sp"></span><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Aprovar</button></div></form>`);
  const enviar = async (ok) => {
    const v = num($('#srv').value);
    if (ok && (v == null || isNaN(v) || v <= 0)) return ($('#srerr').textContent = 'Confira o valor aprovado.');
    if (!ok && !$('#srm').value.trim()) return ($('#srerr').textContent = 'Escreva o motivo da recusa.');
    const { error } = await sb.rpc('responder_solicitacao', { p_id: x.id, p_aprovar: ok, p_valor: ok ? v : null, p_resposta: $('#srm').value.trim() || null });
    if (error) return ($('#srerr').textContent = error.message);
    closeM(); toast(ok ? 'Solicitação aprovada.' : 'Solicitação recusada.'); render();
  };
  $('#srno').addEventListener('click', () => enviar(false));
  $('#fslr').addEventListener('submit', (ev) => { ev.preventDefault(); enviar(true); });
}
function formReceber(render, x) {
  modal(`<h2>Confirmar recebimento</h2><p class="sm">${esc(x.motivo)} · <b>${brl(x.valor_aprovado)}</b></p><form class="form" id="fslok">
    <label class="f">Data em que entrou<input type="date" id="sok" required value="${today()}" max="${today()}"></label>
    <p class="sm mut">Vira uma entrada no caixa (Aporte da diretoria) nessa data.</p>
    <div class="err" id="sokerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Confirmar</button></div></form>`);
  $('#fslok').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { error } = await sb.rpc('receber_solicitacao', { p_id: x.id, p_data: $('#sok').value });
    if (error) return ($('#sokerr').textContent = error.message);
    closeM(); toast('Recebimento confirmado e lançado no caixa.'); render();
  });
}

/* ---------- formulários ---------- */
function formLanc(render, tipo, l) {
  const auto = l && l.origem !== 'manual' && l.origem !== 'fixo';
  const cats = D.cat.filter((c) => c.tipo === (l?.tipo || tipo) && (c.ativo || c.id === l?.categoria_id) && (!c.sistema || c.id === l?.categoria_id));
  const pago = l ? l.status === 'pago' : true;
  modal(`<h2>${l ? (auto ? 'Comprovante' : 'Editar lançamento') : tipo === 'entrada' ? 'Nova entrada' : 'Nova saída'}</h2><form class="form" id="fcx">
    ${auto ? `<p class="sm">${esc(l.descricao)} · <b>${brl(l.valor)}</b> · ${fdy(l.data_pagamento)}<br><span class="mut">Lançamento automático (${ORIGEM[l.origem]}): valor e data vêm de onde foi pago.</span></p>` : `
    <div class="fr"><label class="f">Categoria<select id="cxc" required>${cats.map((c) => `<option value="${c.id}" ${l?.categoria_id === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>
    <label class="f">Valor (R$)<input id="cxv" inputmode="decimal" required value="${l ? String(l.valor).replace('.', ',') : ''}" placeholder="0,00"></label></div>
    <label class="f">Descrição<input id="cxd" maxlength="160" value="${esc(l?.descricao || '')}" placeholder="Ex.: conta de luz de novembro"></label>
    <div class="fr"><label class="f">Situação<select id="cxst"><option value="pago" ${pago ? 'selected' : ''}>${(l?.tipo || tipo) === 'entrada' ? 'Recebido' : 'Pago'}</option><option value="previsto" ${pago ? '' : 'selected'}>Previsto (a ${(l?.tipo || tipo) === 'entrada' ? 'receber' : 'pagar'})</option></select></label>
    <label class="f" id="cxdpw">Data do pagamento<input type="date" id="cxdp" value="${l?.data_pagamento || today()}"></label><label class="f" id="cxvw">Vencimento<input type="date" id="cxvc" value="${l?.vencimento || today()}"></label></div>`}
    <label class="f">Comprovante (foto ou PDF, opcional)<input type="file" id="cxf" accept="image/*,.pdf,application/pdf">${l?.comprovante ? '<span class="sm mut">Já tem comprovante; enviar outro substitui.</span>' : ''}</label>
    <div class="err" id="cxerr"></div><div class="foot">${l && l.origem === 'manual' ? '<button type="button" class="btn" id="cxdel">Excluir</button>' : ''}<span class="sp"></span><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  const st = () => { if (!$('#cxst')) return; const p = $('#cxst').value === 'pago'; $('#cxdpw').style.display = p ? '' : 'none'; $('#cxvw').style.display = p ? 'none' : ''; };
  $('#cxst')?.addEventListener('change', st); st();
  $('#cxdel')?.addEventListener('click', async () => { if (!confirm('Excluir este lançamento?')) return; const { error } = await sb.from('fin_lancamentos').delete().eq('id', l.id); if (error) return ($('#cxerr').textContent = error.message); closeM(); toast('Lançamento excluído.'); render(); });
  $('#fcx').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const err = $('#cxerr'); let dados = {};
    if (!auto) {
      const v = num($('#cxv').value); if (v == null || isNaN(v) || v < 0) return (err.textContent = 'Confira o valor.');
      const p = $('#cxst').value === 'pago', dp = $('#cxdp').value, vc = $('#cxvc').value;
      if (p && !dp) return (err.textContent = 'Informe a data do pagamento.'); if (!p && !vc) return (err.textContent = 'Informe o vencimento.');
      if (p && dp > today()) return (err.textContent = 'A data do pagamento não pode ser no futuro.');
      dados = { tipo: l?.tipo || tipo, categoria_id: $('#cxc').value, valor: v, descricao: $('#cxd').value.trim(), status: p ? 'pago' : 'previsto', data_pagamento: p ? dp : null, vencimento: p ? (l?.vencimento || null) : vc };
    }
    const arq = $('#cxf').files[0];
    if (arq) {
      if (arq.size > 10 * 1024 * 1024) return (err.textContent = 'O arquivo passa de 10 MB.');
      const path = `${(dados.data_pagamento || dados.vencimento || l?.data_pagamento || today()).slice(0, 7)}/${crypto.randomUUID()}-${arq.name.replace(/[^\w.\-]+/g, '_')}`;
      const up = await sb.storage.from('comprovantes').upload(path, arq, { contentType: arq.type || 'application/octet-stream' });
      if (up.error) return (err.textContent = 'Não foi possível enviar o comprovante: ' + up.error.message);
      dados.comprovante = path;
    }
    if (!Object.keys(dados).length) { closeM(); return; }
    const r = l ? await sb.from('fin_lancamentos').update(dados).eq('id', l.id) : await sb.from('fin_lancamentos').insert({ ...dados, origem: 'manual' });
    if (r.error) return (err.textContent = r.error.message);
    closeM(); toast('Lançamento salvo.'); render();
  });
}

function formPagar(id, render) {
  const l = D.prev.find((x) => x.id === id); if (!l) return;
  modal(`<h2>Pagar</h2><p class="sm mut" style="margin-top:0">${esc(l.descricao)} · vence ${fdy(l.vencimento)}</p><form class="form" id="fcxp">
    <div class="fr"><label class="f">Valor pago (R$)<input id="cxpv" inputmode="decimal" value="${String(l.valor).replace('.', ',')}"></label><label class="f">Data do pagamento<input type="date" id="cxpd" value="${today()}"></label></div>
    <label class="f">Comprovante (foto ou PDF, opcional)<input type="file" id="cxpf" accept="image/*,.pdf,application/pdf"></label>
    <div class="err" id="cxperr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Confirmar pagamento</button></div></form>`);
  $('#fcxp').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const err = $('#cxperr'), v = num($('#cxpv').value), d = $('#cxpd').value;
    if (v == null || isNaN(v) || v < 0) return (err.textContent = 'Confira o valor.'); if (!d || d > today()) return (err.textContent = 'Confira a data (não pode ser no futuro).');
    const dados = { valor: v, status: 'pago', data_pagamento: d }, arq = $('#cxpf').files[0];
    if (arq) { const path = `${d.slice(0, 7)}/${crypto.randomUUID()}-${arq.name.replace(/[^\w.\-]+/g, '_')}`; const up = await sb.storage.from('comprovantes').upload(path, arq, { contentType: arq.type || 'application/octet-stream' }); if (up.error) return (err.textContent = up.error.message); dados.comprovante = path; }
    const { error } = await sb.from('fin_lancamentos').update(dados).eq('id', id); if (error) return (err.textContent = error.message);
    closeM(); toast('Pagamento registrado.'); render();
  });
}

function formFixo(render, f) {
  const cats = D.cat.filter((c) => c.tipo === 'saida' && (c.ativo || c.id === f?.categoria_id) && (!c.sistema || c.sistema === 'desconto'));
  const pct = f ? f.pct_faturamento != null : false;
  modal(`<h2>${f ? 'Editar gasto fixo' : 'Novo gasto fixo'}</h2><form class="form" id="fcxf">
    <div class="fr"><label class="f">Nome<input id="fxn" required maxlength="80" value="${esc(f?.nome || '')}" placeholder="Ex.: Aluguel da sala"></label>
    <label class="f">Categoria<select id="fxc">${cats.map((c) => `<option value="${c.id}" ${f?.categoria_id === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label></div>
    <div class="fr"><label class="f">Tipo de valor<select id="fxt"><option value="v" ${pct ? '' : 'selected'}>Valor fixo (R$)</option><option value="p" ${pct ? 'selected' : ''}>% do faturamento do mês</option></select></label>
    <label class="f">Valor<input id="fxv" inputmode="decimal" required value="${f ? String(pct ? f.pct_faturamento : f.valor).replace('.', ',') : ''}"></label></div>
    <div class="fr"><label class="f">Frequência<select id="fxq"><option value="mensal" ${f?.frequencia !== 'semanal' ? 'selected' : ''}>Mensal</option><option value="semanal" ${f?.frequencia === 'semanal' ? 'selected' : ''}>Semanal</option></select></label>
    <label class="f" id="fxdmw">Dia do vencimento<input id="fxdm" inputmode="numeric" value="${f?.frequencia !== 'semanal' ? f?.dia || 10 : 10}"></label>
    <label class="f" id="fxdsw">Dia da semana<select id="fxds">${DS.slice(1).map((d, i) => `<option value="${i + 1}" ${f?.frequencia === 'semanal' && f.dia === i + 1 ? 'selected' : ''}>${d}</option>`).join('')}</select></label></div>
    ${f ? `<label class="row" style="gap:8px"><input type="checkbox" id="fxa" ${f.ativo ? 'checked' : ''} style="width:auto"> Ativo (desmarque para pausar; o que já foi pago não muda)</label>` : ''}
    <div class="err" id="fxerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  const q = () => { const s = $('#fxq').value === 'semanal'; $('#fxdmw').style.display = s ? 'none' : ''; $('#fxdsw').style.display = s ? '' : 'none'; }; $('#fxq').onchange = q; q();
  $('#fcxf').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const err = $('#fxerr'), v = num($('#fxv').value), p = $('#fxt').value === 'p', sem = $('#fxq').value === 'semanal';
    if (v == null || isNaN(v) || v < 0 || (p && v > 100)) return (err.textContent = 'Confira o valor.');
    const dia = sem ? +$('#fxds').value : +$('#fxdm').value; if (!sem && !(dia >= 1 && dia <= 31)) return (err.textContent = 'Dia do vencimento entre 1 e 31.');
    const dados = { nome: $('#fxn').value.trim(), categoria_id: $('#fxc').value, valor: p ? null : v, pct_faturamento: p ? v : null, frequencia: sem ? 'semanal' : 'mensal', dia, ...(f ? { ativo: $('#fxa').checked } : {}) };
    const r = f ? await sb.from('fin_fixos').update(dados).eq('id', f.id) : await sb.from('fin_fixos').insert(dados);
    if (r.error) return (err.textContent = r.error.message);
    // previstos ainda não pagos deste gasto: refaz com o valor e o vencimento novos
    if (f) await sb.from('fin_lancamentos').delete().eq('fixo_id', f.id).eq('status', 'previsto').gte('vencimento', today());
    closeM(); toast('Gasto fixo salvo.'); render();
  });
}

/* Custos do mês: quanto a empresa gasta por equipe e no geral, separado em fixo e variável.
   Pessoas (competência do mês): salário fixo = fixo; comissões, promoções do salário e da folha semanal = variável,
   na equipe da pessoa (STO, closers gerais e equipe interna ficam em Empresa).
   Caixa: saídas pagas no mês (menos salários e folha semanal, que já estão acima), em Empresa, pela marcação da categoria. */
let CU = null;
async function carregarCustos(mes) {
  if (CU?.mes === mes) return CU;
  const [calc, sem] = await Promise.all([
    calcularMes(mes, { sto: true, closers: true, contas: true, internos: true }),
    sb.from('promo_registros').select('benef, valor, promocoes(pagamento)').eq('mes_pagamento', `${mes}-01`).eq('status', 'validada'),
  ]);
  CU = { mes, calc, sem: (sem.data || []).filter((r) => r.promocoes?.pagamento === 'semanal') };
  return CU;
}

async function abaCustos(C) {
  let X; try { X = await carregarCustos(UI.mes); } catch (e) { return `<div class="card">Não foi possível calcular os custos: ${esc(e.message)}</div>`; }
  const EQ = X.calc.equipes.map((e) => ({ id: e.id, nome: e.nome })), G = [...EQ, { id: 'emp', nome: 'Empresa' }];
  const grupo = (id) => (id && EQ.some((e) => e.id === id) ? id : 'emp');
  const LIN = [['sal', 'Salários fixos', 'fixo'], ['cxf', 'Custos fixos da empresa', 'fixo'], ['com', 'Comissões', 'variavel'], ['pro', 'Promoções no salário', 'variavel'], ['sem', 'Promoções da folha semanal', 'variavel'], ['cxv', 'Custos variáveis da empresa', 'variavel']];
  const V = Object.fromEntries(LIN.map(([k]) => [k, Object.fromEntries(G.map((g) => [g.id, 0]))]));
  const eqDe = {};
  for (const p of X.calc.pessoas) {
    const g = grupo(p.equipe_id); eqDe[p.pessoa] = g;
    V.sal[g] += +p.fixo || 0; V.com[g] += +p.comissao || 0; V.pro[g] += +p.promoValidada || 0;
  }
  for (const r of X.sem) V.sem[eqDe[r.benef] || eqDe['ag:' + String(r.benef).split(':')[1]] || 'emp'] += +r.valor || 0;
  const cats = {};
  for (const l of D.pago.filter((x) => x.tipo === 'saida')) {
    const c = C(l.categoria_id); if (c.sistema === 'salario' || c.sistema === 'semanal') continue;
    const n = natureza(c); V[n === 'fixo' ? 'cxf' : 'cxv'].emp += +l.valor;
    (cats[c.nome] ||= { n, v: 0 }).v += +l.valor;
  }
  const soma = (f, g) => LIN.filter(([, , n]) => f(n)).reduce((s, [k]) => s + V[k][g], 0);
  const fx = (g) => soma((n) => n === 'fixo', g), vr = (g) => soma((n) => n === 'variavel', g), tot = (g) => fx(g) + vr(g);
  const TT = (f) => G.reduce((s, g) => s + f(g.id), 0);
  const fat = Object.fromEntries(EQ.map((e) => [e.id, X.calc.pessoas.find((p) => p.papel === 'Head' && p.equipe_id === e.id)?.fat ?? null]));
  const fatT = X.calc.fatTotal || 0;
  const pctF = (v, f) => (f ? (v / f * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '—');
  const kpi = (l, v, n, cls = '') => `<div class="kpi ${cls}"><div class="l">${l}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  const kpis = `<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">${kpi('Custo total', brl(TT(tot)), fatT ? `${pctF(TT(tot), fatT)} do faturamento` : nomeMes(UI.mes), 'hl')}${kpi('Fixo', brl(TT(fx)), `${pctF(TT(fx), TT(tot))} do custo`)}${kpi('Variável', brl(TT(vr)), `${pctF(TT(vr), TT(tot))} do custo`)}</div>`;
  // gráfico: uma barra por grupo, fixo + variável empilhados (somam o custo do grupo)
  const max = Math.max(1, ...G.map((g) => tot(g.id))), W = 640, ROT = 130, BW = W - ROT - 110, H = G.length * 44 + 8;
  const barras = G.map((g, i) => { const y = 8 + i * 44, a = fx(g.id) / max * BW, b = vr(g.id) / max * BW;
    return `<text x="0" y="${y + 19}" font-size="12.5" fill="var(--ink)">${esc(g.nome)}</text>
      <rect x="${ROT}" y="${y + 4}" width="${a.toFixed(1)}" height="22" rx="3" fill="#6E6E7A"><title>Fixo: ${brl(fx(g.id))}</title></rect>
      <rect x="${(ROT + a).toFixed(1)}" y="${y + 4}" width="${b.toFixed(1)}" height="22" rx="3" fill="#FF5A3C"><title>Variável: ${brl(vr(g.id))}</title></rect>
      <text x="${(ROT + a + b + 8).toFixed(1)}" y="${y + 19}" font-size="12" font-weight="600" fill="var(--ink)">${brl(tot(g.id))}</text>`; }).join('');
  const graf = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;display:block" role="img" aria-label="Custo por equipe, fixo e variável">${barras}</svg>
    <div class="row sm mut" style="gap:14px;margin-top:6px"><span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#6E6E7A"></i> Fixo</span><span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#FF5A3C"></i> Variável</span></div>`;
  const td = (v) => `<td class="n">${v ? brl(v) : '<span class="mut">—</span>'}</td>`;
  const linha = ([k, nome]) => `<tr><td>${nome}</td>${G.map((g) => td(V[k][g.id])).join('')}${td(G.reduce((s, g) => s + V[k][g.id], 0))}</tr>`;
  const sub = (nome, f) => `<tr><td><b>${nome}</b></td>${G.map((g) => `<td class="n"><b>${brl(f(g.id))}</b></td>`).join('')}<td class="n"><b>${brl(TT(f))}</b></td></tr>`;
  const tabela = `<div class="scroll"><table class="t"><thead><tr><th></th>${G.map((g) => `<th class="n">${esc(g.nome)}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>
    ${LIN.filter(([, , n]) => n === 'fixo').map(linha).join('')}${sub('Fixo', fx)}
    ${LIN.filter(([, , n]) => n === 'variavel').map(linha).join('')}${sub('Variável', vr)}
    ${sub('Custo total', tot)}
    <tr><td class="mut">Faturamento</td>${EQ.map((e) => td(fat[e.id])).join('')}<td class="n mut">—</td>${td(fatT)}</tr>
    <tr><td class="mut">Custo sobre o faturamento</td>${EQ.map((e) => `<td class="n mut">${pctF(tot(e.id), fat[e.id])}</td>`).join('')}<td class="n mut">—</td><td class="n mut">${pctF(TT(tot), fatT)}</td></tr>
    </tbody></table></div>`;
  const lc = Object.entries(cats).sort((a, b) => b[1].v - a[1].v);
  const det = lc.length ? `<div class="list">${lc.map(([n, c]) => `<div class="li"><div class="tx"><b class="sm">${esc(n)}</b> <span class="tag ${c.n === 'fixo' ? 'ln' : 'yl'}">${c.n === 'fixo' ? 'fixo' : 'variável'}</span></div><b>${brl(c.v)}</b></div>`).join('')}</div>` : '<div class="empty">Nenhuma saída da empresa paga neste mês.</div>';
  return `${kpis}<div class="card mb"><h2>Custo por equipe</h2><p class="sm mut" style="margin-top:0">Pessoas pelo mês trabalhado (salário, comissões e promoções validadas). Em Empresa ficam STO, closers gerais, equipe interna e as saídas do caixa pagas no mês.</p>${graf}</div>
    <div class="card mb"><h2>Detalhe</h2>${tabela}</div>
    <div class="card"><h2>Custos da empresa por categoria</h2><p class="sm mut" style="margin-top:0">Saídas pagas no mês, menos salários e folha semanal. Fixo ou variável vem da categoria (aba Categorias).</p>${det}</div>`;
}

function formCat(render, c) {
  modal(`<h2>${c ? 'Editar categoria' : 'Nova categoria'}</h2><form class="form" id="fcxc"><div class="fr"><label class="f">Nome<input id="ccn" required maxlength="60" value="${esc(c?.nome || '')}"></label>
    <label class="f">Tipo<select id="cct" ${c ? 'disabled' : ''}><option value="saida" ${c?.tipo !== 'entrada' ? 'selected' : ''}>Saída</option><option value="entrada" ${c?.tipo === 'entrada' ? 'selected' : ''}>Entrada</option></select></label></div>
    <label class="f" id="ccnw" ${c?.tipo === 'entrada' ? 'hidden' : ''}>Custo<select id="ccnat"><option value="fixo" ${natureza(c) === 'fixo' ? 'selected' : ''}>Fixo · se repete todo mês com valor parecido</option><option value="variavel" ${c && natureza(c) !== 'fixo' ? 'selected' : ''}>Variável · muda com a operação</option></select></label>
    ${c && !c.sistema ? `<label class="row" style="gap:8px"><input type="checkbox" id="cca" ${c.ativo ? 'checked' : ''} style="width:auto"> Ativa</label>` : ''}
    <div class="err" id="ccerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  if (c?.sistema) $('#ccn').disabled = true;
  $('#cct').addEventListener('change', (ev) => { $('#ccnw').hidden = ev.target.value === 'entrada'; });
  $('#fcxc').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const nome = $('#ccn').value.trim(); if (!nome) return;
    const tipo = c?.tipo || $('#cct').value, nat = tipo === 'saida' ? $('#ccnat').value : null;
    const r = c ? await sb.from('fin_categorias').update(c.sistema ? { natureza: nat } : { nome, ativo: $('#cca').checked, natureza: nat }).eq('id', c.id) : await sb.from('fin_categorias').insert({ nome, tipo, ordem: 50, natureza: nat });
    if (r.error) return ($('#ccerr').textContent = /duplicate|unique/i.test(r.error.message) ? 'Já existe uma categoria com esse nome.' : r.error.message);
    closeM(); toast('Categoria salva.'); render();
  });
}

/* planilha do mês (CSV, abre no Excel e no Google Sheets) */
function exportar() {
  const C = (id) => D.cat.find((c) => c.id === id)?.nome || '';
  const linhas = [['Data do pagamento', 'Tipo', 'Categoria', 'Descrição', 'Valor', 'Origem', 'Comprovante'],
    ...D.pago.slice().sort((a, b) => a.data_pagamento.localeCompare(b.data_pagamento)).map((l) => [fdy(l.data_pagamento), l.tipo === 'entrada' ? 'Entrada' : 'Saída', C(l.categoria_id), l.descricao, (l.tipo === 'saida' ? -l.valor : +l.valor).toFixed(2).replace('.', ','), ORIGEM[l.origem], l.comprovante ? 'sim' : ''])];
  const csv = '﻿' + linhas.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = `caixa-${UI.mes}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5e3);
}

export async function acoesCaixa(e, ctx, render) {
  if (ctx.rota !== 'caixa' || !D) return;
  if (e.type === 'change' && e.target.id === 'cxmes') { UI.mes = e.target.value; return render(); }
  if (e.type === 'input' && e.target.id === 'cxbusca') { UI.filtro = e.target.value; const p = e.target.selectionStart; await render(); const i = $('#cxbusca'); if (i) { i.focus(); i.setSelectionRange(p, p); } return; }
  if (e.type !== 'click') return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.cxaba) { UI.aba = b.dataset.cxaba; CU = null; return render(); }
  if (b.id === 'cxsol' || b.id === 'cxsol2') return formSolicitar(render);
  if (b.dataset.cxsolr) return formResponder(render, D.sol.find((x) => x.id === b.dataset.cxsolr));
  if (b.dataset.cxsolok) return formReceber(render, D.sol.find((x) => x.id === b.dataset.cxsolok));
  if (b.dataset.cxsolx) { if (!confirm('Cancelar esta solicitação?')) return; const { error } = await sb.rpc('cancelar_solicitacao', { p_id: b.dataset.cxsolx }); if (error) return toast(error.message); toast('Solicitação cancelada.'); return render(); }
  if (b.id === 'cxent') return formLanc(render, 'entrada');
  if (b.id === 'cxsai') return formLanc(render, 'saida');
  if (b.dataset.cxed) return formLanc(render, null, [...D.pago, ...D.prev].find((l) => l.id === b.dataset.cxed));
  if (b.dataset.cxpagar) return formPagar(b.dataset.cxpagar, render);
  if (b.id === 'cxnfx') return formFixo(render);
  if (b.dataset.cxfx) return formFixo(render, D.fx.find((f) => f.id === b.dataset.cxfx));
  if (b.id === 'cxncat') return formCat(render);
  if (b.dataset.cxcat) return formCat(render, D.cat.find((c) => c.id === b.dataset.cxcat));
  if (b.id === 'cxcsv') return exportar();
  if (b.dataset.cxcomp) { const l = D.pago.find((x) => x.id === b.dataset.cxcomp); const { data, error } = await sb.storage.from('comprovantes').createSignedUrl(l.comprovante, 600); if (error) return toast(error.message); window.open(data.signedUrl, '_blank'); return; }
  if (b.id === 'cxfechar') {
    const pend = D.prev.filter((l) => l.vencimento <= fimMes(UI.mes) && l.vencimento >= `${UI.mes}-01`).length;
    if (!confirm(`Fechar ${nomeMes(UI.mes)}? Os lançamentos do mês ficam travados.${pend ? `\nAinda há ${pend} conta${pend > 1 ? 's' : ''} prevista${pend > 1 ? 's' : ''} sem pagamento neste mês.` : ''}`)) return;
    const { error } = await sb.from('fin_meses').insert({ mes: `${UI.mes}-01` }); if (error) return toast(error.message); toast('Mês fechado.'); return render();
  }
  if (b.id === 'cxreabrir') { if (!confirm(`Reabrir ${nomeMes(UI.mes)} para alterações?`)) return; const { error } = await sb.from('fin_meses').delete().eq('mes', `${UI.mes}-01`); if (error) return toast(error.message); toast('Mês reaberto.'); return render(); }
}
