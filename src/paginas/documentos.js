/* Documentos (estilo ClickUp): espaços, pastas e subpastas com páginas escritas no sistema e anexos (arquivos, áudios, imagens).
   Quem tem acesso a uma pasta modifica o que está dentro (páginas, subpastas, duplicar). Compartilhar e excluir a pasta inteira:
   diretoria, STO e quem criou a pasta. A diretoria vê tudo. O acesso é conferido no banco (RLS); aqui só se esconde o que não dá para fazer. */
import { sb } from '../sb.js';
import { $, esc, fdt, toast, modal, closeM, lembrar } from '../ui.js';

const UI = lembrar('documentos', { sel: null, abertos: [], q: '' }, ['sel', 'abertos']);
let P = [], G = [], A = [], SET = [], PES = [], EU = null, PF = '', salvarT = null, salvando = false;
const PERFIS_DOC = [['admin', 'STO'], ['suporte', 'Suporte'], ['lider', 'Heads'], ['financeiro', 'Financeiro'], ['closer', 'Closers']];
const CORES = ['#e5533c', '#7c5cff', '#1f9d74', '#d18b00', '#2b7de9', '#c2417a', '#3a3a45'];
const corDe = (p) => p.cor || CORES[[...p.id].reduce((s, c) => s + c.charCodeAt(0), 0) % CORES.length];
const filhos = (id) => P.filter((x) => x.pai_id === id).sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'));
const paginas = (id) => G.filter((x) => x.pasta_id === id).sort((a, b) => a.ordem - b.ordem || a.titulo.localeCompare(b.titulo, 'pt-BR', { numeric: true }));
const pasta = (id) => P.find((x) => x.id === id);
const caminho = (id) => { const c = []; for (let p = pasta(id); p; p = pasta(p.pai_id)) c.unshift(p); return c; };
const gerencia = (p) => PF === 'diretoria' || PF === 'admin' || p.criado_por === EU;
const podeRaiz = () => PF === 'diretoria' || PF === 'admin';
const restrita = (p) => p.pai_id && !p.herda;

/* HTML do editor: só tags de texto, sem scripts, estilos ou eventos */
const TAGS = new Set(['P', 'BR', 'H1', 'H2', 'H3', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'UL', 'OL', 'LI', 'A', 'BLOCKQUOTE', 'CODE', 'PRE', 'HR']);
function limpar(html) {
  const doc = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html');
  const anda = (n) => {
    for (const c of [...n.childNodes]) {
      if (c.nodeType === 3) continue;
      if (c.nodeType !== 1) { c.remove(); continue; }
      if (c.tagName === 'DIV') { const p = doc.createElement('p'); p.append(...c.childNodes); c.replaceWith(p); anda(p); continue; }
      if (!TAGS.has(c.tagName)) { if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT'].includes(c.tagName)) c.remove(); else { anda(c); c.replaceWith(...c.childNodes); } continue; }
      for (const at of [...c.attributes]) if (!(c.tagName === 'A' && at.name === 'href')) c.removeAttribute(at.name);
      if (c.tagName === 'A') { const h = c.getAttribute('href') || ''; if (!/^(https?:|mailto:)/i.test(h)) c.removeAttribute('href'); else { c.setAttribute('target', '_blank'); c.setAttribute('rel', 'noopener'); } }
      anda(c);
    }
  };
  anda(doc.body.firstChild);
  return doc.body.firstChild.innerHTML;
}

async function carregar() {
  const [p, g, s, pe] = await Promise.all([
    sb.from('doc_pastas').select('*'),
    sb.from('doc_paginas').select('id, pasta_id, titulo, ordem, atualizado_em'),
    sb.from('setores').select('id, nome').eq('ativo', true).order('ordem').then((r) => r, () => ({ data: [] })),
    sb.rpc('doc_pessoas').then((r) => r, () => ({ data: [] })),
  ]);
  if (p.error) throw p.error;
  P = p.data || []; G = g.data || []; SET = s.data || []; PES = pe.data || [];
}

/* ---------- árvore ---------- */
function arvore() {
  const ab = new Set(UI.abertos), sel = UI.sel || {};
  const linhaPag = (g, n) => `<button class="dtr ${sel.t === 'g' && sel.id === g.id ? 'on' : ''}" style="padding-left:${10 + n * 14}px" data-dg="${g.id}"><i>▤</i><span>${esc(g.titulo)}</span></button>`;
  const linhaPasta = (p, n) => {
    const aberto = ab.has(p.id), raiz = !p.pai_id;
    const ico = raiz ? `<i class="dsp" style="background:${corDe(p)}">${esc(p.nome[0] || '?').toUpperCase()}</i>` : `<i>${aberto ? '▾' : '▸'}</i>`;
    return `<div><button class="dtr ${raiz ? 'esp' : ''} ${sel.t === 'p' && sel.id === p.id ? 'on' : ''}" style="padding-left:${10 + n * 14}px" data-dp="${p.id}">${ico}<span>${esc(p.nome)}</span>${restrita(p) ? '<em title="Acesso próprio">🔒</em>' : ''}</button>
      ${aberto || raiz && ab.has(p.id) ? `<div>${filhos(p.id).map((f) => linhaPasta(f, n + 1)).join('')}${paginas(p.id).map((g) => linhaPag(g, n + 1)).join('')}</div>` : ''}</div>`;
  };
  return `<aside class="dcol1"><div class="dhd"><b>Espaços</b>${podeRaiz() ? '<button class="lgh" id="dnovoesp" title="Novo espaço">+</button>' : ''}</div>
    <input id="dbusca" type="search" placeholder="Buscar" value="${esc(UI.q)}" autocomplete="off" style="margin:4px 0 8px">
    <div id="dtree">${UI.q ? busca() : filhos(null).map((p) => linhaPasta(p, 0)).join('') || `<div class="sm mut" style="padding:8px">${podeRaiz() ? 'Crie o primeiro espaço no +.' : 'Nenhum espaço compartilhado com você.'}</div>`}</div></aside>`;
}
function busca() {
  const q = UI.q.trim().toLowerCase();
  const ps = P.filter((p) => p.nome.toLowerCase().includes(q)), gs = G.filter((g) => g.titulo.toLowerCase().includes(q));
  return [...ps.map((p) => `<button class="dtr" data-dp="${p.id}"><i>▸</i><span>${esc(p.nome)}<small class="mut"> · ${esc(caminho(p.pai_id).map((x) => x.nome).join(' / '))}</small></span></button>`),
    ...gs.map((g) => `<button class="dtr" data-dg="${g.id}"><i>▤</i><span>${esc(g.titulo)}<small class="mut"> · ${esc(caminho(g.pasta_id).map((x) => x.nome).join(' / '))}</small></span></button>`)].join('') || '<div class="sm mut" style="padding:8px">Nada encontrado.</div>';
}
const trilha = (id, extra = '') => `<div class="sm mut dtrl">${caminho(id).map((p) => `<button type="button" data-dp="${p.id}">${esc(p.nome)}</button>`).join(' / ')}${extra ? ' / ' + esc(extra) : ''}</div>`;

/* ---------- pasta aberta ---------- */
function vistaPasta(p) {
  const fs = filhos(p.id), gs = paginas(p.id), ger = gerencia(p);
  const quem = acessoTexto(p);
  return `${trilha(p.pai_id)}<div class="row" style="gap:10px;flex-wrap:wrap;align-items:center"><h2 style="margin:0;flex:1;min-width:200px">${!p.pai_id ? `<i class="dsp lg" style="background:${corDe(p)}">${esc(p.nome[0] || '?').toUpperCase()}</i> ` : ''}${esc(p.nome)}</h2>
    <button class="btn s p" data-dnovag="${p.id}">Nova página</button><button class="btn s" data-dnovap="${p.id}">Nova pasta</button>
    <details class="km"><summary aria-label="Mais ações">⋮</summary><div class="kmm"><button data-dren="${p.id}">Renomear</button><button data-ddup="${p.id}">Duplicar</button>${ger ? `<button data-dacc="${p.id}">Compartilhar</button><button class="km-perigo" data-ddel="${p.id}">Excluir pasta</button>` : ''}</div></details></div>
    <div class="sm mut" style="margin:6px 0 14px">${quem}</div>
    <div class="list">${fs.map((f) => `<button class="li" data-dp="${f.id}" style="width:100%;text-align:left;background:none;border:0;cursor:pointer"><div class="tx"><b class="sm">📁 ${esc(f.nome)}</b><div class="sm mut">${filhos(f.id).length} pasta(s) · ${paginas(f.id).length} página(s)${restrita(f) ? ' · 🔒 acesso próprio' : ''}</div></div></button>`).join('')}
    ${gs.map((g) => `<button class="li" data-dg="${g.id}" style="width:100%;text-align:left;background:none;border:0;cursor:pointer"><div class="tx"><b class="sm">▤ ${esc(g.titulo)}</b><div class="sm mut">atualizada ${fdt(new Date(g.atualizado_em).toLocaleString('sv'))}</div></div></button>`).join('')}</div>
    ${!fs.length && !gs.length ? '<div class="empty">Pasta vazia. Crie uma página ou uma pasta.</div>' : ''}`;
}
function acessoTexto(p) {
  const r = regra(p);
  if (!r) return '';
  const nomes = [...r.ver_perfis.map((k) => PERFIS_DOC.find(([x]) => x === k)?.[1]).filter(Boolean), ...r.ver_setores.map((s) => 'setor ' + (SET.find((x) => x.id === s)?.nome || '?')), ...r.ver_incluir.map((i) => PES.find((x) => x.id === i)?.nome).filter(Boolean)];
  return `Acesso: diretoria${nomes.length ? ', ' + esc(nomes.join(', ')) : ''}${r.ver_excluir.length ? ` · sem ${esc(r.ver_excluir.map((i) => PES.find((x) => x.id === i)?.nome).filter(Boolean).join(', '))}` : ''}${p.herda && p.pai_id ? ' · herdado de ' + esc(r.nome) : ''}`;
}
function regra(p) { let r = p; while (r && r.herda && r.pai_id && pasta(r.pai_id)) r = pasta(r.pai_id); return r; }

/* ---------- página aberta ---------- */
async function vistaPagina(id) {
  const [g, a] = await Promise.all([sb.from('doc_paginas').select('*').eq('id', id).maybeSingle(), sb.from('doc_anexos').select('*').eq('pagina_id', id).order('criado_em')]);
  if (!g.data) return '<div class="empty">Página não encontrada.</div>';
  A = a.data || []; const x = g.data;
  const bar = [['b', 'bold', '<b>B</b>'], ['i', 'italic', '<i>I</i>'], ['u', 'underline', '<u>U</u>'], ['h1', 'formatBlock:H1', 'T1'], ['h2', 'formatBlock:H2', 'T2'], ['p', 'formatBlock:P', '¶'],
    ['ul', 'insertUnorderedList', '• Lista'], ['ol', 'insertOrderedList', '1. Lista'], ['q', 'formatBlock:BLOCKQUOTE', '❝'], ['hr', 'insertHorizontalRule', '―'], ['a', 'link', '🔗']];
  return `${trilha(x.pasta_id)}<div class="row" style="gap:8px;align-items:center"><input id="dtit" class="dtit" value="${esc(x.titulo)}" maxlength="160" aria-label="Título">
      <details class="km"><summary aria-label="Mais ações">⋮</summary><div class="kmm"><button data-dgdup="${x.id}">Duplicar página</button><button class="km-perigo" data-dgdel="${x.id}">Excluir página</button></div></details></div>
    <div class="sm mut" id="dst">Atualizada ${fdt(new Date(x.atualizado_em).toLocaleString('sv'))}</div>
    <div class="dbar" role="toolbar" aria-label="Formatação">${bar.map(([k, c, t]) => `<button type="button" data-dcmd="${c}" title="${k}">${t}</button>`).join('')}</div>
    <div class="ded" id="ded" contenteditable="true" data-pg="${x.id}">${limpar(x.conteudo) || '<p><br></p>'}</div>
    <div class="row" style="margin-top:18px;align-items:center"><h3 style="margin:0;flex:1">Anexos</h3><label class="btn s">Anexar arquivos<input type="file" id="danx" multiple hidden></label></div>
    <div id="danexos">${anexosHtml()}</div>`;
}
function anexosHtml() {
  if (!A.length) return '<div class="sm mut" style="margin-top:6px">Nenhum anexo. Dá para anexar PDF, imagem, planilha, áudio…</div>';
  return `<div class="list" style="margin-top:6px">${A.map((a) => `<div class="li" data-anx="${a.id}"><div class="tx" style="min-width:0"><b class="sm" style="overflow-wrap:anywhere">${esc(a.nome)}</b><div class="sm mut">${a.tamanho ? (a.tamanho / 1048576).toFixed(1).replace('.', ',') + ' MB' : ''}</div>
    ${/^audio\//.test(a.tipo || '') ? `<audio controls preload="none" data-aud="${a.id}" style="width:100%;margin-top:6px"></audio>` : /^image\//.test(a.tipo || '') ? `<img data-img="${a.id}" alt="" style="max-width:100%;max-height:220px;margin-top:6px;border-radius:8px">` : ''}</div>
    <button class="btn s" data-dabrir="${a.id}">Abrir</button><button class="btn s" data-dadel="${a.id}">Excluir</button></div>`).join('')}</div>`;
}
async function urlAnexo(a, baixar) {
  const { data, error } = await sb.storage.from('documentos').createSignedUrl(a.arquivo, 3600, baixar ? { download: a.nome } : undefined);
  if (error) { toast('Não foi possível abrir o anexo.'); return null; }
  return data.signedUrl;
}
function carregarMidias() {
  for (const a of A) {
    const au = document.querySelector(`[data-aud="${a.id}"]`), im = document.querySelector(`[data-img="${a.id}"]`);
    if (au || im) urlAnexo(a).then((u) => { if (u) (au || im).src = u; });
  }
}

async function salvarPagina() {
  const ed = $('#ded'); if (!ed) return;
  salvando = true; $('#dst').textContent = 'Salvando…';
  const id = ed.dataset.pg, titulo = ($('#dtit').value.trim() || 'Sem título').slice(0, 160);
  const { error } = await sb.from('doc_paginas').update({ titulo, conteudo: limpar(ed.innerHTML), atualizado_por: EU, atualizado_em: new Date().toISOString() }).eq('id', id);
  salvando = false;
  const st = $('#dst'); if (st) st.textContent = error ? 'Não foi possível salvar: ' + error.message : 'Salvo.';
  const g = G.find((y) => y.id === id); if (g && g.titulo !== titulo) { g.titulo = titulo; const t = document.querySelector(`[data-dg="${id}"] span`); if (t) t.textContent = titulo; }
}
const agendar = () => { clearTimeout(salvarT); const st = $('#dst'); if (st) st.textContent = 'Editando…'; salvarT = setTimeout(salvarPagina, 900); };

export async function paginaDocumentos(ctx) {
  EU = ctx.perfil.id; PF = ctx.perfil.perfil;
  try { await carregar(); } catch (e) { return `<div class="card">Não foi possível carregar os documentos: ${esc(e.message)}</div>`; }
  let sel = UI.sel;
  if (sel && ((sel.t === 'p' && !pasta(sel.id)) || (sel.t === 'g' && !G.some((g) => g.id === sel.id)))) sel = UI.sel = null;
  const corpo = !sel ? `<div class="empty" style="margin-top:40px">Escolha um espaço, pasta ou página à esquerda.</div>`
    : sel.t === 'p' ? vistaPasta(pasta(sel.id)) : await vistaPagina(sel.id);
  if (sel?.t === 'g') setTimeout(carregarMidias, 0);
  return `<div class="top"><div><h1>Documentos</h1><div class="sub">Espaços e pastas com páginas da empresa. Quem tem acesso a uma pasta edita o que está dentro.</div></div></div>
    <div class="dlib">${arvore()}<section class="dcol2">${corpo}</section></div>`;
}

/* ---------- formulários ---------- */
function formNome(titulo, valor, ok) {
  modal(`<h2>${titulo}</h2><form class="form" id="fdnome"><label class="f">Nome<input id="dnm" required maxlength="80" value="${esc(valor || '')}"></label>
    <div class="err" id="dnerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#dnm').focus(); $('#dnm').select();
  $('#fdnome').addEventListener('submit', async (ev) => { ev.preventDefault(); const v = $('#dnm').value.trim(); if (!v) return; const e = await ok(v); if (e) $('#dnerr').textContent = e; });
}
function formAcesso(p, render) {
  const r = p.herda && p.pai_id ? regra(p) : p;
  const ck = (nome, val, on, rot) => `<label class="chip nb" style="cursor:pointer"><input type="checkbox" name="${nome}" value="${val}" ${on ? 'checked' : ''} style="margin:0 6px 0 0">${esc(rot)}</label>`;
  modal(`<h2>Compartilhar · ${esc(p.nome)}</h2><form class="form" id="fdacc">
    ${p.pai_id ? `<label class="ckl"><input type="checkbox" id="dher" ${p.herda ? 'checked' : ''}> Mesmo acesso da pasta de cima (${esc(pasta(p.pai_id)?.nome || '')})</label>` : ''}
    <div id="dacw" ${p.pai_id && p.herda ? 'style="opacity:.5;pointer-events:none"' : ''}>
    <div class="f" style="margin-top:12px"><span>Perfis com acesso <small class="mut">(a diretoria sempre tem)</small></span><div class="chips" style="margin-top:6px">${PERFIS_DOC.map(([k, n]) => ck('dvp', k, r.ver_perfis.includes(k), n)).join('')}</div></div>
    <div class="f" style="margin-top:12px"><span>Setores com acesso</span><div class="chips" style="margin-top:6px">${SET.map((s) => ck('dvs', s.id, r.ver_setores.includes(s.id), s.nome)).join('') || '<span class="sm mut">Nenhum setor cadastrado.</span>'}</div></div>
    <div class="f" style="margin-top:12px"><span>Incluir pessoas</span><div class="chips" style="margin-top:6px;max-height:140px;overflow:auto">${PES.filter((x) => x.perfil !== 'diretoria').map((x) => ck('dvi', x.id, r.ver_incluir.includes(x.id), x.nome)).join('')}</div></div>
    <div class="f" style="margin-top:12px"><span>Tirar o acesso de <small class="mut">(mesmo que o perfil ou o setor tenha)</small></span><div class="chips" style="margin-top:6px;max-height:140px;overflow:auto">${PES.filter((x) => x.perfil !== 'diretoria').map((x) => ck('dve', x.id, r.ver_excluir.includes(x.id), x.nome)).join('')}</div></div></div>
    <p class="sm mut">Quem tem acesso vê e edita tudo dentro da pasta, mas não compartilha nem exclui a pasta inteira. Subpastas seguem este acesso, a não ser que tenham acesso próprio.</p>
    <div class="err" id="dacerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`, true);
  $('#dher')?.addEventListener('change', (e) => { $('#dacw').style.cssText = e.target.checked ? 'opacity:.5;pointer-events:none' : ''; });
  $('#fdacc').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const v = (n) => [...document.querySelectorAll(`[name=${n}]:checked`)].map((x) => x.value);
    const herda = p.pai_id ? $('#dher').checked : false;
    const dados = herda ? { herda: true } : { herda: false, ver_perfis: v('dvp'), ver_setores: v('dvs'), ver_incluir: v('dvi'), ver_excluir: v('dve') };
    const { error } = await sb.from('doc_pastas').update(dados).eq('id', p.id);
    if (error) return ($('#dacerr').textContent = error.message);
    closeM(); toast('Compartilhamento salvo.'); render();
  });
}

export async function acoesDocumentos(e, ctx, render) {
  if (ctx.rota !== 'documentos') return;
  const t = e.target;
  if (e.type === 'input') {
    if (t.id === 'dbusca') { UI.q = t.value; const tr = $('#dtree'); if (tr) tr.innerHTML = UI.q ? busca() : ''; if (!UI.q) render(); return; }
    if (t.id === 'ded' || t.closest?.('#ded') || t.id === 'dtit') return agendar();
    return;
  }
  if (e.type === 'change' && t.id === 'danx') {
    const pg = $('#ded')?.dataset.pg, fs = [...t.files]; if (!pg || !fs.length) return;
    for (const f of fs) {
      if (f.size > 100 * 1024 * 1024) { toast(`${f.name} passa de 100 MB.`); continue; }
      toast(`Enviando ${f.name}…`);
      const arq = `${pg}/${crypto.randomUUID()}-${f.name.normalize('NFD').replace(/[^\w.-]+/g, '_')}`;
      const up = await sb.storage.from('documentos').upload(arq, f, { contentType: f.type || undefined });
      if (up.error) { toast(up.error.message); continue; }
      const { error } = await sb.from('doc_anexos').insert({ pagina_id: pg, arquivo: arq, nome: f.name, tipo: f.type || null, tamanho: f.size });
      if (error) { await sb.storage.from('documentos').remove([arq]); toast(error.message); }
    }
    toast('Anexo(s) adicionado(s).'); return render();
  }
  if (e.type !== 'click') return;
  const b = t.closest('button'); if (!b) return;
  if (b.dataset.dcmd) {
    e.preventDefault(); const [c, v] = b.dataset.dcmd.split(':'); $('#ded')?.focus();
    if (c === 'link') { const u = prompt('Endereço do link (https://…)'); if (u && /^https?:\/\//i.test(u)) document.execCommand('createLink', false, u); }
    else document.execCommand(c, false, v ? `<${v}>` : null);
    return agendar();
  }
  if (b.dataset.dp) {
    if (salvarT) { clearTimeout(salvarT); await salvarPagina(); salvarT = null; }
    const id = b.dataset.dp, ab = new Set(UI.abertos);
    if (UI.sel?.t === 'p' && UI.sel.id === id && ab.has(id)) ab.delete(id); else { ab.add(id); caminho(id).forEach((x) => ab.add(x.id)); }
    UI.abertos = [...ab]; UI.sel = { t: 'p', id }; UI.q = ''; return render();
  }
  if (b.dataset.dg) {
    if (salvarT) { clearTimeout(salvarT); await salvarPagina(); salvarT = null; }
    const g = G.find((x) => x.id === b.dataset.dg); const ab = new Set(UI.abertos); if (g) caminho(g.pasta_id).forEach((x) => ab.add(x.id));
    UI.abertos = [...ab]; UI.sel = { t: 'g', id: b.dataset.dg }; UI.q = ''; return render();
  }
  if (b.id === 'dnovoesp') return formNome('Novo espaço', '', async (nome) => {
    const { data, error } = await sb.from('doc_pastas').insert({ nome, ver_perfis: PF === 'admin' ? ['admin'] : [], criado_por: EU, ordem: filhos(null).length }).select('id').single();
    if (error) return error.message; closeM(); UI.sel = { t: 'p', id: data.id }; UI.abertos = [...UI.abertos, data.id]; toast('Espaço criado. Use Compartilhar para dar acesso.'); render();
  });
  if (b.dataset.dnovap) return formNome('Nova pasta', '', async (nome) => {
    const { data, error } = await sb.from('doc_pastas').insert({ nome, pai_id: b.dataset.dnovap, criado_por: EU, ordem: filhos(b.dataset.dnovap).length }).select('id').single();
    if (error) return error.message; closeM(); UI.sel = { t: 'p', id: data.id }; UI.abertos = [...UI.abertos, b.dataset.dnovap, data.id]; render();
  });
  if (b.dataset.dnovag) {
    const { data, error } = await sb.from('doc_paginas').insert({ pasta_id: b.dataset.dnovag, titulo: 'Sem título', ordem: paginas(b.dataset.dnovag).length }).select('id').single();
    if (error) return toast(error.message);
    UI.sel = { t: 'g', id: data.id }; UI.abertos = [...UI.abertos, b.dataset.dnovag]; await render(); $('#dtit')?.select(); return;
  }
  if (b.dataset.dren) { const p = pasta(b.dataset.dren); return formNome('Renomear', p.nome, async (nome) => { const { error } = await sb.from('doc_pastas').update({ nome }).eq('id', p.id); if (error) return error.message; closeM(); render(); }); }
  if (b.dataset.ddup) { const { data, error } = await sb.rpc('doc_duplicar_pasta', { p_pasta: b.dataset.ddup }); if (error) return toast(error.message); UI.sel = { t: 'p', id: data }; toast('Pasta duplicada.'); return render(); }
  if (b.dataset.dacc) return formAcesso(pasta(b.dataset.dacc), render);
  if (b.dataset.ddel) {
    const p = pasta(b.dataset.ddel); if (!confirm(`Excluir "${p.nome}" com todas as subpastas, páginas e anexos? Não dá para desfazer.`)) return;
    const { error } = await sb.from('doc_pastas').delete().eq('id', p.id); if (error) return toast(error.message);
    UI.sel = p.pai_id ? { t: 'p', id: p.pai_id } : null; toast('Pasta excluída.'); return render();
  }
  if (b.dataset.dgdup) {
    await salvarPagina();
    const { data: o } = await sb.from('doc_paginas').select('*').eq('id', b.dataset.dgdup).single();
    const { data, error } = await sb.from('doc_paginas').insert({ pasta_id: o.pasta_id, titulo: o.titulo + ' (cópia)', conteudo: o.conteudo, ordem: o.ordem + 1 }).select('id').single();
    if (error) return toast(error.message);
    if (A.length) await sb.from('doc_anexos').insert(A.map((a) => ({ pagina_id: data.id, arquivo: a.arquivo, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho })));
    UI.sel = { t: 'g', id: data.id }; toast('Página duplicada.'); return render();
  }
  if (b.dataset.dgdel) {
    const g = G.find((x) => x.id === b.dataset.dgdel); if (!confirm(`Excluir a página "${g?.titulo || ''}"?`)) return;
    clearTimeout(salvarT); salvarT = null;
    const arqs = A.map((a) => a.arquivo);
    const { error } = await sb.from('doc_paginas').delete().eq('id', b.dataset.dgdel); if (error) return toast(error.message);
    for (const f of arqs) { const { data: uso } = await sb.rpc('doc_arquivo_em_uso', { p_arquivo: f }); if (!uso) await sb.storage.from('documentos').remove([f]); }
    UI.sel = g ? { t: 'p', id: g.pasta_id } : null; toast('Página excluída.'); return render();
  }
  if (b.dataset.dabrir) { const a = A.find((x) => x.id === b.dataset.dabrir); const u = a && await urlAnexo(a, !/^(image|audio)\/|pdf/.test(a.tipo || '')); if (u) window.open(u, '_blank', 'noopener'); return; }
  if (b.dataset.dadel) {
    const a = A.find((x) => x.id === b.dataset.dadel); if (!a || !confirm(`Excluir o anexo ${a.nome}?`)) return;
    const { error } = await sb.from('doc_anexos').delete().eq('id', a.id); if (error) return toast(error.message);
    const { data: uso } = await sb.rpc('doc_arquivo_em_uso', { p_arquivo: a.arquivo }); if (!uso) await sb.storage.from('documentos').remove([a.arquivo]);
    A = A.filter((x) => x.id !== a.id); $('#danexos').innerHTML = anexosHtml(); carregarMidias(); return;
  }
}
