/* Financeiro (hoje também TI): inventário simples. Código <PREFIXO>-<0000> por categoria, responsável pelo código
   do colaborador pela sigla do cargo (AG-001, SUP-001…) ou um local, situação e observações. Histórico gravado sozinho pelo banco.
   Financeiro cadastra e edita; diretoria e suporte só consultam (RLS). */
import { sb, tudo } from '../sb.js';
import { $, esc, toast, modal, closeM, fdt, lembrar } from '../ui.js';

const UI = lembrar('inventario', { aba: 'itens', busca: '', cat: '', sit: '', resp: '' }, ['aba', 'cat', 'sit', 'resp']);
const SITS = [['Em uso', 'ok'], ['Em estoque', ''], ['Em manutenção', 'yl'], ['Baixado', 'ln']];
let IT = [], CAT = [], LOC = [], COL = [], gere = false;

const tagSit = (s) => `<span class="tag ${SITS.find(([n]) => n === s)?.[1] || ''}">${esc(s)}</span>`;
const nomeCol = (c) => COL.find((x) => x.codigo === c)?.nome;
const rotCol = (c) => (c ? `${esc(c)}${nomeCol(c) ? ` · ${esc(nomeCol(c))}` : ''}` : '');
const nomeCat = (p) => CAT.find((c) => c.prefixo === p)?.nome || p;
const proximo = (p) => `${p}-${String(Math.max(0, ...IT.filter((i) => i.codigo?.startsWith(p + '-')).map((i) => +i.codigo.split('-').pop() || 0)) + 1).padStart(4, '0')}`;
const sem = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export async function paginaInventario(ctx) {
  gere = ctx.perfil.perfil === 'financeiro';
  const [it, ca, lo, co] = await Promise.all([
    tudo(() => sb.from('inv_itens').select('*').order('codigo')),
    sb.from('inv_categorias').select('*').order('ordem'),
    sb.from('inv_locais').select('*').order('ordem'),
    sb.rpc('inv_colaboradores'),
  ]);
  const erro = [it, ca, lo, co].find((r) => r.error)?.error;
  if (erro) return `<div class="card">Não foi possível carregar o inventário: ${esc(erro.message)}</div>`;
  IT = it.data || []; CAT = ca.data || []; LOC = lo.data || []; COL = co.data || [];

  const ativos = IT.filter((i) => i.situacao !== 'Baixado');
  const kpi = (l, v, n = '') => `<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  const kpis = `<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(9em,1fr))">${kpi('Itens', ativos.length, 'sem os baixados')}${kpi('Em uso', IT.filter((i) => i.situacao === 'Em uso').length)}${kpi('Em estoque', IT.filter((i) => i.situacao === 'Em estoque').length)}${kpi('Em manutenção', IT.filter((i) => i.situacao === 'Em manutenção').length)}</div>`;
  const abas = `<div class="segm">${[['itens', 'Itens'], ['colab', 'Por colaborador'], ['codigos', 'Códigos']].map(([k, n]) => `<button data-iva="${k}" class="${UI.aba === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  const top = `<div class="top"><div><h1>Inventário</h1><div class="sub">Equipamentos e mobiliário: com quem está, onde está e em que situação.</div></div>
    <div class="ctrls">${abas}${gere ? '<button class="btn p" data-ivnovo>Novo item</button>' : ''}</div></div>`;

  if (UI.aba === 'colab') return top + kpis + abaColab();
  if (UI.aba === 'codigos') return top + abaCodigos();
  return top + kpis + abaItens();
}

function abaItens() {
  const filtros = `<div class="row mb" style="gap:8px;flex-wrap:wrap">
    <input id="ivbusca" type="search" placeholder="Buscar código, descrição, série ou pessoa" value="${esc(UI.busca)}" style="max-width:320px">
    <select id="ivcat"><option value="">Todas as categorias</option>${CAT.map((c) => `<option value="${c.prefixo}" ${UI.cat === c.prefixo ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select>
    <select id="ivsit"><option value="">Todas as situações</option>${SITS.map(([s]) => `<option ${UI.sit === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
    ${UI.resp ? `<button class="btn s" data-ivresp="">${rotCol(UI.resp)} ×</button>` : ''}</div>`;
  const L = IT.filter((i) => (!UI.cat || i.prefixo === UI.cat) && (!UI.sit || i.situacao === UI.sit) && (!UI.resp || i.responsavel === UI.resp));
  if (!IT.length) return `<div class="card">${filtros}<div class="empty">Nenhum item cadastrado ainda.${gere ? ' Use “Novo item” para começar.' : ''}</div></div>`;
  return `<div class="card">${filtros}<div class="scroll"><table class="t fut"><thead><tr><th>Código</th><th>Categoria</th><th>Descrição</th><th>Marca / modelo</th><th>Nº de série</th><th>Situação</th><th>Responsável</th><th>Local</th></tr></thead><tbody>
    ${L.map((i) => `<tr class="clk" data-iv="${i.id}" data-q="${esc(sem([i.codigo, i.descricao, i.marca_modelo, i.serie, i.responsavel, nomeCol(i.responsavel), i.local].join(' ')))}"><td style="white-space:nowrap"><b>${esc(i.codigo)}</b></td><td>${esc(nomeCat(i.prefixo))}</td><td>${esc(i.descricao)}</td><td>${esc(i.marca_modelo || '')}</td><td>${esc(i.serie || '')}</td><td>${tagSit(i.situacao)}</td><td>${rotCol(i.responsavel)}</td><td>${esc(i.local || '')}</td></tr>`).join('')}
    </tbody></table></div><div class="empty" id="ivvazio" style="display:none">Nada encontrado.</div></div>`;
}

function abaColab() {
  const n = (c) => IT.filter((i) => i.responsavel === c && i.situacao !== 'Baixado').length;
  return `<div class="card"><div class="scroll"><table class="t fut"><thead><tr><th>Código</th><th>Nome</th><th>Equipe / setor</th><th>Função</th><th class="n">Itens com ele</th></tr></thead><tbody>
    ${COL.map((c) => `<tr class="clk" data-ivresp="${esc(c.codigo)}"><td><b>${esc(c.codigo)}</b></td><td>${esc(c.nome)}</td><td>${esc(c.equipe || '')}</td><td>${esc(c.funcao || '')}</td><td class="n">${n(c.codigo) || '—'}</td></tr>`).join('') || '<tr><td colspan="5" class="mut">Nenhum colaborador com código.</td></tr>'}
    </tbody></table></div></div>`;
}

function abaCodigos() {
  return `<div class="card mb"><h2>Padrão dos códigos</h2><p class="sm">Itens: <b>PREFIXO-0000</b>, numeração própria de cada categoria, sem reaproveitar número de item baixado. O sistema gera o código ao salvar.<br>Colaboradores: <b>SIGLA-000</b> pelo cargo, com numeração própria de cada sigla: AG (agente), CLO (closer), HD (head), SUP (suporte), STO, TI, DIR (diretoria), FIN (financeiro). Atribuído sozinho a cada agente, closer e funcionário ativo.</p></div>
    <div class="card mb"><h2>Categorias</h2><div class="scroll"><table class="t"><thead><tr><th>Categoria</th><th>Prefixo</th><th>Próximo código</th><th class="n">Itens</th></tr></thead><tbody>
    ${CAT.map((c) => `<tr><td>${esc(c.nome)}</td><td><b>${esc(c.prefixo)}</b></td><td>${proximo(c.prefixo)}</td><td class="n">${IT.filter((i) => i.prefixo === c.prefixo).length || '—'}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Locais</h2>${gere ? '<button class="btn s" data-ivlocal>Novo local</button>' : ''}</div>
    <p class="sm">${LOC.map((l) => esc(l.nome)).join(' · ') || 'Nenhum local.'}</p></div>`;
}

function verItem(i, render) {
  modal(`<h2>${esc(i.codigo)} · ${esc(i.descricao)}</h2><div id="ivdet" class="sm">Carregando…</div>
    <div class="foot"><button type="button" class="btn" data-close>Fechar</button>${gere ? `<button class="btn p" id="ivedit">Editar</button>` : ''}</div>`);
  $('#ivedit')?.addEventListener('click', () => formItem(render, i));
  sb.from('inv_historico').select('em, por, o_que').eq('item_id', i.id).order('em', { ascending: false }).then(({ data }) => {
    const d = (l, v) => (v ? `<div><span class="mut">${l}</span><br>${v}</div>` : '');
    $('#ivdet').innerHTML = `<div class="fr mb">${d('Categoria', esc(nomeCat(i.prefixo)))}${d('Situação', tagSit(i.situacao))}${d('Responsável', rotCol(i.responsavel))}${d('Local', esc(i.local || ''))}${d('Marca / modelo', esc(i.marca_modelo || ''))}${d('Nº de série', esc(i.serie || ''))}</div>
      ${i.obs ? `<p>${esc(i.obs)}</p>` : ''}<h3>Histórico</h3>${(data || []).map((h) => `<div class="mb"><span class="mut">${fdt(h.em)}${h.por ? ` · ${esc(h.por)}` : ''}</span><br>${esc(h.o_que)}</div>`).join('') || '<p class="mut">Sem registros.</p>'}`;
  });
}

function formItem(render, i) {
  const opt = (L, v) => L.map(([k, n]) => `<option value="${esc(k)}" ${v === k ? 'selected' : ''}>${esc(n)}</option>`).join('');
  modal(`<h2>${i ? `Editar ${esc(i.codigo)}` : 'Novo item'}</h2><form class="form" id="fiv">
    <div class="fr"><label class="f">Categoria<select name="prefixo" required ${i ? 'disabled' : ''}><option value="">Escolha</option>${opt(CAT.map((c) => [c.prefixo, `${c.nome} (${c.prefixo})`]), i?.prefixo)}</select><span class="sm mut" id="ivcod"></span></label>
      <label class="f">Situação<select name="situacao">${opt(SITS.map(([s]) => [s, s]), i?.situacao || 'Em uso')}</select></label></div>
    <label class="f">Descrição<input type="text" name="descricao" required maxlength="160" value="${esc(i?.descricao || '')}" placeholder="Ex.: Notebook 14&quot; i5 8 GB"></label>
    <div class="fr"><label class="f">Marca / modelo<input type="text" name="marca_modelo" maxlength="120" value="${esc(i?.marca_modelo || '')}"></label>
      <label class="f">Nº de série<input type="text" name="serie" maxlength="80" value="${esc(i?.serie || '')}"></label></div>
    <div class="fr"><label class="f">Responsável<select name="responsavel"><option value="">Ninguém (fica no local)</option>${opt(COL.map((c) => [c.codigo, `${c.codigo} · ${c.nome}`]), i?.responsavel)}</select></label>
      <label class="f">Local / setor<select name="local"><option value="">—</option>${opt(LOC.map((l) => [l.nome, l.nome]), i?.local)}</select></label></div>
    <label class="f">Observações<textarea name="obs" rows="2" maxlength="600">${esc(i?.obs || '')}</textarea></label>
    <div class="err" id="fiverr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  const fm = $('#fiv');
  const cod = () => { if (!i) $('#ivcod').textContent = fm.prefixo.value ? `Código: ${proximo(fm.prefixo.value)}` : ''; };
  fm.prefixo.onchange = cod; cod();
  fm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const o = { descricao: fm.descricao.value.trim(), marca_modelo: fm.marca_modelo.value.trim() || null, serie: fm.serie.value.trim() || null, situacao: fm.situacao.value, responsavel: fm.responsavel.value || null, local: fm.local.value || null, obs: fm.obs.value.trim() || null };
    if (!o.descricao) return ($('#fiverr').textContent = 'Informe a descrição.');
    const r = i ? await sb.from('inv_itens').update(o).eq('id', i.id).select('codigo').single() : await sb.from('inv_itens').insert({ ...o, prefixo: fm.prefixo.value }).select('codigo').single();
    if (r.error) return ($('#fiverr').textContent = r.error.message);
    closeM(); toast(i ? `${r.data.codigo} atualizado.` : `${r.data.codigo} cadastrado. Anote o código na etiqueta.`); render();
  });
}

function filtrarBusca() {
  const q = sem(UI.busca.trim()); let n = 0;
  document.querySelectorAll('tr[data-iv]').forEach((tr) => { const v = !q || tr.dataset.q.includes(q); tr.style.display = v ? '' : 'none'; n += v; });
  const z = $('#ivvazio'); if (z) z.style.display = n ? 'none' : '';
}

export function acoesInventario(e, ctx, render) {
  if (ctx.rota !== 'inventario') return;
  if (e.type === 'input' && e.target.id === 'ivbusca') { UI.busca = e.target.value; return filtrarBusca(); }
  if (e.type === 'change' && e.target.id === 'ivcat') { UI.cat = e.target.value; return render(); }
  if (e.type === 'change' && e.target.id === 'ivsit') { UI.sit = e.target.value; return render(); }
  if (e.type !== 'click') return;
  const a = e.target.closest('[data-iva]'); if (a) { UI.aba = a.dataset.iva; return render(); }
  const r = e.target.closest('[data-ivresp]'); if (r) { UI.resp = r.dataset.ivresp; UI.aba = 'itens'; return render(); }
  if (e.target.closest('[data-ivnovo]')) return formItem(render);
  if (e.target.closest('[data-ivlocal]')) {
    const nome = (prompt('Nome do novo local:') || '').trim(); if (!nome) return;
    sb.from('inv_locais').insert({ nome, ordem: LOC.length + 1 }).then(({ error }) => { if (error) return toast(/duplicate/i.test(error.message) ? 'Esse local já existe.' : error.message); toast('Local criado.'); render(); });
    return;
  }
  const tr = e.target.closest('[data-iv]'); if (tr) { const i = IT.find((x) => x.id === tr.dataset.iv); if (i) verItem(i, render); }
}

/* depois de cada render: reaplica a busca digitada */
export function posInventario(ctx) { if (ctx.rota === 'inventario' && UI.busca) filtrarBusca(); }
