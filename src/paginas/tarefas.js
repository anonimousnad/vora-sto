/* Tarefas: quadro simples em três colunas (A fazer · Fazendo · Feito).
   O head cria tarefas com prazo e checklist para os agentes da equipe (o STO, para qualquer agente);
   o agente vê as próprias, move entre as colunas e marca o checklist. A diretoria só olha. */
import { sb } from '../sb.js';
import { $, esc, fdy, today, toast, modal, closeM } from '../ui.js';

const COLS = [['afazer', 'A fazer'], ['fazendo', 'Fazendo'], ['feito', 'Feito']];
const UI = { ag: '', eq: '' };
let T = [], AGS = [], EQS = [];

export async function paginaTarefas(ctx) {
  const pf = ctx.perfil.perfil, agente = pf === 'agente', gere = pf === 'admin' || pf === 'lider';
  const [tr, ag, eq] = await Promise.all([
    sb.from('tarefas').select('*').order('prazo', { nullsFirst: false }).order('criado_em'),
    agente ? Promise.resolve({ data: [] }) : sb.from('agentes').select('id, nome, equipe_id').eq('papel', 'agente').eq('ativo', true).order('nome'),
    sb.from('equipes').select('id, nome').order('ordem'),
  ]);
  if (tr.error) return `<div class="card">Não foi possível carregar as tarefas: ${esc(tr.error.message)}</div>`;
  T = tr.data || []; EQS = eq.data || [];
  const meuEq = pf === 'lider' ? ctx.equipeLider : null;
  AGS = (ag.data || []).filter((a) => !meuEq || a.equipe_id === meuEq);
  const nomeAg = (id) => AGS.find((a) => a.id === id)?.nome || '';
  const hoje = today();
  const vis = T.filter((t) => (!UI.ag || t.agente_id === UI.ag) && (!UI.eq || AGS.find((a) => a.id === t.agente_id)?.equipe_id === UI.eq));

  const card = (t) => {
    const it = t.checklist || [], feitos = it.filter((x) => x.ok).length;
    const venc = t.prazo && t.status !== 'feito' && t.prazo < hoje, hojeP = t.prazo === hoje && t.status !== 'feito';
    const i = COLS.findIndex(([k]) => k === t.status);
    const pode = agente || gere;
    return `<div class="tk ${venc ? 'venc' : ''}" data-tk="${t.id}">
      <button class="tkt" data-tabrir="${t.id}">${esc(t.titulo)}</button>
      ${agente ? '' : `<div class="sm mut">${esc(nomeAg(t.agente_id))}</div>`}
      <div class="tkm">${t.prazo ? `<span class="tag ${venc ? 'co' : hojeP ? 'yl' : 'ln'}">${venc ? 'Venceu ' : hojeP ? 'Hoje · ' : 'Até '}${fdy(t.prazo)}</span>` : ''}${it.length ? `<span class="sm mut">☑ ${feitos}/${it.length}</span>` : ''}</div>
      ${pode ? `<div class="tka">${i > 0 ? `<button class="lgh" data-tmov="${t.id}|${COLS[i - 1][0]}">‹ ${COLS[i - 1][1]}</button>` : '<span></span>'}${i < 2 ? `<button class="lgh" data-tmov="${t.id}|${COLS[i + 1][0]}">${COLS[i + 1][1]} ›</button>` : ''}</div>` : ''}
    </div>`;
  };
  const filtros = agente ? '' : `<div class="ctrls">${pf !== 'lider' ? `<select id="teq" aria-label="Equipe"><option value="">Todas as equipes</option>${EQS.map((e) => `<option value="${e.id}" ${UI.eq === e.id ? 'selected' : ''}>${esc(e.nome)}</option>`).join('')}</select>` : ''}
    <select id="tag" aria-label="Agente"><option value="">Todos os agentes</option>${AGS.filter((a) => !UI.eq || a.equipe_id === UI.eq).map((a) => `<option value="${a.id}" ${UI.ag === a.id ? 'selected' : ''}>${esc(a.nome)}</option>`).join('')}</select>
    ${gere ? '<button class="btn p" id="tnova">Nova tarefa</button>' : ''}</div>`;
  const quadro = `<div class="kb">${COLS.map(([k, n]) => { const l = vis.filter((t) => t.status === k); return `<section class="kbc"><div class="kbh"><b>${n}</b><span>${l.length}</span></div>${l.map(card).join('') || '<div class="kbv">Nada aqui.</div>'}</section>`; }).join('')}</div>`;
  return `<div class="top"><div><h1>${agente ? 'Minhas tarefas' : 'Tarefas'}</h1><div class="sub">${agente ? 'Tarefas que o seu head passou para você. Mova o card conforme for fazendo e marque o checklist.' : 'Tarefas com prazo e checklist para os agentes.'}</div></div>${filtros}</div>${quadro}`;
}

function abrir(ctx, id, render) {
  const t = T.find((x) => x.id === id); if (!t) return;
  const pf = ctx.perfil.perfil, agente = pf === 'agente', gere = pf === 'admin' || pf === 'lider';
  const it = t.checklist || [];
  modal(`<h2>${esc(t.titulo)}</h2>
    <p class="sm mut" style="margin-top:0">${agente ? '' : esc(AGS.find((a) => a.id === t.agente_id)?.nome || '') + ' · '}${t.prazo ? 'Prazo ' + fdy(t.prazo) : 'Sem prazo'} · ${COLS.find(([k]) => k === t.status)[1]}</p>
    ${t.descricao ? `<p style="white-space:pre-wrap">${esc(t.descricao)}</p>` : ''}
    ${it.length ? `<div class="lbl" style="margin:14px 0 6px">Checklist</div><div class="tcl">${it.map((x, i) => `<label><input type="checkbox" data-tchk="${t.id}|${i}" ${x.ok ? 'checked' : ''} ${agente || gere ? '' : 'disabled'}> <span>${esc(x.t)}</span></label>`).join('')}</div>` : ''}
    <div class="foot">${gere ? `<button class="btn" data-tdel="${t.id}">Excluir</button><button class="btn" data-tedit="${t.id}">Editar</button>` : ''}<button class="btn p" data-close>Fechar</button></div>`);
}

function form(ctx, render, t) {
  const it = t?.checklist || [];
  modal(`<h2>${t ? 'Editar tarefa' : 'Nova tarefa'}</h2><form class="form" id="ftar">
    <label class="f">Agente<select id="tfag" required ${t ? 'disabled' : ''}><option value="">Selecione</option>${AGS.map((a) => `<option value="${a.id}" ${(t?.agente_id || UI.ag) === a.id ? 'selected' : ''}>${esc(a.nome)}</option>`).join('')}</select></label>
    <label class="f">Título<input id="tftit" maxlength="140" required value="${esc(t?.titulo || '')}" placeholder="Ex.: Ouvir 3 ligações de fechamento"></label>
    <div class="fr"><label class="f">Prazo<input type="date" id="tfpr" value="${t?.prazo || ''}"></label><span></span></div>
    <label class="f">Descrição (opcional)<textarea id="tfdes" rows="3">${esc(t?.descricao || '')}</textarea></label>
    <label class="f">Checklist (opcional, um item por linha)<textarea id="tfcl" rows="4" placeholder="Ouvir a ligação 1&#10;Anotar as objeções&#10;Conversar com o head">${esc(it.map((x) => x.t).join('\n'))}</textarea></label>
    <div class="err" id="tferr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#tftit').focus();
  $('#ftar').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const err = $('#tferr');
    const ag = t?.agente_id || $('#tfag').value, tit = $('#tftit').value.trim();
    if (!ag) return (err.textContent = 'Escolha o agente.');
    if (!tit) return (err.textContent = 'Dê um título.');
    const antes = Object.fromEntries(it.map((x) => [x.t, x.ok]));
    const checklist = $('#tfcl').value.split('\n').map((x) => x.trim()).filter(Boolean).map((x) => ({ t: x, ok: !!antes[x] }));
    const dados = { titulo: tit, prazo: $('#tfpr').value || null, descricao: $('#tfdes').value.trim() || null, checklist, atualizado_em: new Date().toISOString() };
    const r = t ? await sb.from('tarefas').update(dados).eq('id', t.id) : await sb.from('tarefas').insert({ ...dados, agente_id: ag });
    if (r.error) return (err.textContent = r.error.message);
    closeM(); toast(t ? 'Tarefa atualizada.' : 'Tarefa criada.'); render();
  });
}

async function mover(ctx, id, status, render) {
  const r = ctx.perfil.perfil === 'agente'
    ? await sb.rpc('agente_atualiza_tarefa', { p_id: id, p_status: status })
    : await sb.from('tarefas').update({ status, atualizado_em: new Date().toISOString(), concluida_em: status === 'feito' ? new Date().toISOString() : null }).eq('id', id);
  if (r.error) return toast(r.error.message);
  render();
}
async function marcar(ctx, id, i, ok, render) {
  const t = T.find((x) => x.id === id); if (!t) return;
  let r;
  if (ctx.perfil.perfil === 'agente') r = await sb.rpc('agente_atualiza_tarefa', { p_id: id, p_item: i, p_ok: ok });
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
    if (t.dataset.tchk) { const [id, i] = t.dataset.tchk.split('|'); return marcar(ctx, id, +i, t.checked, render); }
    return;
  }
  if (e.type !== 'click') return;
  const b = t.closest('button'); if (!b) return;
  if (b.id === 'tnova') return form(ctx, render);
  if (b.dataset.tabrir) return abrir(ctx, b.dataset.tabrir, render);
  if (b.dataset.tmov) { const [id, s] = b.dataset.tmov.split('|'); return mover(ctx, id, s, render); }
  if (b.dataset.tedit) return form(ctx, render, T.find((x) => x.id === b.dataset.tedit));
  if (b.dataset.tdel) {
    if (!confirm('Excluir esta tarefa?')) return;
    const { error } = await sb.from('tarefas').delete().eq('id', b.dataset.tdel); if (error) return toast(error.message);
    closeM(); toast('Tarefa excluída.'); render();
  }
}
