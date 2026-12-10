/* Tarefas: quadro simples em três colunas (A fazer · Fazendo · Feito), com prazo e checklist.
   - Agentes: o head cria para a própria equipe e o STO para qualquer agente; o agente move e marca o checklist.
   - STO e heads: a diretoria cria; quem recebeu move e marca o checklist.
   - A diretoria acompanha as tarefas dos agentes (só leitura). */
import { sb } from '../sb.js';
import { $, esc, fdy, today, toast, modal, closeM, lembrar } from '../ui.js';

const COLS = [['afazer', 'A fazer'], ['fazendo', 'Fazendo'], ['feito', 'Feito']];
const UI = lembrar('tarefas', { aba: null, ag: '', eq: '', para: '' }, ['aba', 'ag', 'eq', 'para']);
let T = [], AGS = [], EQS = [], CONTAS = [], MODO = null;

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
      <div class="tkm">${t.prazo ? `<span class="tag ${venc ? 'co' : hojeP ? 'yl' : 'ln'}">${venc ? 'Venceu ' : hojeP ? 'Hoje · ' : 'Até '}${fdy(t.prazo)}</span>` : ''}${it.length ? `<span class="sm mut">☑ ${feitos}/${it.length}</span>` : ''}</div>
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
  const abasH = abas.length > 1 ? `<div class="tabs">${abas.map(([k, n]) => { const q = k === 'minhas' ? T.filter((t) => (pf === 'agente' ? t.agente_id : t.para_perfil === eu) && t.status !== 'feito').length : 0; return `<button data-taba="${k}" class="${UI.aba === k ? 'on' : ''}">${n}${q ? ` · ${q}` : ''}</button>`; }).join('')}</div>` : '';
  const quadro = `<div class="kb">${COLS.map(([k, n]) => { const l = vis.filter((t) => t.status === k); return `<section class="kbc" data-kcol="${k}"><div class="kbh"><b>${n}</b><span>${l.length}</span></div>${l.map(card).join('') || '<div class="kbv">Nada aqui.</div>'}</section>`; }).join('')}</div>`;
  const sub = UI.aba === 'minhas' ? 'As que passaram para você e as que você criou para si. Mova o card conforme for fazendo e marque o checklist.'
    : UI.aba === 'gestao' ? 'Tarefas que a diretoria passa para o STO e os heads.' : pf === 'diretoria' ? 'Tarefas que os heads e o STO passaram para os agentes.' : 'Tarefas com prazo e checklist para os agentes.';
  return `<div class="top"><div><h1>${abas.length === 1 ? 'Minhas tarefas' : 'Tarefas'}</h1><div class="sub">${sub}</div></div><div class="ctrls">${filtros}${MODO.cria ? '<button class="btn p" id="tnova">Nova tarefa</button>' : ''}</div></div>${abasH}${acomp}${quadro}`;
}

function abrir(id) {
  const t = T.find((x) => x.id === id); if (!t) return;
  const it = t.checklist || [];
  const quem = t.agente_id ? AGS.find((a) => a.id === t.agente_id)?.nome : CONTAS.find((c) => c.id === t.para_perfil)?.nome;
  modal(`<h2>${esc(t.titulo)}</h2>
    <p class="sm mut" style="margin-top:0">${MODO.quem && quem ? esc(quem) + ' · ' : ''}${t.prazo ? 'Prazo ' + fdy(t.prazo) : 'Sem prazo'} · ${COLS.find(([k]) => k === t.status)[1]}</p>
    ${t.descricao ? `<p style="white-space:pre-wrap">${esc(t.descricao)}</p>` : ''}
    ${it.length ? `<div class="lbl" style="margin:14px 0 6px">Checklist</div><div class="tcl">${it.map((x, i) => `<label><input type="checkbox" data-tchk="${t.id}|${i}" ${x.ok ? 'checked' : ''} ${MODO.move ? '' : 'disabled'}> <span>${esc(x.t)}</span></label>`).join('')}</div>` : ''}
    ${MODO.proprio && t.criado_por !== MODO.proprio.eu ? '<p class="sm mut">Tarefa atribuída a você.</p>' : ''}
    <div class="foot">${MODO.cria && (!MODO.proprio || t.criado_por === MODO.proprio.eu) ? `<button class="btn" data-tdel="${t.id}">Excluir</button><button class="btn" data-tedit="${t.id}">Editar</button>` : ''}<button class="btn p" data-close>Fechar</button></div>`);
}

function form(render, t) {
  const it = t?.checklist || [], conta = MODO.quem === 'conta', proprio = MODO.proprio;
  const opts = conta ? CONTAS.map((c) => [c.id, `${c.nome} · ${c.perfil === 'admin' ? 'STO' : 'head' + (c.equipe ? ' · ' + c.equipe : '')}`]) : AGS.map((a) => [a.id, a.nome]);
  const atual = t ? (t.agente_id || t.para_perfil) : conta ? UI.para : UI.ag;
  modal(`<h2>${t ? 'Editar tarefa' : proprio ? 'Nova tarefa para mim' : 'Nova tarefa'}</h2><form class="form" id="ftar">
${proprio ? '' : `    <label class="f">${conta ? 'Para' : 'Agente'}<select id="tfag" required ${t ? 'disabled' : ''}><option value="">Selecione</option>${opts.map(([id, n]) => `<option value="${id}" ${atual === id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`}
    <label class="f">Título<input id="tftit" maxlength="140" required value="${esc(t?.titulo || '')}" placeholder="${conta ? 'Ex.: Enviar o relatório do mês' : 'Ex.: Ouvir 3 ligações de fechamento'}"></label>
    <div class="fr"><label class="f">Prazo<input type="date" id="tfpr" value="${t?.prazo || ''}"></label><span></span></div>
    <label class="f">Descrição (opcional)<textarea id="tfdes" rows="3">${esc(t?.descricao || '')}</textarea></label>
    <label class="f">Checklist (opcional, um item por linha)<textarea id="tfcl" rows="4">${esc(it.map((x) => x.t).join('\n'))}</textarea></label>
    <div class="err" id="tferr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#tftit').focus();
  $('#ftar').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const err = $('#tferr');
    const dest = t ? (t.agente_id || t.para_perfil) : proprio ? (proprio.agente || proprio.eu) : $('#tfag').value, tit = $('#tftit').value.trim();
    if (!dest) return (err.textContent = conta ? 'Escolha para quem é a tarefa.' : 'Escolha o agente.');
    if (!tit) return (err.textContent = 'Dê um título.');
    const antes = Object.fromEntries(it.map((x) => [x.t, x.ok]));
    const checklist = $('#tfcl').value.split('\n').map((x) => x.trim()).filter(Boolean).map((x) => ({ t: x, ok: !!antes[x] }));
    const dados = { titulo: tit, prazo: $('#tfpr').value || null, descricao: $('#tfdes').value.trim() || null, checklist, atualizado_em: new Date().toISOString() };
    const r = t ? await sb.from('tarefas').update(dados).eq('id', t.id) : await sb.from('tarefas').insert({ ...dados, ...(proprio ? (proprio.agente ? { agente_id: proprio.agente } : { para_perfil: proprio.eu }) : conta ? { para_perfil: dest } : { agente_id: dest }) });
    if (r.error) return (err.textContent = r.error.message);
    closeM(); toast(t ? 'Tarefa atualizada.' : 'Tarefa criada.'); render();
  });
}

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
  const tk = document.querySelector(`[data-tk="${id}"] .tkm .sm`); if (tk) tk.textContent = `☑ ${t.checklist.filter((x) => x.ok).length}/${t.checklist.length}`;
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
  if (b.dataset.tedit) return form(render, T.find((x) => x.id === b.dataset.tedit));
  if (b.dataset.tdel) {
    if (!confirm('Excluir esta tarefa?')) return;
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
