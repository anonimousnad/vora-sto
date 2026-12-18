/* Tarefas: quadro simples em três colunas (A fazer · Fazendo · Feito), com prazo e checklist.
   - Agentes: o head cria para a própria equipe e o STO para qualquer agente; o agente move e marca o checklist.
   - STO e heads: a diretoria cria; quem recebeu move e marca o checklist.
   - A diretoria acompanha as tarefas dos agentes (só leitura).
   - Tarefa que se repete (diária, semanal ou mensal) é um modelo: fica na lista "Repetem" e, a cada dia que bate
     com a regra, o banco cria a tarefa do dia (prazo = o dia, checklist desmarcado). */
import { sb } from '../sb.js';
import { $, esc, fdy, today, toast, modal, closeM, lembrar } from '../ui.js';

const COLS = [['afazer', 'A fazer'], ['fazendo', 'Fazendo'], ['feito', 'Feito']];
const UI = lembrar('tarefas', { aba: null, ag: '', eq: '', para: '' }, ['aba', 'ag', 'eq', 'para']);
let T = [], AGS = [], EQS = [], CONTAS = [], MODO = null;
const SEM = [[1, 'Seg'], [2, 'Ter'], [3, 'Qua'], [4, 'Qui'], [5, 'Sex'], [6, 'Sáb'], [7, 'Dom']];
const REP = { diaria: 'Diária', semanal: 'Semanal', mensal: 'Mensal' };
function regraTxt(r) {
  if (!r) return '';
  const d = [...(r.dias || [])].map(Number).sort((a, b) => a - b);
  if (r.tipo === 'mensal') return `Mensal · dia${d.length > 1 ? 's' : ''} ${d.join(', ')}`;
  const nomes = d.map((x) => SEM.find(([k]) => k === x)?.[1]).join(', ');
  if (r.tipo === 'diaria') return d.join() === '1,2,3,4,5,6,7' ? 'Todo dia' : d.join() === '1,2,3,4,5,6' ? 'Diária · seg a sáb' : d.join() === '1,2,3,4,5' ? 'Diária · seg a sex' : `Diária · ${nomes}`;
  return `Semanal · ${nomes}`;
}
const isoDow = (iso) => { const g = new Date(iso + 'T12:00:00').getDay(); return g === 0 ? 7 : g; };

/* o que cada perfil vê em cada aba */
function abasDe(pf) {
  if (pf === 'agente') return [['minhas', 'Minhas tarefas']];
  if (pf === 'lider' || pf === 'closer') return [['agentes', 'Equipe'], ['minhas', 'Minhas tarefas']];
  if (pf === 'admin') return [['agentes', 'Agentes'], ['minhas', 'Minhas tarefas']];
  if (pf === 'diretoria') return [['agentes', 'Agentes'], ['gestao', 'STO e heads'], ['minhas', 'Minhas tarefas']];
  return [['minhas', 'Minhas tarefas']];                                    // closer, financeiro, suporte
}

export async function paginaTarefas(ctx) {
  const pf = ctx.perfil.perfil, eu = ctx.perfil.id;
  const abas = abasDe(pf); if (!abas.some(([k]) => k === UI.aba)) UI.aba = abas[0][0];
  await sb.rpc('tarefas_gerar').then(() => {}, () => {});   // cria as tarefas do dia que ainda não nasceram
  const [tr, ag, eq, ct] = await Promise.all([
    sb.from('tarefas').select('*').order('prazo', { nullsFirst: false }).order('criado_em'),
    pf === 'agente' ? Promise.resolve({ data: [] }) : sb.from('agentes').select('id, nome, equipe_id').eq('papel', 'agente').eq('ativo', true).order('nome'),
    sb.from('equipes').select('id, nome').order('ordem'),
    pf === 'diretoria' ? sb.rpc('contas_sto_head') : Promise.resolve({ data: [] }),
  ]);
  if (tr.error) return `<div class="card">Não foi possível carregar as tarefas: ${esc(tr.error.message)}</div>`;
  T = tr.data || []; EQS = eq.data || []; CONTAS = ct.data || [];
  const meuEq = pf === 'lider' ? ctx.equipeLider : pf === 'closer' ? ctx.escopo : null;
  AGS = (ag.data || []).filter((a) => !meuEq || a.equipe_id === meuEq);
  const hoje = today();

  // modo da aba: quem cria, quem só move, quem só olha
  MODO = UI.aba === 'minhas' ? { lista: T.filter((t) => (pf === 'agente' ? t.agente_id : t.para_perfil === eu)), cria: true, proprio: { eu, agente: pf === 'agente' ? ctx.perfil.agente_id : null }, move: true, rpc: true, quem: null }
    : UI.aba === 'gestao' ? { lista: T.filter((t) => t.para_perfil), cria: true, move: true, rpc: false, quem: 'conta' }
    : { lista: T.filter((t) => t.agente_id), cria: pf !== 'diretoria', move: pf !== 'diretoria', rpc: false, quem: 'agente' };
  const nomeDe = (t) => (t.agente_id ? AGS.find((a) => a.id === t.agente_id)?.nome : CONTAS.find((c) => c.id === t.para_perfil)?.nome) || '';
  const eqDeAg = (id) => AGS.find((a) => a.id === id)?.equipe_id;
  const MODELOS = MODO.lista.filter((t) => t.recorrencia);
  MODO.lista = MODO.lista.filter((t) => !t.recorrencia);
  let vis = MODO.lista;
  if (MODO.quem === 'agente') vis = vis.filter((t) => (!UI.ag || t.agente_id === UI.ag) && (!UI.eq || eqDeAg(t.agente_id) === UI.eq));
  if (MODO.quem === 'conta' && UI.para) vis = vis.filter((t) => t.para_perfil === UI.para);

  const card = (t) => {
    const it = t.checklist || [], feitos = it.filter((x) => x.ok).length;
    const venc = t.prazo && t.status !== 'feito' && t.prazo < hoje, hojeP = t.prazo === hoje && t.status !== 'feito';
    const i = COLS.findIndex(([k]) => k === t.status);
    return `<div class="tk ${venc ? 'venc' : ''}" data-tk="${t.id}"${MODO.move ? ' draggable="true"' : ''}>
      <button class="tkt" data-tabrir="${t.id}">${esc(t.titulo)}</button>
      ${MODO.quem ? `<div class="sm mut">${esc(nomeDe(t))}</div>` : ''}
      <div class="tkm">${t.prazo ? `<span class="tag ${venc ? 'co' : hojeP ? 'yl' : 'ln'}">${venc ? 'Venceu ' : hojeP ? 'Hoje · ' : 'Até '}${fdy(t.prazo)}</span>` : ''}${t.modelo_id ? '<span class="tag ln" title="Tarefa que se repete">↻ repete</span>' : ''}${it.length ? `<span class="sm mut" data-tcont>${feitos}/${it.length} itens</span>` : ''}</div>
      ${it.length && t.status !== 'feito' ? `<div class="tcl tclc">${it.map((x, k) => `<label><input type="checkbox" data-tchk="${t.id}|${k}" ${x.ok ? 'checked' : ''} ${MODO.move ? '' : 'disabled'}><span>${esc(x.t)}</span></label>`).join('')}</div>` : ''}
      ${MODO.move ? `<div class="tka">${i > 0 ? `<button class="lgh" data-tmov="${t.id}|${COLS[i - 1][0]}">‹ ${COLS[i - 1][1]}</button>` : '<span></span>'}${i < 2 ? `<button class="lgh" data-tmov="${t.id}|${COLS[i + 1][0]}">${COLS[i + 1][1]} ›</button>` : ''}</div>` : ''}
    </div>`;
  };

  // acompanhamento por agente (abas de agentes)
  let acomp = '';
  if (MODO.quem === 'agente' && MODO.lista.length) {
    const por = {};
    for (const t of MODO.lista) { if (UI.eq && eqDeAg(t.agente_id) !== UI.eq) continue; const x = (por[t.agente_id] ||= { af: 0, fz: 0, ft: 0, vc: 0 }); x[{ afazer: 'af', fazendo: 'fz', feito: 'ft' }[t.status]]++; if (t.prazo && t.status !== 'feito' && t.prazo < hoje) x.vc++; }
    const linhas = Object.entries(por).map(([id, x]) => ({ id, nome: AGS.find((a) => a.id === id)?.nome || '', ...x })).sort((a, b) => b.vc - a.vc || (b.af + b.fz) - (a.af + a.fz));
    acomp = `<div class="card mb"><h2>Acompanhamento</h2><div class="scroll"><table class="t"><thead><tr><th>Agente</th><th class="r">A fazer</th><th class="r">Fazendo</th><th class="r">Feito</th><th class="r">Vencidas</th></tr></thead><tbody>
      ${linhas.map((l) => `<tr class="${UI.ag === l.id ? 'sel' : ''}"><td><button class="lgh" data-tfag="${l.id}" style="padding:0;color:var(--ink);font-weight:600">${esc(l.nome)}</button></td><td class="r">${l.af}</td><td class="r">${l.fz}</td><td class="r">${l.ft}</td><td class="r">${l.vc ? `<span class="tag co">${l.vc}</span>` : '0'}</td></tr>`).join('')}</tbody></table></div></div>`;
  }

  const filtros = MODO.quem === 'agente'
    ? `${pf !== 'lider' && !(pf === 'closer' && ctx.escopo) ? `<select id="teq" aria-label="Equipe"><option value="">Todas as equipes</option>${EQS.map((e) => `<option value="${e.id}" ${UI.eq === e.id ? 'selected' : ''}>${esc(e.nome)}</option>`).join('')}</select>` : ''}
       <select id="tag" aria-label="Agente"><option value="">Todos os agentes</option>${AGS.filter((a) => !UI.eq || a.equipe_id === UI.eq).map((a) => `<option value="${a.id}" ${UI.ag === a.id ? 'selected' : ''}>${esc(a.nome)}</option>`).join('')}</select>`
    : MODO.quem === 'conta' ? `<select id="tpara" aria-label="Para"><option value="">Todos</option>${CONTAS.map((c) => `<option value="${c.id}" ${UI.para === c.id ? 'selected' : ''}>${esc(c.nome)} · ${c.perfil === 'admin' ? 'STO' : 'head' + (c.equipe ? ' · ' + esc(c.equipe) : '')}</option>`).join('')}</select>` : '';
  const abasH = abas.length > 1 ? `<div class="tabs">${abas.map(([k, n]) => { const q = k === 'minhas' ? T.filter((t) => (pf === 'agente' ? t.agente_id : t.para_perfil === eu) && t.status !== 'feito' && !t.recorrencia).length : 0; return `<button data-taba="${k}" class="${UI.aba === k ? 'on' : ''}">${n}${q ? ` · ${q}` : ''}</button>`; }).join('')}</div>` : '';
  const podeMod = (t) => MODO.cria && (!MODO.proprio || t.criado_por === MODO.proprio.eu);
  const repetem = MODELOS.length ? `<div class="card mb"><h2>Repetem</h2><div class="trep">${MODELOS.map((t) => { const pz = !!t.recorrencia.pausada;
    return `<div class="trepl ${pz ? 'pz' : ''}"><button class="tkt" data-tabrir="${t.id}">${esc(t.titulo)}</button>${MODO.quem ? `<span class="sm mut">${esc(nomeDe(t))}</span>` : ''}<span class="tag ${pz ? 'ln' : 'ok'}">↻ ${esc(regraTxt(t.recorrencia))}${pz ? ' · pausada' : ''}</span><span class="sp"></span>
      ${podeMod(t) ? `<button class="lgh" data-tpausa="${t.id}">${pz ? 'Retomar' : 'Pausar'}</button><button class="lgh" data-tedit="${t.id}">Editar</button>` : ''}</div>`; }).join('')}</div></div>` : '';
  const quadro = `<div class="kb">${COLS.map(([k, n]) => { const l = vis.filter((t) => t.status === k); return `<section class="kbc" data-kcol="${k}"><div class="kbh"><b>${n}</b><span>${l.length}</span></div>${l.map(card).join('') || '<div class="kbv">Nada aqui.</div>'}</section>`; }).join('')}</div>`;
  const sub = UI.aba === 'minhas' ? 'As que passaram para você e as que você criou para si. Mova o card conforme for fazendo e marque o checklist.'
    : UI.aba === 'gestao' ? 'Tarefas que a diretoria passa para o STO e os heads.' : pf === 'diretoria' ? 'Tarefas que os heads e o STO passaram para os agentes.' : 'Tarefas com prazo e checklist para os agentes.';
  return `<div class="top"><div><h1>${abas.length === 1 ? 'Minhas tarefas' : 'Tarefas'}</h1><div class="sub">${sub}</div></div><div class="ctrls">${filtros}${MODO.cria ? '<button class="btn p" id="tnova">Nova tarefa</button>' : ''}</div></div>${abasH}${acomp}${repetem}${quadro}`;
}

function abrir(id) {
  const t = T.find((x) => x.id === id); if (!t) return;
  const it = t.checklist || [];
  const quem = t.agente_id ? AGS.find((a) => a.id === t.agente_id)?.nome : CONTAS.find((c) => c.id === t.para_perfil)?.nome;
  modal(`<h2>${esc(t.titulo)}</h2>
    <p class="sm mut" style="margin-top:0">${MODO.quem && quem ? esc(quem) + ' · ' : ''}${t.recorrencia ? '↻ ' + esc(regraTxt(t.recorrencia)) + (t.recorrencia.pausada ? ' · pausada' : '') + ' · a tarefa nasce no dia, com o checklist desmarcado' : `${t.prazo ? 'Prazo ' + fdy(t.prazo) : 'Sem prazo'} · ${COLS.find(([k]) => k === t.status)[1]}${t.modelo_id ? ' · ↻ repete' : ''}`}</p>
    ${t.descricao ? `<p style="white-space:pre-wrap">${esc(t.descricao)}</p>` : ''}
    ${it.length ? `<div class="lbl" style="margin:14px 0 6px">Checklist</div><div class="tcl">${it.map((x, i) => `<label><input type="checkbox" data-tchk="${t.id}|${i}" ${x.ok ? 'checked' : ''} ${MODO.move && !t.recorrencia ? '' : 'disabled'}> <span>${esc(x.t)}</span></label>`).join('')}</div>` : ''}
    ${MODO.proprio && t.criado_por !== MODO.proprio.eu ? '<p class="sm mut">Tarefa atribuída a você.</p>' : ''}
    <div class="foot">${MODO.cria && (!MODO.proprio || t.criado_por === MODO.proprio.eu) ? `<button class="btn" data-tdel="${t.id}">Excluir</button><button class="btn" data-tedit="${t.id}">Editar</button>` : ''}<button class="btn p" data-close>Fechar</button></div>`);
}

function form(render, t) {
  const it = t?.checklist || [], conta = MODO.quem === 'conta', proprio = MODO.proprio;
  const opts = conta ? CONTAS.map((c) => [c.id, `${c.nome} · ${c.perfil === 'admin' ? 'STO' : 'head' + (c.equipe ? ' · ' + c.equipe : '')}`]) : AGS.map((a) => [a.id, a.nome]);
  const atual = t ? (t.agente_id || t.para_perfil) : conta ? UI.para : UI.ag;
  const hoje = today(), r0 = t?.recorrencia, instancia = !!t?.modelo_id;
  const rep0 = r0 ? r0.tipo : 'uma';
  const diasDe = (tipo) => (r0 && r0.tipo === tipo ? r0.dias.map(Number) : tipo === 'diaria' ? [1, 2, 3, 4, 5, 6] : tipo === 'semanal' ? [isoDow(hoje)] : [+hoje.slice(8, 10)]);
  const chips = (tipo, itens) => `<div class="tdias" data-rep="${tipo}" ${rep0 === tipo ? '' : 'hidden'}>${itens.map(([v, n]) => `<button type="button" class="tdia ${diasDe(tipo).includes(v) ? 'on' : ''}" data-tdia="${v}">${n}</button>`).join('')}</div>`;
  const linhaCl = (x) => `<div class="clrow"><input type="checkbox" ${x?.ok ? 'checked' : ''} ${t?.recorrencia ? 'disabled' : ''} aria-label="Feito"><input class="clt" maxlength="200" value="${esc(x?.t || '')}" placeholder="Item do checklist"><button type="button" class="clx" data-clx title="Tirar item">×</button></div>`;
  modal(`<h2>${t ? 'Editar tarefa' : proprio ? 'Nova tarefa para mim' : 'Nova tarefa'}</h2><form class="form" id="ftar">
${proprio ? '' : `    <label class="f">${conta ? 'Para' : 'Agente'}<select id="tfag" required ${t ? 'disabled' : ''}><option value="">Selecione</option>${opts.map(([id, n]) => `<option value="${id}" ${atual === id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`}
    <label class="f">Título<input id="tftit" maxlength="140" required value="${esc(t?.titulo || '')}" placeholder="${conta ? 'Ex.: Enviar o relatório do mês' : 'Ex.: Ouvir 3 ligações de fechamento'}"></label>
    <div class="f fcol"><span>Prazo</span>
      ${instancia ? '' : `<div class="seg" id="tfrep">${[['uma', 'Uma vez'], ['diaria', 'Diária'], ['semanal', 'Semanal'], ['mensal', 'Mensal']].map(([k, n]) => `<button type="button" data-trep="${k}" class="${rep0 === k ? 'on' : ''}">${n}</button>`).join('')}</div>`}
      <div data-rep="uma" ${rep0 === 'uma' ? '' : 'hidden'} style="margin-top:8px"><input type="date" id="tfpr" value="${t?.prazo || ''}"></div>
      ${instancia ? '' : `${chips('diaria', SEM)}${chips('semanal', SEM)}${chips('mensal', Array.from({ length: 31 }, (_, k) => [k + 1, String(k + 1)]))}
      <small class="mut" id="tfrepx">${rep0 === 'uma' ? '' : explicaRep(rep0)}</small>`}
      ${instancia ? '<small class="mut">Esta é a tarefa de um dia de uma tarefa que se repete. Para mudar a repetição, edite o modelo em "Repetem".</small>' : ''}</div>
    <label class="f">Descrição (opcional)<textarea id="tfdes" rows="3">${esc(t?.descricao || '')}</textarea></label>
    <div class="f fcol"><span>Checklist (opcional)</span><div class="cl" id="tfcl">${(it.length ? it : []).map(linhaCl).join('')}</div>
      <button type="button" class="btn s" id="tfcladd" style="align-self:flex-start;margin-top:6px">+ Adicionar item</button></div>
    <div class="err" id="tferr"></div><div class="foot">${t && t.recorrencia ? `<button type="button" class="btn" data-tdel="${t.id}" style="margin-right:auto">Excluir</button>` : ''}<button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  const f = $('#ftar'), cl = $('#tfcl');
  const addItem = (depois, foco = true) => { const d = document.createElement('div'); d.innerHTML = linhaCl(null); const row = d.firstElementChild; if (depois) depois.after(row); else cl.appendChild(row); if (foco) row.querySelector('.clt').focus(); };
  if (!it.length) addItem(null, false);
  $('#tftit').focus();
  f.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'tfcladd') return addItem();
    if (b.dataset.clx !== undefined) { const row = b.closest('.clrow'); if (cl.children.length > 1) row.remove(); else row.querySelector('.clt').value = ''; return; }
    if (b.dataset.trep) {
      f.querySelectorAll('[data-trep]').forEach((x) => x.classList.toggle('on', x === b));
      f.querySelectorAll('[data-rep]').forEach((x) => { x.hidden = x.dataset.rep !== b.dataset.trep; });
      $('#tfrepx').textContent = b.dataset.trep === 'uma' ? '' : explicaRep(b.dataset.trep); return;
    }
    if (b.dataset.tdia) return b.classList.toggle('on');
  });
  cl.addEventListener('keydown', (e) => {
    if (!e.target.classList.contains('clt')) return;
    if (e.key === 'Enter') { e.preventDefault(); addItem(e.target.closest('.clrow')); }
    if (e.key === 'Backspace' && !e.target.value && cl.children.length > 1) { e.preventDefault(); const row = e.target.closest('.clrow'), ant = row.previousElementSibling || row.nextElementSibling; row.remove(); ant?.querySelector('.clt').focus(); }
  });
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault(); const err = $('#tferr');
    const dest = t ? (t.agente_id || t.para_perfil) : proprio ? (proprio.agente || proprio.eu) : $('#tfag').value, tit = $('#tftit').value.trim();
    if (!dest) return (err.textContent = conta ? 'Escolha para quem é a tarefa.' : 'Escolha o agente.');
    if (!tit) return (err.textContent = 'Dê um título.');
    const rep = instancia ? 'uma' : f.querySelector('[data-trep].on')?.dataset.trep || 'uma';
    let recorrencia = null;
    if (rep !== 'uma') {
      const dias = [...f.querySelectorAll(`[data-rep="${rep}"] .tdia.on`)].map((x) => +x.dataset.tdia);
      if (!dias.length) return (err.textContent = rep === 'mensal' ? 'Escolha pelo menos um dia do mês.' : 'Escolha pelo menos um dia da semana.');
      recorrencia = { tipo: rep, dias, pausada: !!r0?.pausada };
    }
    const checklist = [...cl.querySelectorAll('.clrow')].map((row) => ({ t: row.querySelector('.clt').value.trim(), ok: rep === 'uma' && row.querySelector('input[type=checkbox]').checked })).filter((x) => x.t);
    const dados = { titulo: tit, prazo: rep === 'uma' ? $('#tfpr').value || null : null, descricao: $('#tfdes').value.trim() || null, checklist, recorrencia, atualizado_em: new Date().toISOString() };
    if (t && !instancia && !!t.recorrencia !== !!recorrencia) return (err.textContent = t.recorrencia ? 'Esta tarefa se repete. Para ter uma tarefa de uma vez, crie uma nova.' : 'Para fazer esta tarefa se repetir, crie uma nova tarefa com a repetição.');
    const r = t ? await sb.from('tarefas').update(dados).eq('id', t.id) : await sb.from('tarefas').insert({ ...dados, ...(proprio ? (proprio.agente ? { agente_id: proprio.agente } : { para_perfil: proprio.eu }) : conta ? { para_perfil: dest } : { agente_id: dest }) });
    if (r.error) return (err.textContent = r.error.message);
    if (recorrencia) await sb.rpc('tarefas_gerar').then(() => {}, () => {});
    closeM(); toast(t ? 'Tarefa atualizada.' : recorrencia ? `Tarefa criada: ${regraTxt(recorrencia).toLowerCase()}.` : 'Tarefa criada.'); render();
  });
}
const explicaRep = (k) => k === 'diaria' ? 'Escolha os dias da semana em que a tarefa aparece.' : k === 'semanal' ? 'Escolha o dia (ou os dias) da semana.' : 'Escolha os dias do mês (o 31 vira o último dia nos meses menores).';

async function mover(id, status, render) {
  const r = MODO.rpc
    ? await sb.rpc('atualiza_minha_tarefa', { p_id: id, p_status: status })
    : await sb.from('tarefas').update({ status, atualizado_em: new Date().toISOString(), concluida_em: status === 'feito' ? new Date().toISOString() : null }).eq('id', id);
  if (r.error) return toast(r.error.message);
  render();
}
async function marcar(id, i, ok) {
  const t = T.find((x) => x.id === id); if (!t) return;
  let r;
  if (MODO.rpc) r = await sb.rpc('atualiza_minha_tarefa', { p_id: id, p_item: i, p_ok: ok });
  else { const cl = (t.checklist || []).map((x, k) => (k === i ? { ...x, ok } : x)); r = await sb.from('tarefas').update({ checklist: cl, atualizado_em: new Date().toISOString() }).eq('id', id); }
  if (r.error) return toast(r.error.message);
  t.checklist = (t.checklist || []).map((x, k) => (k === i ? { ...x, ok } : x));
  const tk = document.querySelector(`[data-tk="${id}"] [data-tcont]`); if (tk) tk.textContent = `${t.checklist.filter((x) => x.ok).length}/${t.checklist.length} itens`;
  document.querySelectorAll(`[data-tchk="${id}|${i}"]`).forEach((x) => { x.checked = ok; });
}

export async function acoesTarefas(e, ctx, render) {
  if (ctx.rota !== 'tarefas') return;
  const t = e.target;
  if (e.type === 'change') {
    if (t.id === 'tag') { UI.ag = t.value; return render(); }
    if (t.id === 'teq') { UI.eq = t.value; UI.ag = ''; return render(); }
    if (t.id === 'tpara') { UI.para = t.value; return render(); }
    if (t.dataset.tchk) { const [id, i] = t.dataset.tchk.split('|'); return marcar(id, +i, t.checked); }
    return;
  }
  if (e.type !== 'click') return;
  const b = t.closest('button'); if (!b) return;
  if (b.dataset.taba) { UI.aba = b.dataset.taba; return render(); }
  if (b.dataset.tfag) { UI.ag = UI.ag === b.dataset.tfag ? '' : b.dataset.tfag; return render(); }
  if (b.id === 'tnova') return form(render);
  if (b.dataset.tabrir) return abrir(b.dataset.tabrir);
  if (b.dataset.tmov) { const [id, s] = b.dataset.tmov.split('|'); return mover(id, s, render); }
  if (b.dataset.tedit) { closeM(); return form(render, T.find((x) => x.id === b.dataset.tedit)); }
  if (b.dataset.tpausa) {
    const m = T.find((x) => x.id === b.dataset.tpausa); if (!m) return;
    const { error } = await sb.from('tarefas').update({ recorrencia: { ...m.recorrencia, pausada: !m.recorrencia.pausada }, atualizado_em: new Date().toISOString() }).eq('id', m.id);
    if (error) return toast(error.message);
    toast(m.recorrencia.pausada ? 'Repetição retomada.' : 'Repetição pausada: não nascem novas tarefas até você retomar.'); return render();
  }
  if (b.dataset.tdel) {
    const md = T.find((x) => x.id === b.dataset.tdel)?.recorrencia;
    if (!confirm(md ? 'Excluir esta tarefa que se repete? Param de nascer novas; as que já foram criadas continuam no quadro.' : 'Excluir esta tarefa?')) return;
    const { error } = await sb.from('tarefas').delete().eq('id', b.dataset.tdel); if (error) return toast(error.message);
    closeM(); toast('Tarefa excluída.'); render();
  }
}

/* arrastar o card com o mouse de uma coluna para outra */
let arrastando = null;
export function ativarArrasto(render) {
  if (window.__kbArrasto) return; window.__kbArrasto = true;
  document.addEventListener('dragstart', (e) => {
    const c = e.target.closest?.('.tk[draggable="true"]'); if (!c) return;
    arrastando = c.dataset.tk; c.classList.add('arr'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', arrastando);
  });
  document.addEventListener('dragend', (e) => { e.target.closest?.('.tk')?.classList.remove('arr'); document.querySelectorAll('.kbc.alvo').forEach((x) => x.classList.remove('alvo')); arrastando = null; });
  document.addEventListener('dragover', (e) => {
    const col = arrastando && e.target.closest?.('.kbc[data-kcol]'); if (!col) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    document.querySelectorAll('.kbc.alvo').forEach((x) => x !== col && x.classList.remove('alvo')); col.classList.add('alvo');
  });
  document.addEventListener('drop', (e) => {
    const col = arrastando && e.target.closest?.('.kbc[data-kcol]'); if (!col) return;
    e.preventDefault(); col.classList.remove('alvo');
    const id = arrastando; arrastando = null;
    const t = (MODO.lista || []).find((x) => x.id === id);
    if (t && t.status !== col.dataset.kcol) mover(id, col.dataset.kcol, render);
  });
}
