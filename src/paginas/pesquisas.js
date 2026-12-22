/* Pesquisas anônimas: o agente responde; closer, head, STO e diretoria veem os resultados (cada um no seu recorte).
   A resposta não leva nome nem horário — quem pode ver o quê é decidido no banco (pesquisa_resultados). */
import { sb } from '../sb.js';
import { $, esc, n1, toast, lembrar, ic } from '../ui.js';

const UI = lembrar('pesquisas', { abrir: null, ver: null }, []);
let L = [];

const RASC = (id) => `sto.pesq.${id}`;
const lerRasc = (id) => { try { return JSON.parse(localStorage.getItem(RASC(id)) || '{}'); } catch { return {}; } };
const gravarRasc = (id, v) => { try { localStorage.setItem(RASC(id), JSON.stringify(v)); } catch { /* sem armazenamento: segue */ } };
const limparRasc = (id) => { try { localStorage.removeItem(RASC(id)); } catch { /* idem */ } };

export async function paginaPesquisas(ctx) {
  const { data, error } = await sb.rpc('pesquisas_minhas');
  if (error) return `<div class="card">Não foi possível carregar as pesquisas: ${esc(error.message)}</div>`;
  L = data || [];
  const pf = ctx.perfil.perfil;
  const top = (sub) => `<div class="top"><div><h1>Pesquisas</h1><div class="sub">${sub}</div></div></div>`;

  if (pf === 'agente') {
    const p = L.find((x) => x.id === UI.abrir && !x.respondi);
    if (p) return top('As respostas são anônimas.') + formulario(p);
    if (!L.length) return top('Pesquisas e formulários para responder.') + `<div class="card"><div class="empty">${ic('fb', 26)}<br>Nenhuma pesquisa aberta agora.</div></div>`;
    return top('Pesquisas e formulários para responder.') + L.map((x) => `<div class="card mb"><div class="row" style="align-items:center;gap:12px"><div style="flex:1"><h2 style="margin:0">${esc(x.titulo)}</h2><div class="sm mut">${x.respondi ? 'Você já respondeu. Obrigado!' : 'Anônima · todas as perguntas são obrigatórias'}</div></div>${x.respondi ? '<span class="tag ok">respondida</span>' : `<button class="btn p" data-pqabrir="${x.id}">Responder</button>`}</div></div>`).join('');
  }

  const p = L.find((x) => x.id === UI.ver);
  if (p) return top('Respostas anônimas, em ordem aleatória.') + await resultados(p);
  if (!L.length) return top('Pesquisas respondidas pelos agentes.') + '<div class="card"><div class="empty">Nenhuma pesquisa criada.</div></div>';
  return top('Pesquisas respondidas pelos agentes.') + L.map((x) => `<div class="card mb"><div class="row" style="align-items:center;gap:12px;flex-wrap:wrap"><div style="flex:1;min-width:14em"><h2 style="margin:0">${esc(x.titulo)} ${x.aberta ? '<span class="tag ok">aberta</span>' : '<span class="tag">fechada</span>'}</h2>
    <div class="sm mut">${x.respostas} de ${x.publico} agentes responderam</div></div>
    ${pf === 'admin' ? `<button class="btn" data-pqaberta="${x.id}|${x.aberta ? 0 : 1}">${x.aberta ? 'Encerrar' : 'Abrir para os agentes'}</button>` : ''}<button class="btn p" data-pqver="${x.id}">Ver resultados</button></div></div>`).join('');
}

function formulario(p) {
  const R = lerRasc(p.id), cl = p.closers || [];
  const campo = (q, c) => {
    const key = q.k + (c ? '|' + c.id : ''), v = R[key] || {};
    return `<div class="pqc">${c ? `<div class="pqsob">Sobre <b>${esc(c.nome)}</b></div>` : ''}
      ${q.tipo === 'nota' ? `<label class="f" style="margin:0 0 6px">Nota de 0 a 10<select data-pqn="${key}" required><option value="">Escolha</option>${Array.from({ length: 11 }, (_, i) => `<option value="${i}" ${String(v.n) === String(i) ? 'selected' : ''}>${i}</option>`).join('')}</select></label>` : ''}
      <textarea data-pqt="${key}" rows="3" maxlength="4000" required placeholder="${q.tipo === 'nota' ? 'Por quê?' : 'Sua resposta'}">${esc(v.t || '')}</textarea></div>`;
  };
  const partes = [...new Set(p.perguntas.map((q) => q.parte))];
  let num = 0;
  return `<form class="card pqf" id="pqf" data-pq="${p.id}"><h2 style="margin-top:0">${esc(p.titulo)}</h2>
    <p class="pqintro">${esc(p.intro || '')}</p>
    ${partes.map((pt) => `<h3 class="pqparte">${esc(p.partes?.[pt] || '')}</h3>${p.perguntas.filter((q) => q.parte === pt).map((q) => `<div class="pqq"><div class="pqtit">${++num}. ${esc(q.txt)}</div>${q.closer ? cl.map((c) => campo(q, c)).join('') : campo(q, null)}</div>`).join('')}`).join('')}
    <div class="err" id="pqe"></div>
    <div class="foot"><button type="button" class="btn" data-pqvoltar>Voltar</button><button class="btn p">Enviar respostas</button></div></form>`;
}

async function resultados(p) {
  const { data: R, error } = await sb.rpc('pesquisa_resultados', { p_id: p.id });
  const voltar = '<div class="mb"><button class="btn s" data-pqvoltar>‹ Pesquisas</button></div>';
  if (error) return voltar + `<div class="card">Não foi possível carregar: ${esc(error.message)}</div>`;
  if (!R || R.sem_acesso) return voltar + '<div class="card"><div class="empty">Você não tem acesso aos resultados desta pesquisa.</div></div>';
  if (R.bloqueado) return voltar + `<div class="card"><div class="empty">Os resultados aparecem quando houver pelo menos ${R.minimo} respostas${R.n != null ? ` (agora: ${R.n})` : ''}. Assim ninguém é identificado.</div></div>`;
  const Q = Object.fromEntries(p.perguntas.map((q, i) => [q.k, { ...q, num: i + 1 }]));
  const lista = (perg) => (perg || []).map((x) => { const q = Q[x.k]; if (!q) return ''; return `<div class="pqr"><div class="pqtit">${q.num}. ${esc(q.txt)}${x.media != null ? ` <span class="tag">média ${n1(x.media)}</span>` : ''}</div>
    ${(x.respostas || []).map((r) => `<div class="pqres">${r.n != null ? `<b class="pqnota">${r.n}</b>` : ''}${esc(r.t)}</div>`).join('') || '<p class="sm mut">Sem respostas.</p>'}</div>`; }).join('');
  const closers = (R.closers || []).map((c) => {
    const q7 = (c.perguntas || []).find((x) => x.media != null);
    return `<div class="card mb"><div class="row" style="align-items:center"><h2 style="margin:0;flex:1">Sobre ${esc(c.nome)}</h2>${q7 ? `<div class="kpi" style="padding:6px 14px"><div class="l">Nota do trabalho</div><div class="v">${n1(q7.media)}</div></div>` : ''}</div>
      ${c.bloqueado ? `<p class="sm mut">Ainda com menos de ${R.minimo} respostas sobre ${esc(c.nome.split(' ')[0])} (agora: ${c.n}).</p>` : lista(c.perguntas)}</div>`;
  }).join('');
  const geral = R.geral?.length ? `<div class="card mb"><h2>${R.papel === 'closer' ? 'Indicações' : 'Sobre o cargo de closer e sugestões'}</h2>${lista(R.geral)}</div>` : '';
  return voltar + `<div class="sm mut mb">${R.n} resposta${R.n === 1 ? '' : 's'}${R.papel === 'lider' ? ' da sua equipe' : ''}.</div>${closers}${geral}`;
}

export function acoesPesquisas(e, ctx, render) {
  if (ctx.rota !== 'pesquisas') return;
  const t = e.target;
  if (e.type === 'input') {
    const f = t.closest('#pqf'); if (!f) return;
    const R = lerRasc(f.dataset.pq);
    if (t.dataset.pqt) (R[t.dataset.pqt] ??= {}).t = t.value;
    if (t.dataset.pqn) (R[t.dataset.pqn] ??= {}).n = t.value;
    gravarRasc(f.dataset.pq, R); return;
  }
  if (e.type === 'change' && t.dataset.pqn) { const f = t.closest('#pqf'); const R = lerRasc(f.dataset.pq); (R[t.dataset.pqn] ??= {}).n = t.value; gravarRasc(f.dataset.pq, R); return; }
  if (e.type === 'submit' && t.id === 'pqf') {
    e.preventDefault();
    const id = t.dataset.pq, resp = {};
    t.querySelectorAll('[data-pqt]').forEach((x) => { (resp[x.dataset.pqt] ??= {}).t = x.value.trim(); });
    t.querySelectorAll('[data-pqn]').forEach((x) => { (resp[x.dataset.pqn] ??= {}).n = x.value; });
    const falta = Object.entries(resp).find(([, v]) => !v.t || v.t.length < 2 || v.n === '');
    if (falta) { $('#pqe').textContent = 'Responda todas as perguntas.'; t.querySelector(`[data-pqt="${falta[0]}"]`)?.focus(); return; }
    if (!confirm('Enviar as respostas? Depois de enviadas não dá para mudar.')) return;
    const lista = Object.entries(resp).map(([key, v]) => { const [k, c] = key.split('|'); return { k, closer_id: c || null, texto: v.t, nota: v.n != null ? +v.n : null }; });
    const b = t.querySelector('.btn.p'); b.disabled = true;
    sb.rpc('responder_pesquisa', { p_id: id, p_resp: lista }).then(({ error }) => {
      b.disabled = false;
      if (error) { $('#pqe').textContent = error.message; return; }
      limparRasc(id); UI.abrir = null; toast('Respostas enviadas. Obrigado!'); render();
    });
    return;
  }
  if (e.type !== 'click') return;
  const b = t.closest('button'); if (!b) return;
  if (b.dataset.pqabrir) { UI.abrir = b.dataset.pqabrir; return render(); }
  if (b.dataset.pqver) { UI.ver = b.dataset.pqver; return render(); }
  if (b.hasAttribute('data-pqvoltar')) { UI.abrir = null; UI.ver = null; return render(); }
  if (b.dataset.pqaberta) {
    const [id, v] = b.dataset.pqaberta.split('|');
    if (v === '1' && !confirm('Abrir a pesquisa? Todos os agentes recebem um aviso para responder.')) return;
    if (v === '0' && !confirm('Encerrar a pesquisa? Os agentes param de ver e não podem mais responder.')) return;
    sb.from('pesquisas').update({ aberta: v === '1' }).eq('id', id).then(({ error }) => { if (error) return toast(error.message); toast(v === '1' ? 'Pesquisa aberta. Os agentes foram avisados.' : 'Pesquisa encerrada.'); render(); });
  }
}
