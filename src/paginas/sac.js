/* SAC: o agente reporta o problema do cliente (e-mail, data de ativação, motivo) para o suporte.
   O suporte confirma o recebimento, responde, dá o prazo e diz se resolveu, se está em andamento ou se não resolveu.
   Se não resolveu, o agente reenvia para revisão e manda novas atualizações.
   Agente/closer vê só os próprios; suporte, heads, diretoria e STO veem todos, com o tempo de resposta e a efetividade. */
import { sb } from '../sb.js';
import { $, esc, fdy, toast, modal, closeM, lembrar } from '../ui.js';

const ST = {
  enviado: ['Aguardando o suporte', 'co'], revisao: ['Reenviado para revisão', 'co'], recebido: ['Recebido', 'ln'],
  andamento: ['Em andamento', 'yl'], nao_resolvido: ['Não resolvido', 'co'], resolvido: ['Resolvido', 'ok'],
};
const RESP = [['recebido', 'Recebido'], ['andamento', 'Em andamento'], ['resolvido', 'Resolvido'], ['nao_resolvido', 'Não resolvido']];
const UI = lembrar('sac', { aba: 'todos', vista: 'feed' }, ['aba', 'vista']);
let L = [], EV = [], NOMES = {};
const tag = (s) => `<span class="tag ${ST[s]?.[1] || ''}">${ST[s]?.[0] || s}</span>`;
const dh = (iso) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
const horas = (a, b) => (new Date(b) - new Date(a)) / 36e5;
const fmtH = (h) => (h == null ? '—' : h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${h.toFixed(1).replace('.', ',')} h` : `${(h / 24).toFixed(1).replace('.', ',')} dias`);
const ABAS = { abertos: (x) => ['enviado', 'revisao'].includes(x.status), andamento: (x) => ['recebido', 'andamento', 'nao_resolvido'].includes(x.status), resolvidos: (x) => x.status === 'resolvido', todos: () => true };

export async function paginaSac(ctx) {
  const pf = ctx.perfil.perfil, AUTOR = ['agente', 'closer'].includes(pf), GERE = ['suporte', 'admin'].includes(pf);
  const [s, e] = await Promise.all([
    sb.from('sac').select('*').order('criado_em', { ascending: false }).limit(1000),
    sb.from('sac_eventos').select('*').order('em').limit(5000),
  ]);
  if (s.error) return `<div class="card">Não foi possível carregar o SAC: ${esc(s.error.message)}</div>`;
  L = s.data || []; EV = e.data || [];
  const ids = [...new Set([...L.map((x) => x.perfil_id), ...EV.map((x) => x.autor)])];
  if (ids.length) { const { data } = await sb.rpc('sac_nomes'); NOMES = Object.fromEntries((data || []).map((p) => [p.id, p.nome])); }
  // ordem: os que esperam o suporte (mais antigo primeiro), depois os em andamento (prazo mais perto), depois os resolvidos (mais recente)
  const grupo = (x) => (['enviado', 'revisao'].includes(x.status) ? 0 : x.status === 'resolvido' ? 2 : 1);
  L.sort((a, b) => grupo(a) - grupo(b) || (grupo(a) === 0 ? a.criado_em.localeCompare(b.criado_em) : grupo(a) === 1 ? String(a.prazo || '9999').localeCompare(String(b.prazo || '9999')) || a.criado_em.localeCompare(b.criado_em) : b.criado_em.localeCompare(a.criado_em)));
  const cont = Object.fromEntries(Object.entries(ABAS).map(([k, f]) => [k, L.filter(f).length]));
  const lista = L.filter(ABAS[UI.aba] || ABAS.todos);
  // feed: cada SAC é um post, com a conversa logo abaixo
  const ini = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const quando = (iso) => { const m = (Date.now() - new Date(iso)) / 6e4; return m < 60 ? `há ${Math.max(1, Math.round(m))} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : dh(iso); };
  const TIPO = { resposta: 'Suporte', atualizacao: 'Atualização', reenvio: 'Reenviado para revisão' };
  const card = (x) => {
    const ev = EV.filter((e) => e.sac_id === x.id), dono = x.perfil_id === ctx.perfil.id;
    const bolha = (e) => `<div class="sacb ${e.tipo === 'resposta' ? 'sup' : ''}"><div class="sm"><b>${esc(TIPO[e.tipo])}${e.tipo === 'resposta' && NOMES[e.autor] ? ' · ' + esc(NOMES[e.autor]) : ''}</b> <span class="mut">· ${quando(e.em)}</span>${e.status ? ' ' + tag(e.status) : ''}${e.prazo ? ` <span class="sm">prazo <b>${fdy(e.prazo)}</b></span>` : ''}</div>${e.texto ? `<div class="sactx">${esc(e.texto)}</div>` : ''}</div>`;
    const acoes = [GERE ? `<button class="btn s p" data-sac="${x.id}">Responder</button>` : '', dono && x.status !== 'resolvido' ? `<button class="btn s" data-sac="${x.id}">Atualizar</button>` : '', dono && !['enviado', 'revisao'].includes(x.status) ? `<button class="btn s" data-sac="${x.id}">Reenviar para revisão</button>` : ''].join('');
    return `<article class="card mb sacp">
      <header class="row" style="gap:10px;align-items:flex-start"><span class="av">${esc(ini(NOMES[x.perfil_id]))}</span><div style="flex:1;min-width:0"><div class="row" style="gap:8px;flex-wrap:wrap"><b>${esc(NOMES[x.perfil_id] || 'Agente')}</b><span class="sm mut">${quando(x.criado_em)}</span><span class="sp"></span>${tag(x.status)}${x.reenvios ? `<span class="tag co">${x.reenvios}× reenviado</span>` : ''}</div>
        <div class="sm" style="margin-top:2px"><b>${esc(x.cliente_email)}</b>${x.data_ativacao ? ` <span class="mut">· ativação ${fdy(x.data_ativacao)}</span>` : ''}${x.prazo && x.status !== 'resolvido' ? ` · prazo <b>${fdy(x.prazo)}</b>` : ''}</div></div></header>
      <div class="sactx" style="margin:10px 0 0">${esc(x.motivo)}</div>
      ${ev.length ? `<div class="sacth">${ev.map(bolha).join('')}</div>` : ''}
      ${acoes ? `<footer class="row" style="gap:8px;margin-top:12px;justify-content:flex-end">${acoes}</footer>` : ''}</article>`;
  };
  const top = `<div class="top"><div><h1>SAC</h1><div class="sub">${AUTOR ? 'Reporte aqui o problema do cliente para o suporte e acompanhe a resposta.' : 'Problemas de clientes reportados pelos agentes.'}</div></div>${AUTOR ? '<div class="ctrls"><button class="btn p" id="sacnovo">Novo SAC</button></div>' : ''}</div>`;
  const vista = AUTOR ? 'feed' : UI.vista;
  const topo = AUTOR ? '' : `<div class="tabs mb">${[['feed', 'Solicitações'], ['dados', 'Indicadores']].map(([k, n]) => `<button class="tab ${vista === k ? 'on' : ''}" data-sacvista="${k}">${n}</button>`).join('')}</div>`;
  if (vista === 'dados') return `${top}${topo}${painel() || '<div class="card"><div class="empty">Ainda não há SAC para medir.</div></div>'}`;
  const filtros = `<div class="seg" style="flex-wrap:wrap;margin-bottom:12px">${[['todos', 'Todos'], ['abertos', 'Aguardando resposta'], ['andamento', 'Respondidos'], ['resolvidos', 'Resolvidos']].map(([k, n]) => `<button class="${UI.aba === k ? 'on' : ''}" data-sacaba="${k}">${n} · ${cont[k]}</button>`).join('')}</div>`;
  return `${top}${topo}<div class="sacfeed">${filtros}${lista.length ? lista.map(card).join('') : '<div class="card mb"><div class="empty">Nenhum SAC aqui.</div></div>'}</div>`;
}

/* tempo até a primeira resposta do suporte e efetividade (resolvidos sem precisar reenviar) */
function painel() {
  if (!L.length) return '';
  const resp = L.filter((x) => x.respondido_em), res = L.filter((x) => x.status === 'resolvido');
  const media = resp.length ? resp.reduce((s, x) => s + horas(x.criado_em, x.respondido_em), 0) / resp.length : null;
  const efet = res.length ? Math.round((res.filter((x) => !x.reenvios).length / res.length) * 100) : null;
  const semResp = L.filter((x) => !x.respondido_em).length;
  const kpi = (l, v, n, cls = '') => `<div class="kpi ${cls}"><div class="l">${l}</div><div class="v">${v}</div>${n ? `<div class="n">${n}</div>` : ''}</div>`;
  // últimas 8 semanas (segunda a domingo), pela data de abertura
  const seg = (d) => { const x = new Date(d); const w = (x.getDay() + 6) % 7; x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - w); return x; };
  const s0 = seg(new Date()); const sem = [...Array(8)].map((_, i) => { const a = new Date(s0); a.setDate(a.getDate() - (7 - i) * 7); return a; });
  const dados = sem.map((a) => { const b = new Date(a); b.setDate(b.getDate() + 7); const g = L.filter((x) => new Date(x.criado_em) >= a && new Date(x.criado_em) < b);
    const r = g.filter((x) => x.respondido_em), z = g.filter((x) => x.status === 'resolvido');
    return { rot: a.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }), n: g.length, h: r.length ? r.reduce((s, x) => s + horas(x.criado_em, x.respondido_em), 0) / r.length : null, ef: z.length ? (z.filter((x) => !x.reenvios).length / z.length) * 100 : null }; });
  const W = 640, H = 170, X0 = 44, BW = (W - X0 - 10) / 8, maxH = Math.max(1, ...dados.map((d) => d.h || 0));
  const barras = dados.map((d, i) => { const x = X0 + i * BW + 6, w = BW - 12, hgt = d.h != null ? (d.h / maxH) * (H - 50) : 0, y = H - 30 - hgt;
    return `${d.h != null ? `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${hgt.toFixed(1)}" rx="3" fill="#6E6E7A"><title>${d.rot}: ${fmtH(d.h)} até a resposta (${d.n} SAC)</title></rect><text x="${(x + w / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" font-size="11" fill="var(--ink)">${fmtH(d.h)}</text>` : ''}
      <text x="${(x + w / 2).toFixed(1)}" y="${H - 14}" text-anchor="middle" font-size="11" fill="var(--mut,#777)">${d.rot}</text>`; }).join('');
  const pontos = dados.map((d, i) => (d.ef != null ? [X0 + i * BW + BW / 2, 14 + (1 - d.ef / 100) * (H - 64), d.ef] : null));
  const linha = pontos.filter(Boolean).map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const efSvg = pontos.filter(Boolean).map(([x, y, v]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="#FF5A3C"><title>Efetividade: ${Math.round(v)}%</title></circle>`).join('');
  const graf = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;display:block" role="img" aria-label="Tempo de resposta e efetividade por semana">${barras}${linha ? `<polyline points="${linha}" fill="none" stroke="#FF5A3C" stroke-width="2"/>` : ''}${efSvg}<text x="0" y="12" font-size="10" fill="var(--mut,#777)">100%</text><text x="0" y="${H - 52}" font-size="10" fill="var(--mut,#777)">0%</text></svg>
    <div class="row sm mut" style="gap:14px;margin-top:6px"><span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#6E6E7A"></i> Tempo até a primeira resposta</span><span><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#FF5A3C"></i> Efetividade (resolvidos sem reenvio)</span><span>semanas pela data de abertura</span></div>`;
  return `<div class="kpis mb" style="grid-template-columns:repeat(auto-fit,minmax(10em,1fr))">${kpi('Tempo médio de resposta', fmtH(media), `${resp.length} SAC respondidos`, 'hl')}${kpi('Efetividade', efet == null ? '—' : efet + '%', `${res.length} resolvidos · ${res.filter((x) => x.reenvios).length} precisaram de reenvio`)}${kpi('Sem resposta', semResp, semResp ? 'aguardando o suporte' : 'tudo respondido', semResp ? 'al' : '')}</div>
    <div class="card mb"><h2>Tempo de resposta e efetividade</h2>${graf}</div>`;
}

function formNovo(render) {
  modal(`<h2>Novo SAC</h2><form class="form" id="fsac">
    <label class="f">E-mail do cliente<input type="email" id="sace" required maxlength="200" autocomplete="off"></label>
    <label class="f">Data de ativação<input type="date" id="sacd"></label>
    <label class="f">Motivo da solicitação<textarea id="sacm" rows="5" required maxlength="4000" placeholder="Descreva o problema do cliente"></textarea></label>
    <div class="err" id="sacerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Enviar para o suporte</button></div></form>`);
  $('#fsac').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const b = ev.target.querySelector('.btn.p'); b.disabled = true;
    const { error } = await sb.from('sac').insert({ cliente_email: $('#sace').value.trim().toLowerCase(), data_ativacao: $('#sacd').value || null, motivo: $('#sacm').value.trim(), status: 'enviado' });
    if (error) { b.disabled = false; return ($('#sacerr').textContent = error.message); }
    closeM(); UI.aba = 'abertos'; await render(); toast('SAC enviado para o suporte.');
  });
}

function detalhe(ctx, render, id) {
  const x = L.find((y) => y.id === id); if (!x) return;
  const pf = ctx.perfil.perfil, GERE = ['suporte', 'admin'].includes(pf), DONO = x.perfil_id === ctx.perfil.id;
  const ev = EV.filter((e) => e.sac_id === id);
  const TIPO = { resposta: 'Suporte', atualizacao: 'Atualização do agente', reenvio: 'Reenviado para revisão' };
  const linha = (quem, em, txt, extra = '') => `<div class="sec" style="border-left:3px solid var(--ln);padding-left:10px;margin:10px 0"><div class="sm"><b>${esc(quem)}</b> <span class="mut">· ${dh(em)}</span> ${extra}</div>${txt ? `<div style="white-space:pre-wrap;margin-top:4px">${esc(txt)}</div>` : ''}</div>`;
  const hist = linha(`Aberto por ${NOMES[x.perfil_id] || 'agente'}`, x.criado_em, x.motivo)
    + ev.map((e) => linha(`${TIPO[e.tipo]}${e.tipo === 'resposta' ? ' · ' + (NOMES[e.autor] || '') : ''}`, e.em, e.texto, `${e.status ? tag(e.status) : ''}${e.prazo ? ` <span class="sm">prazo ${fdy(e.prazo)}</span>` : ''}`)).join('');
  const podeReenviar = DONO && !['enviado', 'revisao'].includes(x.status);
  const podeAtualizar = DONO && x.status !== 'resolvido';
  const formSup = GERE ? `<form class="form" id="fsacr" style="margin-top:14px;border-top:1px solid var(--ln);padding-top:12px"><h3 style="margin:0">Responder</h3>
    <div class="fr"><label class="f">Situação<select id="sacrs">${RESP.map(([k, n]) => `<option value="${k}" ${(x.status === k || (['enviado', 'revisao'].includes(x.status) && k === 'recebido')) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="f">Prazo para resolver<input type="date" id="sacrp" value="${x.prazo || ''}"></label></div>
    <label class="f">Resposta para o agente<textarea id="sacrt" rows="3" maxlength="4000"></textarea></label>
    <div class="err" id="sacrerr"></div><div class="foot"><button class="btn p">Enviar resposta</button></div></form>` : '';
  const formAg = podeAtualizar || podeReenviar ? `<form class="form" id="fsaca" style="margin-top:14px;border-top:1px solid var(--ln);padding-top:12px"><h3 style="margin:0">${podeReenviar ? 'Nova atualização ou reenvio' : 'Nova atualização'}</h3>
    <label class="f">O que mudou<textarea id="sacat" rows="3" required maxlength="4000" placeholder="Ex.: o cliente continua sem acesso"></textarea></label>
    <div class="err" id="sacaerr"></div><div class="foot">${podeAtualizar ? '<button class="btn" data-modo="atualizacao">Enviar atualização</button>' : ''}${podeReenviar ? '<button class="btn p" data-modo="reenvio">Reenviar para revisão</button>' : ''}</div></form>` : '';
  modal(`<h2 style="margin-bottom:4px">${esc(x.cliente_email)}</h2><div class="row" style="gap:8px;flex-wrap:wrap">${tag(x.status)}${x.prazo && x.status !== 'resolvido' ? `<span class="sm">prazo <b>${fdy(x.prazo)}</b></span>` : ''}${x.data_ativacao ? `<span class="sm mut">ativação ${fdy(x.data_ativacao)}</span>` : ''}${x.respondido_em ? `<span class="sm mut">1ª resposta em ${fmtH(horas(x.criado_em, x.respondido_em))}</span>` : ''}</div>
    ${hist}${formSup}${formAg}`, true);
  $('#fsacr')?.addEventListener('submit', async (e) => {
    e.preventDefault(); const st = $('#sacrs').value, prazo = $('#sacrp').value || null, txt = $('#sacrt').value.trim();
    if (st !== 'resolvido' && st !== 'recebido' && !prazo) return ($('#sacrerr').textContent = 'Informe o prazo para resolver.');
    const u = await sb.from('sac').update({ status: st, prazo }).eq('id', id);
    if (u.error) return ($('#sacrerr').textContent = u.error.message);
    const i = await sb.from('sac_eventos').insert({ sac_id: id, tipo: 'resposta', texto: txt || null, status: st, prazo });
    if (i.error) return ($('#sacrerr').textContent = i.error.message);
    closeM(); await render(); toast('Resposta enviada ao agente.');
  });
  $('#fsaca')?.addEventListener('submit', (e) => e.preventDefault());
  document.querySelectorAll('#fsaca [data-modo]').forEach((b) => b.addEventListener('click', async (e) => {
    e.preventDefault(); const txt = $('#sacat').value.trim(); if (!txt) return ($('#sacaerr').textContent = 'Escreva a atualização.');
    const modo = b.dataset.modo;
    if (modo === 'reenvio') { const u = await sb.from('sac').update({ status: 'revisao' }).eq('id', id); if (u.error) return ($('#sacaerr').textContent = u.error.message); }
    const i = await sb.from('sac_eventos').insert({ sac_id: id, tipo: modo, texto: txt });
    if (i.error) return ($('#sacaerr').textContent = i.error.message);
    closeM(); await render(); toast(modo === 'reenvio' ? 'SAC reenviado para revisão.' : 'Atualização enviada.');
  }));
}

export function acoesSac(e, ctx, render) {
  if (ctx.rota !== 'sac' || e.type !== 'click') return;
  if (e.target.closest('#sacnovo')) return formNovo(render);
  const a = e.target.closest('[data-sacaba]'); if (a) { UI.aba = a.dataset.sacaba; return render(); }
  const v = e.target.closest('[data-sacvista]'); if (v) { UI.vista = v.dataset.sacvista; return render(); }
  const c = e.target.closest('[data-sac]'); if (c) return detalhe(ctx, render, c.dataset.sac);
}
