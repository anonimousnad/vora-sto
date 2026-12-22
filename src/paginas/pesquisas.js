/* Pesquisas: o agente responde; closer, head, STO e diretoria veem os resultados (cada um no seu recorte).
   Quem pode ver o quê é decidido no banco (pesquisa_resultados): o closer não vê nomes; o head vê os da equipe dele. */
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
  try { const ir = sessionStorage.getItem('sto.pq.ir'); if (ir) { sessionStorage.removeItem('sto.pq.ir'); const [id, k] = ir.split('|'); UI.abrir = k === 'abrir' ? id : null; UI.ver = k === 'ver' ? id : null; } } catch { /* segue */ }
  const top = (sub) => `<div class="top"><div><h1>Pesquisas</h1><div class="sub">${sub}</div></div></div>`;

  if (pf === 'agente' || L[0]?.papel === 'agente') {
    const p = L.find((x) => x.id === UI.abrir && !x.respondi);
    if (p) { setTimeout(() => { const f = $('#pqf'); if (f) marcarAbas(f, p); }, 0); return top('') + formulario(p); }
    const vista = L.find((x) => x.id === UI.ver && x.respondi);
    if (vista) return top('Pesquisa respondida.') + await minhas(vista);
    const resp = L.filter((x) => x.respondi), abertas = L.filter((x) => !x.respondi);
    return `<div class="top"><div><h1>Pesquisas respondidas</h1><div class="sub">As pesquisas abertas aparecem no Feed.</div></div><a class="btn" href="#feed">‹ Feed</a></div>`
      + (abertas.length ? `<div class="card mb"><div class="sm"><b>${abertas.length} pesquisa${abertas.length > 1 ? 's' : ''} para responder</b> · ${abertas.map((x) => `<button class="lk" data-pqabrir="${x.id}">${esc(x.titulo)}</button>`).join(', ')}</div></div>` : '')
      + (resp.length ? resp.map((x) => `<div class="card mb"><div class="row" style="align-items:center;gap:12px"><div style="flex:1"><h2 style="margin:0">${esc(x.titulo)}</h2><div class="sm mut">${x.aberta ? 'Aberta' : 'Encerrada'} · você já respondeu</div></div><button class="btn" data-pqver="${x.id}">Ver</button></div></div>`).join('')
        : `<div class="card"><div class="empty">${ic('fb', 26)}<br>Você ainda não respondeu nenhuma pesquisa.</div></div>`);
  }

  const p = L.find((x) => x.id === UI.ver);
  if (p) return top(pf === 'lider' ? 'Respostas da sua equipe.' : 'Respostas em ordem aleatória.') + await resultados(p);
  if (!L.length) return top('Pesquisas respondidas pelos agentes.') + '<div class="card"><div class="empty">Nenhuma pesquisa criada.</div></div>';
  return top('Pesquisas respondidas pelos agentes.') + L.map((x) => `<div class="card mb"><div class="row" style="align-items:center;gap:12px;flex-wrap:wrap"><div style="flex:1;min-width:14em"><h2 style="margin:0">${esc(x.titulo)} ${x.aberta ? '<span class="tag ok">aberta</span>' : '<span class="tag">fechada</span>'}</h2>
    <div class="sm mut">${x.respostas} de ${x.publico} agentes responderam</div></div>
    ${pf === 'admin' ? `<button class="btn" data-pqaberta="${x.id}|${x.aberta ? 0 : 1}">${x.aberta ? 'Encerrar' : 'Abrir para os agentes'}</button>` : ''}<button class="btn p" data-pqver="${x.id}">Ver resultados</button></div></div>`).join('');
}

const bolas = (nome, val, attr) => `<div class="pqbolas" role="radiogroup">${Array.from({ length: 11 }, (_, i) => `<label class="pqb"><input type="radio" name="${nome}" value="${i}" ${attr} ${String(val) === String(i) ? 'checked' : ''} required><span>${i}</span></label>`).join('')}</div>`;

function formulario(p) {
  const R = lerRasc(p.id), cl = p.closers || [];
  const campo = (q, c) => {
    const key = q.k + (c ? '|' + c.id : ''), v = R[key] || {}, tp = q.tipo || 'aberta', nm = key.replace(/[^a-z0-9]/gi, '_');
    let h = '';
    const jus = (ph) => `<textarea data-pqt="${key}" rows="2" maxlength="4000" ${q.justifica ? 'required' : ''} placeholder="${ph}${q.justifica ? '' : ' (opcional)'}">${esc(v.t || '')}</textarea>`;
    if (tp === 'aberta') h = `<textarea data-pqt="${key}" rows="3" maxlength="4000" ${q.opcional ? '' : 'required'} placeholder="${q.opcional ? 'Opcional' : 'Sua resposta'}">${esc(v.t || '')}</textarea>`;
    else if (tp === 'nota') h = `${bolas('n_' + nm, v.n, `data-pqn="${key}"`)}<div class="pqesc"><span>0 · ruim</span><span>10 · excelente</span></div>`;
    else if (tp === 'opcao') h = `<div class="pqops">${q.opcoes.map((o) => `<label class="pqop"><input type="radio" name="o_${nm}" value="${esc(o)}" data-pqo="${key}" ${v.o === o ? 'checked' : ''} required><span>${esc(o)}</span></label>`).join('')}</div>${jus('Justifique sua resposta')}`;
    else if (tp === 'notas') h = `<div class="pqits">${q.itens.map((it) => `<div class="pqit"><span class="pqitn">${esc(it)}</span>${bolas('i_' + nm + '_' + it.replace(/\W/g, ''), v.notas?.[it], `data-pqi="${key}" data-it="${esc(it)}"`)}</div>`).join('')}</div>
      <div class="pqesc" style="margin-left:152px"><span>0 · ruim</span><span>10 · excelente</span></div>
      ${jus('Justifique as notas')}`;
    const ini2 = (n) => n.split(' ').filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
    return `<div class="pqc">${h}</div>`;
  };
  // perguntas sobre o closer: uma aba por closer (como abas de planilha); as gerais antes e depois
  const ini2 = (n) => n.split(' ').filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
  const QC = p.perguntas.filter((q) => q.closer), pos = p.perguntas.indexOf(QC[0]);
  const antes = QC.length ? p.perguntas.slice(0, pos).filter((q) => !q.closer) : p.perguntas, depois = QC.length ? p.perguntas.slice(pos).filter((q) => !q.closer) : [];
  let num = 0;
  const bloco = (lista) => { let pt = null; return lista.map((q) => `${q.parte !== pt && (pt = q.parte) != null && p.partes?.[q.parte] ? `<h3 class="pqparte">${esc(p.partes[q.parte])}</h3>` : ''}<div class="pqq"><div class="pqtit">${++num}. ${esc(q.txt)}</div>${campo(q, null)}</div>`).join(''); };
  const geral1 = bloco(antes);
  const n0 = num;
  const abas = QC.length && cl.length ? `<h3 class="pqparte">${esc(p.partes?.[QC[0].parte] || 'Sobre os closers')}</h3>
    <p class="sm mut" style="margin:0 0 8px">Responda as perguntas abaixo para cada closer: uma aba para cada um.</p>
    <div class="pqtabs" role="tablist">${cl.map((c, k) => `<button type="button" role="tab" class="pqtab ${k ? '' : 'on'}" data-pqtab="${k}"><span class="pqclav">${esc(ini2(c.nome))}</span><b>${esc(c.nome)}</b><i class="pqok" aria-label="completo"></i></button>`).join('')}</div>
    ${cl.map((c, k) => { let m = n0; return `<div class="pqpane ${k ? '' : 'on'}" data-pqpane="${k}" data-closer="${c.id}">${QC.map((q) => `<div class="pqq"><div class="pqtit">${++m}. ${esc(q.txt)} <span class="pqsobre">· ${esc(c.nome.split(' ')[0])}</span></div>${campo(q, c)}</div>`).join('')}
      ${k < cl.length - 1 ? `<div class="foot" style="justify-content:flex-start"><button type="button" class="btn" data-pqtab="${k + 1}">Próximo: ${esc(cl[k + 1].nome)} ›</button></div>` : ''}</div>`; }).join('')}` : '';
  num = n0 + QC.length;
  const geral2 = bloco(depois);
  return `<form class="card pqf" id="pqf" data-pq="${p.id}" novalidate><h2 style="margin-top:0">${esc(p.titulo)}</h2>
    <p class="pqintro">${esc(p.intro || '')}</p>
    ${geral1}${abas}${geral2}
    <div class="err" id="pqe"></div>
    <div class="foot"><button type="button" class="btn" data-pqvoltar>Voltar</button><button class="btn p">Enviar respostas</button></div></form>`;
}

/* abas dos closers: troca sem recarregar e marca as completas */
function abaPq(f, k) {
  f.querySelectorAll('.pqtab').forEach((b) => b.classList.toggle('on', b.dataset.pqtab === String(k)));
  f.querySelectorAll('.pqpane').forEach((x) => x.classList.toggle('on', x.dataset.pqpane === String(k)));
  f.querySelector('.pqtabs')?.scrollIntoView({ block: 'nearest' });
}
function marcarAbas(f, p) {
  const R = lerForm(f);
  f.querySelectorAll('.pqpane').forEach((x) => {
    const c = x.dataset.closer, ok = p.perguntas.filter((q) => q.closer).every((q) => !faltaResp(q, R[q.k + '|' + c] || {}));
    f.querySelector(`.pqtab[data-pqtab="${x.dataset.pqpane}"]`)?.classList.toggle('ok', ok);
  });
}
const faltaResp = (q, v) => {
  const tp = q.tipo || 'aberta', semJus = q.justifica && !(v.t && v.t.length >= 2);
  return tp === 'aberta' ? !q.opcional && !(v.t && v.t.length >= 2) : tp === 'nota' ? v.n == null : tp === 'opcao' ? !v.o || semJus : q.itens.some((it) => v.notas?.[it] == null) || semJus;
};

/* lê o formulário: { chave: { t, n, notas } } */
function lerForm(f) {
  const R = {};
  f.querySelectorAll('[data-pqt]').forEach((x) => { (R[x.dataset.pqt] ??= {}).t = x.value.trim(); });
  f.querySelectorAll('[data-pqn]:checked').forEach((x) => { (R[x.dataset.pqn] ??= {}).n = +x.value; });
  f.querySelectorAll('[data-pqo]:checked').forEach((x) => { (R[x.dataset.pqo] ??= {}).o = x.value; });
  f.querySelectorAll('[data-pqi]:checked').forEach((x) => { ((R[x.dataset.pqi] ??= {}).notas ??= {})[x.dataset.it] = +x.value; });
  return R;
}

async function minhas(p) {
  const { data } = await sb.rpc('pesquisa_minhas_respostas', { p_id: p.id }).then((r) => r, () => ({ data: [] }));
  const M = data || [];
  let num = 0;
  const linha = (rs) => {
    const porCl = new Map(); for (const r of rs) { const k = r.closer || ''; if (!porCl.has(k)) porCl.set(k, []); porCl.get(k).push(r); }
    return [...porCl].map(([cl, xs]) => `<div class="pqres">${cl ? `<span class="sm mut">Sobre ${esc(cl)}:</span> ` : ''}${xs.filter((r) => r.i && r.i !== '_obs').map((r) => `${esc(r.i)} <b class="pqnota">${r.n}</b>`).join(' ')}${xs.filter((r) => !r.i && r.n != null).map((r) => `<b class="pqnota">${r.n}</b>`).join('')}${xs.filter((r) => r.t).map((r) => esc(r.t)).join(' ')}</div>`).join('');
  };
  return `<div class="mb"><button class="btn s" data-pqvoltar>‹ Pesquisas respondidas</button></div><div class="card pqf"><h2 style="margin-top:0">${esc(p.titulo)}</h2>
    ${p.perguntas.map((q) => `<div class="pqq"><div class="pqtit">${++num}. ${esc(q.txt)}</div>${linha(M.filter((r) => r.k === q.k))}</div>`).join('')}</div>`;
}

async function resultados(p) {
  const { data: R, error } = await sb.rpc('pesquisa_resultados', { p_id: p.id });
  const voltar = '<div class="mb"><button class="btn s" data-pqvoltar>‹ Pesquisas</button></div>';
  if (error) return voltar + `<div class="card">Não foi possível carregar: ${esc(error.message)}</div>`;
  if (!R || R.sem_acesso) return voltar + '<div class="card"><div class="empty">Você não tem acesso aos resultados desta pesquisa.</div></div>';
  if (R.bloqueado) return voltar + `<div class="card"><div class="empty">Os resultados aparecem quando houver pelo menos ${R.minimo} respostas${R.n != null ? ` (agora: ${R.n})` : ''}. Assim ninguém é identificado.</div></div>`;
  const Q = Object.fromEntries(p.perguntas.map((q, i) => [q.k, { ...q, num: i + 1 }]));
  const med = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const barra = (v, max, txt) => `<div class="pqbar"><span class="pqbn">${esc(txt)}</span><span class="pqbt"><i style="width:${max ? v / max * 100 : 0}%"></i></span><b>${v}</b></div>`;
  const lista = (perg) => (perg || []).map((x) => {
    const q = Q[x.k]; if (!q) return ''; const rs = x.respostas || [], tp = q.tipo || 'aberta';
    let corpo = '';
    const quem = (r) => (r.quem ? `<span class="pqquem">${esc(r.quem)}</span>` : '');
    if (tp === 'aberta') corpo = rs.map((r) => `<div class="pqres">${quem(r)}${esc(r.t || '')}</div>`).join('');
    else if (tp === 'nota') { const m = med(rs.map((r) => r.n).filter((n) => n != null)); corpo = `<div class="pqmed"><b>${m == null ? '—' : n1(m)}</b><span class="sm mut">média de ${rs.length} resposta${rs.length === 1 ? '' : 's'} (0 a 10)</span></div>${rs.filter((r) => r.t || r.quem).map((r) => `<div class="pqres">${quem(r)}<b class="pqnota">${r.n}</b>${esc(r.t || '')}</div>`).join('')}`; }
    else if (tp === 'opcao') { const esc1 = rs.filter((r) => r.i !== '_obs'); const cnt = q.opcoes.map((o) => [o, esc1.filter((r) => r.t === o).length]); const mx = Math.max(1, ...cnt.map(([, n]) => n)); corpo = cnt.map(([o, n]) => barra(n, mx, o)).join('') + (rs.some((r) => r.quem) ? `<div class="sm mut" style="margin-top:6px">${q.opcoes.map((o) => { const ns = esc1.filter((r) => r.t === o).map((r) => r.quem); return ns.length ? `<b>${esc(o)}:</b> ${ns.map(esc).join(', ')}` : ''; }).filter(Boolean).join(' · ')}</div>` : '') + rs.filter((r) => r.i === '_obs' && r.t).map((r) => `<div class="pqres">${quem(r)}${esc(r.t)}</div>`).join(''); }
    else if (tp === 'notas') {
      corpo = `<div class="pqnts">${q.itens.map((it) => { const m = med(rs.filter((r) => r.i === it).map((r) => r.n)); return `<div class="pqbar"><span class="pqbn">${esc(it)}</span><span class="pqbt"><i style="width:${m == null ? 0 : m * 10}%"></i></span><b>${m == null ? '—' : n1(m)}</b></div>`; }).join('')}</div>
        ${rs.some((r) => r.quem) ? (() => { const ps = [...new Set(rs.map((r) => r.quem))]; return `<div class="scroll" style="margin-top:8px"><table class="t"><thead><tr><th>Agente</th>${q.itens.map((it) => `<th class="n">${esc(it)}</th>`).join('')}</tr></thead><tbody>${ps.map((nm) => `<tr><td>${esc(nm)}</td>${q.itens.map((it) => `<td class="n">${rs.find((r) => r.quem === nm && r.i === it)?.n ?? '—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`; })() : ''}
        ${rs.filter((r) => r.i === '_obs' && r.t).map((r) => `<div class="pqres">${quem(r)}${esc(r.t)}</div>`).join('')}`;
    }
    return `<div class="pqr"><div class="pqtit">${q.num}. ${esc(q.txt)}</div>${corpo || '<p class="sm mut">Sem respostas.</p>'}</div>`;
  }).join('');
  const closers = (R.closers || []).map((c) => {
    const kn = p.perguntas.find((q) => q.closer && q.tipo === 'nota'), xn = kn && (c.perguntas || []).find((x) => x.k === kn.k);
    const mImp = xn ? med((xn.respostas || []).map((r) => r.n).filter((n) => n != null)) : null;
    return `<div class="card mb"><div class="row" style="align-items:center"><h2 style="margin:0;flex:1">Sobre ${esc(c.nome)}${c.n != null ? ` <span class="sm mut" style="font-weight:400">· ${c.n} resposta${c.n === 1 ? '' : 's'}</span>` : ''}</h2>${mImp != null ? `<div class="kpi" style="padding:6px 14px"><div class="l">Impacto no resultado</div><div class="v">${n1(mImp)}</div></div>` : ''}</div>
      ${c.bloqueado ? `<p class="sm mut">Ainda com menos de ${R.minimo} respostas sobre ${esc(c.nome.split(' ')[0])} (agora: ${c.n}).</p>` : lista(c.perguntas)}</div>`;
  }).join('');
  const geral = R.geral?.length ? `<div class="card mb"><h2>${R.papel === 'closer' ? 'Indicações' : 'Sobre o cargo de closer e sugestões'}</h2>${lista(R.geral)}</div>` : '';
  return voltar + `<div class="sm mut mb">${R.n} resposta${R.n === 1 ? '' : 's'}${R.papel === 'lider' ? ' da sua equipe' : ''}.</div>${closers}${geral}`;
}

export function acoesPesquisas(e, ctx, render) {
  if (ctx.rota !== 'pesquisas') return;
  const t = e.target;
  if (e.type === 'input' || e.type === 'change') {
    const f = t.closest('#pqf'); if (!f) return;
    gravarRasc(f.dataset.pq, lerForm(f)); const p = L.find((x) => x.id === f.dataset.pq); if (p) marcarAbas(f, p); return;
  }
  if (e.type === 'submit' && t.id === 'pqf') {
    e.preventDefault();
    const id = t.dataset.pq, p = L.find((x) => x.id === id); if (!p) return;
    const R = lerForm(t), lista = [];
    for (const q of p.perguntas) {
      for (const c of q.closer ? p.closers || [] : [null]) {
        const key = q.k + (c ? '|' + c.id : ''), v = R[key] || {}, tp = q.tipo || 'aberta', sob = c ? ` sobre ${c.nome}` : '';
        const semJus = q.justifica && !(v.t && v.t.length >= 2);
        const falta = faltaResp(q, v);
        if (falta && c) { const pane = t.querySelector(`.pqpane[data-closer="${c.id}"]`); if (pane) abaPq(t, pane.dataset.pqpane); }
        if (falta) { $('#pqe').textContent = semJus && (tp !== 'opcao' || v.o) && (tp !== 'notas' || !q.itens.some((it) => v.notas?.[it] == null)) ? `Justifique a resposta: ${q.txt}${sob}.` : `Responda todas as perguntas (falta: ${q.txt}${sob}).`; t.querySelector(`[data-pqt="${key}"],[data-pqn="${key}"],[data-pqo="${key}"],[data-pqi="${key}"]`)?.scrollIntoView({ block: 'center' }); return; }
        lista.push({ k: q.k, closer_id: c?.id || null, texto: v.t || '', nota: v.n ?? null, notas: v.notas || null, ...(tp === 'opcao' ? { opcao: v.o } : {}) });
      }
    }
    if (!confirm('Enviar as respostas? Depois de enviadas não dá para mudar.')) return;
    const b = t.querySelector('.btn.p'); b.disabled = true;
    sb.rpc('responder_pesquisa', { p_id: id, p_resp: lista }).then(({ error }) => {
      b.disabled = false;
      if (error) { $('#pqe').textContent = error.message; return; }
      limparRasc(id); UI.abrir = null; toast('Respostas enviadas. Obrigado!'); location.hash = 'feed';
    });
    return;
  }
  if (e.type !== 'click') return;
  const b = t.closest('button'); if (!b) return;
  if (b.dataset.pqtab != null && b.closest('#pqf')) { abaPq(b.closest('#pqf'), b.dataset.pqtab); return; }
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
