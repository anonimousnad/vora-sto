/* Pesquisas: o agente responde; closer, head, STO e diretoria veem os resultados (cada um no seu recorte).
   Quem pode ver o quê é decidido no banco (pesquisa_resultados): o closer não vê nomes; heads, STO e diretoria veem tudo, com nomes. */
import { sb } from '../sb.js';
import { $, esc, n1, toast, lembrar, ic } from '../ui.js';

const UI = lembrar('pesquisas', { abrir: null, ver: null, pqmodo: 'agente', pqaba: null }, []);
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
    if (p) {
      // questionário devolvido pelo STO: as respostas anteriores voltam preenchidas
      let aviso = '';
      const dev = await sb.rpc('pesquisa_minha_devolvida', { p_id: p.id }).then((r) => r.data, () => null);
      if (Array.isArray(dev) && dev.length) {
        aviso = '<div class="card mb pqdev"><b>Este questionário voltou para você corrigir.</b> Suas respostas anteriores já estão preenchidas: ajuste o que precisar e envie de novo.</div>';
        if (!Object.keys(lerRasc(p.id)).length) gravarRasc(p.id, deDevolvida(dev, p));
      }
      setTimeout(() => { const f = $('#pqf'); if (f) marcarAbas(f, p); }, 0);
      return top('') + aviso + formulario(p);
    }
    const vista = L.find((x) => x.id === UI.ver && x.respondi);
    if (vista) return top('Pesquisa respondida.') + await minhas(vista);
    const resp = L.filter((x) => x.respondi), abertas = L.filter((x) => !x.respondi);
    return `<div class="top"><div><h1>Pesquisas respondidas</h1><div class="sub">As pesquisas abertas aparecem no Feed.</div></div><a class="btn" href="#feed">‹ Feed</a></div>`
      + (abertas.length ? `<div class="card mb"><div class="sm"><b>${abertas.length} pesquisa${abertas.length > 1 ? 's' : ''} para responder</b> · ${abertas.map((x) => `<button class="lk" data-pqabrir="${x.id}">${esc(x.titulo)}</button>`).join(', ')}</div></div>` : '')
      + (resp.length ? resp.map((x) => `<div class="card mb"><div class="row" style="align-items:center;gap:12px"><div style="flex:1"><h2 style="margin:0">${esc(x.titulo)}</h2><div class="sm mut">${x.aberta ? 'Aberta' : 'Encerrada'} · você já respondeu</div></div><button class="btn" data-pqver="${x.id}">Ver</button></div></div>`).join('')
        : `<div class="card"><div class="empty">${ic('fb', 26)}<br>Você ainda não respondeu nenhuma pesquisa.</div></div>`);
  }

  const p = L.find((x) => x.id === UI.ver);
  if (p) return top(esc(p.titulo)) + await resultados(p);
  if (!L.length) return top('Pesquisas respondidas pelos agentes.') + '<div class="card"><div class="empty">Nenhuma pesquisa criada.</div></div>';
  const faltam = await Promise.all(L.map((x) => (x.aberta && x.respostas < x.publico ? faltamHtml(x) : '')));
  return top('Pesquisas respondidas pelos agentes.') + L.map((x, ix) => `<div class="card mb"><div class="row" style="align-items:center;gap:12px;flex-wrap:wrap"><div style="flex:1;min-width:14em"><h2 style="margin:0">${esc(x.titulo)} ${x.aberta ? '<span class="tag ok">aberta</span>' : '<span class="tag">fechada</span>'}</h2>
    <div class="sm mut">${x.respostas} de ${x.publico} agentes responderam</div></div>
    ${pf === 'admin' ? `<button class="btn" data-pqaberta="${x.id}|${x.aberta ? 0 : 1}">${x.aberta ? 'Encerrar' : 'Abrir para os agentes'}</button>` : ''}<button class="btn p" data-pqver="${x.id}">Ver resultados</button></div>${faltam[ix]}</div>`).join('');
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

/* quem ainda não respondeu + lembrete */
async function faltamHtml(x) {
  const { data } = await sb.rpc('pesquisa_faltam', { p_id: x.id }).then((r) => r, () => ({ data: null }));
  if (!data?.length) return '';
  const porEq = new Map(); for (const f of data) { const k = f.equipe || 'Sem equipe'; if (!porEq.has(k)) porEq.set(k, []); porEq.get(k).push(f.nome); }
  return `<div class="pqfaltam"><div class="row" style="align-items:center;gap:10px;flex-wrap:wrap"><b style="flex:1">Faltam ${data.length}</b><button class="btn s" data-pqlembrar="${x.id}">Enviar lembrete para ${data.length === 1 ? 'ele(a)' : `os ${data.length}`}</button></div>
    ${[...porEq].map(([eq, ns]) => `<div class="sm"><span class="mut">${esc(eq)}:</span> ${ns.map(esc).join(', ')}</div>`).join('')}</div>`;
}

/* respostas devolvidas (linhas do banco) -> rascunho do formulário */
function deDevolvida(rows, p) {
  const tipo = Object.fromEntries(p.perguntas.map((q) => [q.k, q.tipo || 'aberta'])), R = {};
  for (const r of rows) {
    const key = r.k + (r.c ? '|' + r.c : ''), v = (R[key] ??= {}), tp = tipo[r.k];
    if (r.i === '_obs') v.t = r.t || '';
    else if (tp === 'notas') { if (r.i) (v.notas ??= {})[r.i] = r.n; }
    else if (tp === 'opcao') v.o = r.t;
    else { if (r.n != null) v.n = r.n; if (r.t) v.t = r.t; }
  }
  return R;
}

/* mostra o que falta junto da pergunta (não só no rodapé, que fica fora da tela) */
function avisarFalta(f, key, msg) {
  f.querySelectorAll('.pqfalta').forEach((x) => { x.classList.remove('pqfalta'); x.querySelector('.pqfmsg')?.remove(); });
  const b = f.querySelector('.btn.p'); if (b) { b.textContent = 'Enviar respostas'; delete b.dataset.conf; }
  const el = f.querySelector(`[data-pqt="${key}"],[data-pqn="${key}"],[data-pqo="${key}"],[data-pqi="${key}"]`);
  const box = el?.closest('.pqq');
  if (box) { box.classList.add('pqfalta'); box.insertAdjacentHTML('afterbegin', `<div class="pqfmsg">${esc(msg)}</div>`); box.scrollIntoView({ block: 'center' }); }
  $('#pqe').textContent = msg; toast(msg);
}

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
  if (R.bloqueado && R.regra_closer) return voltar + `<div class="card"><div class="empty">As respostas aparecem quando todos os agentes responderem ou a partir de 6 respostas.<br><span class="sm mut">Agora: ${R.n} de ${R.publico}.</span></div></div>`;
  if (R.bloqueado) return voltar + `<div class="card"><div class="empty">Os resultados aparecem quando houver pelo menos ${R.minimo} respostas${R.n != null ? ` (agora: ${R.n})` : ''}.</div></div>`;
  const souCloser = R.papel === 'closer';
  const Q = Object.fromEntries(p.perguntas.map((q, i) => [q.k, { ...q, num: i + 1 }]));
  // seções: uma por closer + a geral (cargo e sugestões)
  const secs = (R.closers || []).map((c) => ({ id: 'c' + c.id, nome: souCloser ? 'Sobre você' : c.nome, closer: c.nome, n: c.n, bloq: c.bloqueado, perg: c.perguntas || [] }));
  if ((R.geral || []).some((x) => (x.respostas || []).length)) secs.push({ id: 'geral', nome: souCloser ? 'Indicações' : 'Cargo e sugestões', perg: R.geral });
  const nomes = !souCloser && secs.some((s) => s.perg.some((x) => (x.respostas || []).some((r) => r.quem)));
  const modo = nomes && UI.pqmodo !== 'pergunta' ? 'agente' : 'pergunta';
  const topo = `<div class="card mb pqtopo"><div style="flex:1"><b>${R.n} agente${R.n === 1 ? '' : 's'} respondera${R.n === 1 ? '' : 'm'}</b>
      <div class="sm mut">${souCloser ? 'Todas as respostas são anônimas. Nas perguntas sobre o closer, aparecem só as respostas sobre você.' : nomes ? 'Com o nome de quem respondeu.' : ''}</div></div>
    ${nomes ? `<div class="seg"><button class="${modo === 'agente' ? 'on' : ''}" data-pqmodo="agente">Por agente</button><button class="${modo === 'pergunta' ? 'on' : ''}" data-pqmodo="pergunta">Por pergunta</button></div>` : ''}</div>`;
  if (!secs.length) return voltar + topo + '<div class="card"><div class="empty">Ainda não há respostas.</div></div>';
  if (modo === 'agente') return voltar + topo + porAgente(p, Q, secs, ['admin', 'diretoria'].includes(R.papel) && p.aberta);
  if (souCloser) {   // closer: a pesquisa inteira na ordem do formulário, sem nomes; as perguntas sobre closer trazem só as respostas sobre ele
    const todas = secs.flatMap((x) => (x.bloq ? [] : x.perg)).filter((x) => Q[x.k]).sort((a, b) => Q[a.k].num - Q[b.k].num);
    return voltar + topo + `<div class="card">${todas.map((x) => porPergunta(Q[x.k], (x.respostas || []).map(({ quem, ...r }) => r), false)).join('')}</div>`;
  }
  const aba = secs.find((x) => x.id === UI.pqaba) || secs[0];
  const abas = secs.length > 1 ? `<div class="pqtabs">${secs.map((x) => `<button class="pqtab ${x.id === aba.id ? 'on' : ''}" data-pqraba="${x.id}"><b>${esc(x.nome)}</b>${x.n != null ? `<span class="sm">${x.n}</span>` : ''}</button>`).join('')}</div>` : '';
  const corpo = aba.bloq ? `<p class="sm mut">Ainda com menos de ${R.minimo} respostas (agora: ${aba.n}).</p>`
    : aba.perg.map((x) => Q[x.k] ? porPergunta(Q[x.k], x.respostas || [], nomes) : '').join('');
  return voltar + topo + abas + `<div class="card pqpane-r">${corpo}</div>`;
}

const med = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const chip = (nm) => (nm ? `<span class="pqchip">${esc(nm)}</span>` : '');
const linha = (nm, meio, txt) => `<div class="pqlin">${chip(nm)}${meio || ''}${txt ? `<span class="pqtx">${esc(txt)}</span>` : ''}</div>`;
const barra = (v, max, txt, rot) => `<div class="pqbar"><span class="pqbn">${esc(txt)}</span><span class="pqbt"><i style="width:${max ? Math.min(100, v / max * 100) : 0}%"></i></span><b>${rot ?? v}</b></div>`;
const agrupa = (rs) => { const m = new Map(); for (const r of rs) { const k = r.quem || ''; if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };

// uma pergunta com todas as respostas (com nome quando quem vê tem direito)
function porPergunta(q, rs, nomes) {
  const tp = q.tipo || 'aberta';
  let resumo = '', itens = '';
  if (tp === 'aberta') itens = rs.filter((r) => r.t).map((r) => linha(r.quem, '', r.t)).join('');
  else if (tp === 'nota') {
    const m = med(rs.map((r) => r.n).filter((n) => n != null));
    resumo = `<div class="pqmed"><b>${m == null ? '—' : n1(m)}</b><span class="sm mut">média de 0 a 10</span></div>`;
    itens = nomes || rs.some((r) => r.t) ? rs.map((r) => linha(r.quem, `<b class="pqnota">${r.n ?? '—'}</b>`, r.t)).join('') : '';
  } else if (tp === 'opcao') {
    const esc1 = rs.filter((r) => r.i !== '_obs'), obs = rs.filter((r) => r.i === '_obs' && r.t);
    const cnt = (q.opcoes || []).map((o) => [o, esc1.filter((r) => r.t === o).length]), mx = Math.max(1, ...cnt.map(([, n]) => n));
    resumo = cnt.map(([o, n]) => barra(n, mx, o)).join('');
    itens = nomes ? [...agrupa(rs)].map(([nm, xs]) => linha(nm, `<span class="tag">${esc(xs.find((r) => r.i !== '_obs')?.t || '—')}</span>`, xs.find((r) => r.i === '_obs')?.t)).join('')
      : obs.map((r) => linha('', '', r.t)).join('');
  } else if (tp === 'notas') {
    const its = q.itens || [];
    resumo = its.map((it) => { const m = med(rs.filter((r) => r.i === it && r.n != null).map((r) => r.n)); return barra(m ?? 0, 10, it, m == null ? '—' : n1(m)); }).join('');
    if (nomes) {
      const ps = [...agrupa(rs)];
      itens = `<div class="scroll"><table class="t pqtab-t"><thead><tr><th>Agente</th>${its.map((it) => `<th class="n">${esc(it)}</th>`).join('')}<th>Justificativa</th></tr></thead><tbody>
        ${ps.map(([nm, xs]) => `<tr><td><b>${esc(nm)}</b></td>${its.map((it) => `<td class="n">${xs.find((r) => r.i === it)?.n ?? '—'}</td>`).join('')}<td class="pqjus">${esc(xs.find((r) => r.i === '_obs')?.t || '')}</td></tr>`).join('')}</tbody></table></div>`;
    } else itens = rs.filter((r) => r.i === '_obs' && r.t).map((r) => linha('', '', r.t)).join('');
  }
  const nResp = tp === 'aberta' ? rs.filter((r) => r.t).length : null;
  return `<div class="pqr"><div class="pqtit">${q.num}. ${esc(q.txt)}${nResp != null ? ` <span class="sm mut" style="font-weight:400">· ${nResp}</span>` : ''}</div>${resumo}${itens ? `<div class="pqlist">${itens}</div>` : ''}${!resumo && !itens ? '<p class="sm mut">Sem respostas.</p>' : ''}</div>`;
}

// a pesquisa inteira de cada agente, na ordem do formulário
function porAgente(p, Q, secs, podeDevolver) {
  const pessoas = new Map(), pids = new Map();
  for (const s of secs) for (const x of s.perg) for (const r of x.respostas || []) {
    if (!r.quem) continue;
    if (r.pid) pids.set(r.quem, r.pid);
    if (!pessoas.has(r.quem)) pessoas.set(r.quem, new Map());
    const k = x.k + '|' + (s.closer || ''), m = pessoas.get(r.quem);
    if (!m.has(k)) m.set(k, []); m.get(k).push(r);
  }
  const closers = secs.filter((s) => s.closer).map((s) => s.closer);
  const resp = (q, rs) => {
    if (!rs || !rs.length) return '<span class="sm mut">—</span>';
    const tp = q.tipo || 'aberta', obs = rs.find((r) => r.i === '_obs')?.t;
    if (tp === 'aberta') return `<span class="pqtx">${esc(rs[0].t || '—')}</span>`;
    if (tp === 'nota') return `<b class="pqnota">${rs[0].n ?? '—'}</b>${rs[0].t ? `<span class="pqtx">${esc(rs[0].t)}</span>` : ''}`;
    if (tp === 'opcao') return `<span class="tag">${esc(rs.find((r) => r.i !== '_obs')?.t || '—')}</span>${obs ? `<span class="pqtx">${esc(obs)}</span>` : ''}`;
    return `<div class="pqnotas-in">${(q.itens || []).map((it) => `<span>${esc(it)} <b class="pqnota">${rs.find((r) => r.i === it)?.n ?? '—'}</b></span>`).join('')}</div>${obs ? `<span class="pqtx">${esc(obs)}</span>` : ''}`;
  };
  const nomesOrd = [...pessoas.keys()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return nomesOrd.map((nm) => {
    const m = pessoas.get(nm);
    const corpo = p.perguntas.map((q0) => {
      const q = Q[q0.k];
      if (q.closer) {
        const ls = closers.filter((c) => m.has(q.k + '|' + c)).map((c) => `<div class="pqlin"><span class="pqchip cl">${esc(c)}</span>${resp(q, m.get(q.k + '|' + c))}</div>`).join('');
        return ls ? `<div class="pqr"><div class="pqtit">${q.num}. ${esc(q.txt)}</div>${ls}</div>` : '';
      }
      const rs = m.get(q.k + '|');
      return rs ? `<div class="pqr"><div class="pqtit">${q.num}. ${esc(q.txt)}</div><div class="pqlin">${resp(q, rs)}</div></div>` : '';
    }).join('');
    const dev = podeDevolver && pids.get(nm) ? `<div class="foot" style="justify-content:flex-start;margin-top:10px"><button class="btn s" data-pqdev="${pids.get(nm)}" data-nome="${esc(nm)}">Devolver para ${esc(nm.split(' ')[0])} refazer</button></div>` : '';
    return `<details class="card mb pqpes"><summary><b>${esc(nm)}</b></summary>${corpo}${dev}</details>`;
  }).join('') || '<div class="card"><div class="empty">Ainda não há respostas.</div></div>';
}

export function acoesPesquisas(e, ctx, render) {
  if (ctx.rota !== 'pesquisas') return;
  const t = e.target;
  if (e.type === 'input' || e.type === 'change') {
    const f = t.closest('#pqf'); if (!f) return;
    gravarRasc(f.dataset.pq, lerForm(f)); const p = L.find((x) => x.id === f.dataset.pq); if (p) marcarAbas(f, p);
    const q0 = t.closest('.pqfalta'); if (q0) { q0.classList.remove('pqfalta'); q0.querySelector('.pqfmsg')?.remove(); }
    return;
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
        if (falta) {
          const msg = semJus && (tp !== 'opcao' || v.o) && (tp !== 'notas' || !q.itens.some((it) => v.notas?.[it] == null)) ? `Falta a justificativa${sob}.` : `Falta responder esta pergunta${sob}.`;
          avisarFalta(t, key, msg); return;
        }
        lista.push({ k: q.k, closer_id: c?.id || null, texto: v.t || '', nota: v.n ?? null, notas: v.notas || null, ...(tp === 'opcao' ? { opcao: v.o } : {}) });
      }
    }
    // confirmação na própria tela (alguns navegadores bloqueiam a janela de confirmação e o envio não acontecia)
    const b = t.querySelector('.btn.p');
    t.querySelectorAll('.pqfalta').forEach((x) => { x.classList.remove('pqfalta'); x.querySelector('.pqfmsg')?.remove(); });
    if (!b.dataset.conf) { b.dataset.conf = '1'; b.textContent = 'Confirmar envio'; $('#pqe').innerHTML = '<span class="pqok-msg">Tudo respondido. Confira e clique em <b>Confirmar envio</b>. Depois de enviadas, as respostas não podem ser mudadas.</span>'; b.scrollIntoView({ block: 'center' }); return; }
    b.disabled = true; b.textContent = 'Enviando…';
    sb.rpc('responder_pesquisa', { p_id: id, p_resp: lista }).then(({ error }) => {
      b.disabled = false; b.textContent = 'Enviar respostas'; delete b.dataset.conf;
      if (error) { $('#pqe').textContent = 'Não foi possível enviar: ' + error.message; toast('Não foi possível enviar: ' + error.message); return; }
      limparRasc(id); UI.abrir = null; toast('Respostas enviadas. Obrigado!'); location.hash = 'feed';
    });
    return;
  }
  if (e.type !== 'click') return;
  const b = t.closest('button'); if (!b) return;
  if (b.dataset.pqtab != null && b.closest('#pqf')) { abaPq(b.closest('#pqf'), b.dataset.pqtab); return; }
  if (b.dataset.pqabrir) { UI.abrir = b.dataset.pqabrir; return render(); }
  if (b.dataset.pqver) { UI.ver = b.dataset.pqver; UI.pqaba = null; return render(); }
  if (b.dataset.pqlembrar) {
    b.disabled = true;
    sb.rpc('pesquisa_lembrar', { p_id: b.dataset.pqlembrar }).then(({ data, error }) => {
      b.disabled = false;
      if (error) return toast(error.message);
      b.textContent = 'Lembrete enviado'; toast(`Lembrete enviado para ${data} agente${data === 1 ? '' : 's'}.`);
    });
    return;
  }
  if (b.dataset.pqdev) {
    if (b.dataset.conf !== '1') { b.dataset.conf = '1'; b.textContent = `Confirmar: devolver para ${b.dataset.nome.split(' ')[0]}`; b.classList.add('p'); return; }
    b.disabled = true;
    sb.rpc('pesquisa_devolver', { p_id: UI.ver, p_perfil: b.dataset.pqdev }).then(({ error }) => {
      b.disabled = false;
      if (error) return toast(error.message);
      toast(`Questionário devolvido para ${b.dataset.nome}. As respostas dela(e) saíram dos resultados até reenviar.`); render();
    });
    return;
  }
  if (b.dataset.pqraba) { UI.pqaba = b.dataset.pqraba; return render(); }
  if (b.dataset.pqmodo) { UI.pqmodo = b.dataset.pqmodo; return render(); }
  if (b.hasAttribute('data-pqvoltar')) { UI.abrir = null; UI.ver = null; return render(); }
  if (b.dataset.pqaberta) {
    const [id, v] = b.dataset.pqaberta.split('|');
    if (v === '1' && !confirm('Abrir a pesquisa? Todos os agentes recebem um aviso para responder.')) return;
    if (v === '0' && !confirm('Encerrar a pesquisa? Os agentes param de ver e não podem mais responder.')) return;
    sb.from('pesquisas').update({ aberta: v === '1' }).eq('id', id).then(({ error }) => { if (error) return toast(error.message); toast(v === '1' ? 'Pesquisa aberta. Os agentes foram avisados.' : 'Pesquisa encerrada.'); render(); });
  }
}
