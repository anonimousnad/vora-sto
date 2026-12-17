/* Financeiro (hoje também TI): inventário simples. Código <PREFIXO>-<0000> por categoria, responsável pelo código
   do colaborador pela sigla do cargo (AG-001, SUP-001…) ou um local, situação e observações. Uma tabela só, como a planilha.
   Financeiro (e TI, quando tiver perfil) cadastra e edita; suporte, diretoria e heads só consultam (RLS). */
import { sb, tudo } from '../sb.js';
import { $, esc, toast, modal, closeM, lembrar } from '../ui.js';

const UI = lembrar('inventario', { busca: '', cat: '', sit: '', aba: 'itens' }, ['cat', 'sit', 'aba']);
let defineCod = false;
const SITS = [['Em uso', 'ok'], ['Em estoque', ''], ['Em manutenção', 'yl'], ['Baixado', 'ln']];
let IT = [], CAT = [], LOC = [], COL = [], gere = false;

const tagSit = (s) => `<span class="tag ${SITS.find(([n]) => n === s)?.[1] || ''}">${esc(s)}</span>`;
const nomeCol = (c) => COL.find((x) => x.codigo === c)?.nome;
const rotCol = (c) => (c ? `${esc(c)}${nomeCol(c) ? ` · ${esc(nomeCol(c))}` : ''}` : '');
const nomeCat = (p) => CAT.find((c) => c.prefixo === p)?.nome || p;
/* com responsável: o código da pessoa (tudo do AG-002 se chama AG-002); sem: PREFIXO-0000 da categoria */
const proximo = (p, resp, id) => {
  if (resp) return resp;
  const ns = IT.filter((i) => i.id !== id).map((i) => i.codigo?.match(new RegExp(`^${p}-(\\d+)$`))?.[1]).filter(Boolean).map(Number);
  return `${p}-${String(Math.max(0, ...ns) + 1).padStart(4, '0')}`;
};
/* ordem numérica dos códigos: AG, CLO, HD, SUP, STO, DIR, FIN, TI; dentro de cada sigla, pelo número (AG-2 antes de AG-10) */
const SIGLAS = ['AG', 'CLO', 'HD', 'SUP', 'STO', 'DIR', 'FIN', 'TI', 'SEG'];
const chaveCol = (c) => { const m = String(c || '').match(/^([A-Z]+)-(\d+)/); return m ? [SIGLAS.indexOf(m[1]) < 0 ? 99 : SIGLAS.indexOf(m[1]), m[1], +m[2]] : [999, '', 0]; };
const cmpChave = (a, b) => { for (let k = 0; k < a.length; k++) { if (a[k] < b[k]) return -1; if (a[k] > b[k]) return 1; } return 0; };
/* itens: primeiro os que estão com alguém, na ordem do código da pessoa; depois os do local/estoque, por categoria e número */
const ordCat = (p) => { const k = CAT.findIndex((c) => c.prefixo === p); return k < 0 ? 999 : k; };
const chaveItem = (i) => { const n = +(String(i.codigo).match(/^[A-Z]+-(\d+)$/)?.[1] || 0);
  return i.responsavel ? [0, ...chaveCol(i.responsavel), ordCat(i.prefixo), 0] : [1, 0, '', 0, ordCat(i.prefixo), n]; };
const sem = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export async function paginaInventario(ctx) {
  gere = ['financeiro', 'ti', 'admin'].includes(ctx.perfil.perfil);
  const [it, ca, lo, co] = await Promise.all([
    tudo(() => sb.from('inv_itens').select('*').order('codigo')),
    sb.from('inv_categorias').select('*').order('ordem'),
    sb.from('inv_locais').select('*').order('ordem'),
    sb.rpc('inv_colaboradores'),
  ]);
  const erro = [it, ca, lo, co].find((r) => r.error)?.error;
  if (erro) return `<div class="card">Não foi possível carregar o inventário: ${esc(erro.message)}</div>`;
  CAT = ca.data || []; IT = (it.data || []).sort((a, b) => cmpChave(chaveItem(a), chaveItem(b))); LOC = lo.data || []; COL = (co.data || []).sort((a, b) => cmpChave(chaveCol(a.codigo), chaveCol(b.codigo)));

  const top = `<div class="top"><div><h1>Inventário</h1><div class="sub">${IT.filter((i) => i.situacao !== 'Baixado').length} itens · o item destinado a alguém leva o código da pessoa (tudo do AG-002 se chama AG-002)</div></div>
    <div class="ctrls"><div class="segm"><button data-iva="itens" class="${UI.aba !== 'codigos' ? 'on' : ''}">Itens</button><button data-iva="codigos" class="${UI.aba === 'codigos' ? 'on' : ''}">Códigos</button></div>${gere && UI.aba !== 'codigos' ? '<button class="btn p" data-ivnovo>Novo item</button>' : ''}</div></div>`;
  defineCod = ['admin', 'financeiro', 'ti'].includes(ctx.perfil.perfil);
  if (UI.aba === 'codigos') return top + await abaCodigos();
  const filtros = `<div class="row mb" style="gap:8px;flex-wrap:wrap">
    <input id="ivbusca" type="text" placeholder="Buscar código, item ou pessoa" value="${esc(UI.busca)}" style="max-width:300px">
    <select id="ivcat"><option value="">Todas as categorias</option>${CAT.map((c) => `<option value="${c.prefixo}" ${UI.cat === c.prefixo ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select>
    <select id="ivsit"><option value="">Todas as situações</option>${SITS.map(([s]) => `<option ${UI.sit === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>`;
  if (!IT.length) return top + `<div class="card"><div class="empty">Nenhum item cadastrado ainda.${gere ? ' Use “Novo item” para começar.' : ''}</div></div>`;
  const L = IT.filter((i) => (!UI.cat || i.prefixo === UI.cat) && (!UI.sit || i.situacao === UI.sit));
  return top + `<div class="card">${filtros}<div class="scroll"><table class="t fut"><thead><tr><th>Código</th><th>Item</th><th>Nº de série</th><th>Situação</th><th>Responsável</th><th>Local</th><th>Observações</th></tr></thead><tbody>
    ${L.map((i) => `<tr ${gere ? `class="clk" data-iv="${i.id}"` : 'data-iv=""'} data-q="${esc(sem([i.codigo, i.descricao, i.marca_modelo, i.serie, i.responsavel, nomeCol(i.responsavel), i.local].join(' ')))}"><td style="white-space:nowrap"><b>${esc(i.codigo)}</b></td><td>${esc(i.descricao)}<div class="sm mut">${esc([nomeCat(i.prefixo), i.marca_modelo].filter(Boolean).join(' · '))}</div></td><td>${esc(i.serie || '')}</td><td>${tagSit(i.situacao)}</td><td>${rotCol(i.responsavel)}</td><td>${esc(i.local || '')}</td><td class="sm">${esc(i.obs || '')}</td></tr>`).join('')}
    </tbody></table></div><div class="empty" id="ivvazio" style="display:none">Nada encontrado.</div></div>`;
}

function formItem(render, i) {
  const opt = (L, v) => L.map(([k, n]) => `<option value="${esc(k)}" ${v === k ? 'selected' : ''}>${esc(n)}</option>`).join('');
  modal(`<h2>${i ? `Editar ${esc(i.codigo)}` : 'Novo item'}</h2><form class="form" id="fiv">
    <div class="fr"><label class="f">Categoria<select name="prefixo" required ${i ? 'disabled' : ''}><option value="">Escolha</option>${opt(CAT.map((c) => [c.prefixo, `${c.nome} (${c.prefixo})`]), i?.prefixo)}</select><span class="sm mut" id="ivcod"></span></label>
      ${i ? '' : '<label class="f" style="max-width:9em">Quantidade<input type="number" name="qtd" min="1" max="100" value="1"></label>'}
      <label class="f">Situação<select name="situacao">${opt(SITS.map(([s]) => [s, s]), i?.situacao || 'Em uso')}</select></label></div>
    <label class="f">Descrição<input type="text" name="descricao" required maxlength="160" value="${esc(i?.descricao || '')}" placeholder="Ex.: Notebook 14&quot; i5 8 GB"></label>
    <div class="fr"><label class="f">Marca / modelo<input type="text" name="marca_modelo" maxlength="120" value="${esc(i?.marca_modelo || '')}"></label>
      <label class="f">Nº de série<input type="text" name="serie" maxlength="80" value="${esc(i?.serie || '')}"></label></div>
    <div class="fr"><label class="f">Responsável<select name="responsavel"><option value="">Ninguém (fica no local)</option>${opt(COL.map((c) => [c.codigo, `${c.codigo} · ${c.nome}`]), i?.responsavel)}</select></label>
      <label class="f">Local / setor<select name="local"><option value="">—</option>${opt(LOC.map((l) => [l.nome, l.nome]), i?.local)}</select></label></div>
    <label class="f">Observações<textarea name="obs" rows="2" maxlength="600">${esc(i?.obs || '')}</textarea></label>
    <div class="err" id="fiverr"></div><div class="foot">${i ? '<button type="button" class="btn" id="ivdel" style="margin-right:auto;color:var(--co, #c0392b)">Excluir</button>' : ''}<button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  const fm = $('#fiv');
  $('#ivdel')?.addEventListener('click', async () => {
    if (!confirm(`Excluir ${i.codigo} · ${i.descricao} do inventário? O histórico do item também é apagado e não dá para desfazer.`)) return;
    const { error } = await sb.from('inv_itens').delete().eq('id', i.id);
    if (error) return ($('#fiverr').textContent = error.message);
    closeM(); toast(`${i.codigo} excluído.`); render();
  });
  const cod = () => {
    const p = fm.prefixo.value || i?.prefixo, resp = fm.responsavel.value || null;
    const novo = !p ? '' : i && resp === (i.responsavel || null) ? i.codigo : i && !resp && !i.responsavel ? i.codigo : proximo(p, resp, i?.id);
    const q = !i && fm.qtd ? Math.max(1, Math.min(100, +fm.qtd.value || 1)) : 1;
    $('#ivcod').textContent = novo ? (i && novo !== i.codigo ? `Código passa a ser ${novo}` : q > 1 ? `Códigos: ${novo} em diante (${q} itens)` : `Código: ${novo}`) : '';
    if (fm.serie) { fm.serie.disabled = q > 1; if (q > 1) fm.serie.value = ''; fm.serie.placeholder = q > 1 ? 'Cada item recebe o seu depois, ao editar' : ''; }
  };
  fm.prefixo.onchange = cod; fm.responsavel.onchange = cod; if (fm.qtd) fm.qtd.oninput = cod; cod();
  fm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const o = { descricao: fm.descricao.value.trim(), marca_modelo: fm.marca_modelo.value.trim() || null, serie: fm.serie.value.trim() || null, situacao: fm.situacao.value, responsavel: fm.responsavel.value || null, local: fm.local.value || null, obs: fm.obs.value.trim() || null };
    if (!o.descricao) return ($('#fiverr').textContent = 'Informe a descrição.');
    const q = !i && fm.qtd ? Math.max(1, Math.min(100, +fm.qtd.value || 1)) : 1;
    if (q > 1) {   // vários itens iguais: um registro por item, cada um com o seu código
      if (!fm.prefixo.value) return ($('#fiverr').textContent = 'Escolha a categoria.');
      const bt = fm.querySelector('.btn.p'); bt.disabled = true; const cods = [];
      for (let n = 0; n < q; n++) { const r = await sb.from('inv_itens').insert({ ...o, serie: null, prefixo: fm.prefixo.value }).select('codigo').single(); if (r.error) { bt.disabled = false; return ($('#fiverr').textContent = `${cods.length ? `${cods.length} cadastrados (${cods[0]} a ${cods[cods.length - 1]}). ` : ''}Parou no item ${n + 1}: ${r.error.message}`); } cods.push(r.data.codigo); }
      closeM(); toast(`${q} itens cadastrados: ${cods[0]} a ${cods[cods.length - 1]}.`); return render();
    }
    const r = i ? await sb.from('inv_itens').update(o).eq('id', i.id).select('codigo').single() : await sb.from('inv_itens').insert({ ...o, prefixo: fm.prefixo.value }).select('codigo').single();
    if (r.error) return ($('#fiverr').textContent = r.error.message);
    closeM(); toast(i ? (r.data.codigo !== i.codigo ? `Código mudou para ${r.data.codigo}. Troque a etiqueta.` : `${r.data.codigo} atualizado.`) : `${r.data.codigo} cadastrado.`); render();
  });
}

function filtrarBusca() {
  const q = sem(UI.busca.trim()); let n = 0;
  document.querySelectorAll('tr[data-iv]').forEach((tr) => { const v = !q || tr.dataset.q.includes(q); tr.style.display = v ? '' : 'none'; n += v; });
  const z = $('#ivvazio'); if (z) z.style.display = n ? 'none' : '';
}

async function abaCodigos() {
  const { data, error } = await sb.rpc('colaboradores_codigos');
  if (error) return `<div class="card">Não foi possível carregar os códigos: ${esc(error.message)}</div>`;
  const L = (data || []).sort((a, b) => cmpChave(chaveCol(a.codigo), chaveCol(b.codigo)) || a.nome.localeCompare(b.nome)), sem = L.filter((x) => !x.codigo).length;
  return `<div class="card"><div class="row mb" style="gap:8px;flex-wrap:wrap"><h2 style="margin:0">Códigos dos colaboradores</h2><span class="sp"></span><span class="sm mut">${L.length - sem} com código · ${sem} sem</span></div>
    <p class="sm mut" style="margin-top:0">Formato SIGLA-000 pela função: AG (agente), CLO (closer), HD (head), SUP (suporte), STO, TI, DIR (diretoria), FIN (financeiro), SEG (segurança). ${defineCod ? 'Os códigos são gerados sozinhos; para corrigir, digite e saia do campo. Os itens com a pessoa acompanham o código novo.' : ''}</p>
    <div class="scroll"><table class="t fut"><thead><tr><th>Código</th><th>Nome</th><th>Função</th><th>Equipe / setor</th><th class="n">Itens</th></tr></thead><tbody>
    ${L.map((x) => `<tr><td style="width:9em">${defineCod ? `<input type="text" class="ivcod" data-ivc="${x.origem}|${x.id}" value="${esc(x.codigo || '')}" placeholder="${x.funcao === 'Closer' ? 'CLO' : x.funcao === 'Agente' ? 'AG' : ({ STO: 'STO', Diretoria: 'DIR', Financeiro: 'FIN', Suporte: 'SUP', Head: 'HD', TI: 'TI' }[x.funcao] || 'SIG')}-000" maxlength="9" style="width:8em;text-transform:uppercase">` : `<b>${esc(x.codigo || '—')}</b>`}</td>
      <td>${esc(x.nome)}</td><td>${esc(x.funcao || '')}</td><td>${esc(x.equipe || '')}</td><td class="n">${x.codigo ? IT.filter((i) => i.responsavel === x.codigo && i.situacao !== 'Baixado').length || '—' : '—'}</td></tr>`).join('')}
    </tbody></table></div></div>`;
}

export function acoesInventario(e, ctx, render) {
  if (ctx.rota !== 'inventario') return;
  if (e.type === 'input' && e.target.id === 'ivbusca') { UI.busca = e.target.value; return filtrarBusca(); }
  if (e.type === 'change' && e.target.id === 'ivcat') { UI.cat = e.target.value; return render(); }
  if (e.type === 'change' && e.target.id === 'ivsit') { UI.sit = e.target.value; return render(); }
  if (e.type === 'change' && e.target.dataset?.ivc) {
    const [origem, id] = e.target.dataset.ivc.split('|'), inp = e.target;
    sb.rpc('definir_codigo', { p_origem: origem, p_id: id, p_codigo: inp.value }).then(({ data, error }) => {
      if (error) { toast(error.message); inp.focus(); return; }
      inp.value = data || ''; toast(data ? `Código ${data} salvo.` : 'Código removido.');
    });
    return;
  }
  if (e.type === 'click') { const a = e.target.closest('[data-iva]'); if (a) { UI.aba = a.dataset.iva; return render(); } }
  if (e.type !== 'click' || !gere) return;
  if (e.target.closest('[data-ivnovo]')) return formItem(render);
  const tr = e.target.closest('tr[data-iv]'); if (tr?.dataset.iv) { const i = IT.find((x) => x.id === tr.dataset.iv); if (i) formItem(render, i); }
}

/* depois de cada render: reaplica a busca digitada */
export function posInventario(ctx) { if (ctx.rota === 'inventario' && UI.busca) filtrarBusca(); }
