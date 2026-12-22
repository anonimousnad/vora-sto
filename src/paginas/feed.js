/* Feed: avisos (todos leem; STO, suporte, heads e diretoria publicam) e as pesquisas abertas. */
import { sb } from '../sb.js';
import { $, esc, toast, modal, closeM } from '../ui.js';

// estes perfis não precisam confirmar a leitura
const SEM_CONF = ['diretoria', 'financeiro', 'ti', 'lider'];
const PUBLICA = ['admin', 'suporte', 'lider', 'diretoria'];
let L = [], MEU = new Map(), NUM = new Map();
const svg = (d, fill) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="${fill || 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const CORACAO = '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>', CHECK = '<path d="M5 12.5l4.2 4.2L19 7"/>';
const quando = (iso) => {
  const d = new Date(iso), min = Math.round((Date.now() - d) / 6e4);
  if (min < 1) return 'agora'; if (min < 60) return `há ${min} min`;
  if (min < 24 * 60 && d.toDateString() === new Date().toDateString()) return `hoje, ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ' ·');
};
const iniciais = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
// texto simples com quebras de linha e links clicáveis
const corpo = (t) => esc(t).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>').replace(/\n/g, '<br>');
const hojeISO = () => new Date().toLocaleDateString('sv');

export async function paginaFeed(ctx) {
  const pub = PUBLICA.includes(ctx.perfil.perfil), eu = ctx.perfil.id, mod = ['admin', 'suporte', 'diretoria'].includes(ctx.perfil.perfil);
  const [{ data, error }, rr, nn, pq] = await Promise.all([
    sb.from('feed_avisos').select('*').order('criado_em', { ascending: false }).limit(200),
    sb.from('feed_reacoes').select('aviso_id, confirmou_em, curtiu').eq('perfil_id', eu),
    sb.rpc('feed_numeros'),
    sb.rpc('pesquisas_minhas').then((r) => r, () => ({ data: [] }))]);
  MEU = new Map((rr.data || []).map((r) => [r.aviso_id, r])); NUM = new Map((nn.data || []).map((n) => [n.aviso_id, n]));
  if (error) return `<div class="card">Não foi possível carregar o feed: ${esc(error.message)}</div>`;
  L = data || [];
  const hoje = hojeISO(), vencido = (a) => a.ate && a.ate < hoje;
  const ordem = [...L].sort((a, b) => (vencido(a) - vencido(b)) || (b.fixado - a.fixado) || b.criado_em.localeCompare(a.criado_em));
  const card = (a) => `<article class="card feedc ${a.importante ? 'imp' : ''} ${vencido(a) ? 'venc' : ''}">
      <header class="row" style="gap:10px"><span class="av">${esc(iniciais(a.autor_nome))}</span><div style="flex:1;min-width:0"><b class="sm">${esc(a.autor_nome || '—')}</b> <span class="sm mut">· ${esc(a.autor_rotulo || '')}</span><div class="sm mut">${quando(a.criado_em)}${a.editado_em ? ' · editado' : ''}${a.ate ? ` · ${vencido(a) ? 'venceu' : 'vale até'} ${a.ate.split('-').reverse().slice(0, 2).join('/')}` : ''}</div></div>
        ${a.fixado ? '<span class="tag fpin"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.8V4h6v6.8l3 3.2H6z"/></svg>fixado</span>' : ''}${a.importante ? '<span class="tag co">importante</span>' : ''}
        ${pub && (a.criado_por === eu || mod) ? `<button class="btn s" data-feded="${a.id}">Editar</button><button class="btn s" data-fedel="${a.id}">Apagar</button>` : ''}</header>
      <h2 class="feedt">${esc(a.titulo)}</h2><div class="feedx">${corpo(a.texto)}</div>${rodape(a)}</article>`;
  const rodape = (a) => {
    const m = MEU.get(a.id) || {}, n = NUM.get(a.id) || {}, meu = a.criado_por === eu;
    const curtir = `<button class="fdr ${m.curtiu ? 'on' : ''}" data-fedcur="${a.id}" ${meu ? 'disabled' : ''} title="${m.curtiu ? 'Descurtir' : 'Curtir'}">${svg(CORACAO, m.curtiu ? 'currentColor' : '')}<span>${n.curtidas || ''}</span></button>`;
    const conf = !a.pede_confirmacao || meu || SEM_CONF.includes(ctx.perfil.perfil) ? '' : m.confirmou_em ? `<span class="fdr ok">${svg(CHECK)}Leitura confirmada</span>` : `<button class="btn s p" data-fedconf="${a.id}">${svg(CHECK)} Confirmar leitura</button>`;
    const quem = pub && n.publico != null ? `<button class="lnk sm" data-fedquem="${a.id}">${a.pede_confirmacao ? `${n.confirmados} de ${n.publico} confirmaram` : 'Ver quem curtiu'}</button>` : '';
    return `<footer class="fdft">${curtir}${conf}<span class="sp"></span>${quem}</footer>`;
  };
  // pesquisas: ficam no feed enquanto estão abertas; as respondidas (agente) e os resultados ficam em "Pesquisas"
  // o papel vem do servidor (não da tela): agente só responde; ver resultados só para quem o servidor libera
  const PQ = pq.data || [], papel = PQ[0]?.papel || ctx.perfil.perfil, ehAg = papel === 'agente' || ctx.perfil.perfil === 'agente';
  const veRes = !ehAg && ['admin', 'diretoria', 'closer', 'lider'].includes(papel);
  const pesqCards = PQ.filter((x) => x.aberta && (ehAg ? !x.respondi : veRes)).map((x) => `<article class="card feedc imp pqfeed">
      <header class="row" style="gap:10px;align-items:center"><span class="av">${svg(CHECK)}</span><div style="flex:1"><b class="sm">Pesquisa</b> <span class="sm mut">· ${ehAg ? 'todas as perguntas são obrigatórias' : `${x.respostas} de ${x.publico} agentes responderam`}</span></div></header>
      <h2 class="feedt">${esc(x.titulo)}</h2><div class="feedx">${corpo(x.intro || '')}</div>
      <footer class="fdft"><span class="sp"></span>${ehAg ? `<a class="btn p s" href="#pesquisas" data-pqir="${x.id}|abrir">Responder</a>` : veRes ? `<a class="btn p s" href="#pesquisas" data-pqir="${x.id}|ver">Ver resultados</a>` : ''}</footer></article>`).join('');
  const nResp = PQ.filter((x) => x.respondi).length;
  const linkPq = ehAg ? (nResp ? `<a class="btn" href="#pesquisas">Pesquisas respondidas (${nResp})</a>` : '') : PQ.length ? '<a class="btn" href="#pesquisas">Pesquisas</a>' : '';
  return `<div class="top"><div><h1>Feed</h1><div class="sub">Avisos e pesquisas para toda a equipe.</div></div><div class="row" style="gap:8px">${linkPq}${pub ? '<button class="btn p" id="fednovo">Novo aviso</button>' : ''}</div></div>
    <div class="feedw">${pesqCards}${ordem.length ? ordem.map(card).join('') : '<div class="card"><div class="empty">Nenhum aviso publicado ainda.</div></div>'}
    ${pub && L.some(vencido) ? '<p class="sm mut">Avisos vencidos só aparecem para quem publica.</p>' : ''}</div>`;
}

function form(a, render) {
  modal(`<h2>${a ? 'Editar aviso' : 'Novo aviso'}</h2><form class="form" id="ffed">
    <label class="f">Título<input id="fedt" maxlength="120" required value="${esc(a?.titulo || '')}"></label>
    <label class="f">Mensagem<textarea id="fedx" rows="7" maxlength="4000" required>${esc(a?.texto || '')}</textarea></label>
    <div class="row" style="gap:16px;flex-wrap:wrap"><label class="row sm" style="gap:6px"><input type="checkbox" id="fedi" ${a?.importante ? 'checked' : ''}> Importante</label>
      <label class="row sm" style="gap:6px"><input type="checkbox" id="fedf" ${a?.fixado ? 'checked' : ''}> Fixar no topo</label>
      <label class="row sm" style="gap:6px"><input type="checkbox" id="fedc" ${a?.pede_confirmacao ? 'checked' : ''}> Pedir confirmação de leitura</label></div>
    <label class="f">Vale até (opcional)<input type="date" id="feda" min="${hojeISO()}" value="${a?.ate || ''}"><small class="mut">Depois dessa data o aviso sai do feed.</small></label>
    ${a ? '' : '<p class="sm mut">Todos recebem uma notificação quando o aviso é publicado.</p>'}
    <div class="err" id="federr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">${a ? 'Salvar' : 'Publicar'}</button></div></form>`, true);
  $('#ffed').onsubmit = async (ev) => {
    ev.preventDefault();
    const v = { titulo: $('#fedt').value.trim(), texto: $('#fedx').value.trim(), importante: $('#fedi').checked, fixado: $('#fedf').checked, pede_confirmacao: $('#fedc').checked, ate: $('#feda').value || null };
    if (!v.titulo || !v.texto) return ($('#federr').textContent = 'Preencha o título e a mensagem.');
    const b = ev.submitter; if (b) { b.disabled = true; b.textContent = a ? 'Salvando…' : 'Publicando…'; }
    const { error } = a ? await sb.from('feed_avisos').update(v).eq('id', a.id) : await sb.from('feed_avisos').insert(v);
    if (error) { if (b) { b.disabled = false; b.textContent = a ? 'Salvar' : 'Publicar'; } return ($('#federr').textContent = error.message); }
    closeM(); toast(a ? 'Aviso atualizado.' : 'Aviso publicado.'); render();
  };
}

export function acoesFeed(e, ctx, render) {
  if (ctx.rota !== 'feed' || e.type !== 'click') return;
  const cu = e.target.closest('[data-fedcur]'), co = e.target.closest('[data-fedconf]');
  if (cu || co) {
    const id = (cu || co).dataset.fedcur || (co || cu).dataset.fedconf, m = MEU.get(id) || {};
    (cu || co).disabled = true;
    sb.rpc('feed_reagir', cu ? { p_aviso: id, p_curtir: !m.curtiu } : { p_aviso: id, p_confirmar: true }).then(({ error }) => { if (error) toast(error.message); else if (co) toast('Leitura confirmada.'); render(); });
    return;
  }
  if (!PUBLICA.includes(ctx.perfil?.perfil)) return;
  const qm = e.target.closest('[data-fedquem]'); if (qm) return verQuem(L.find((x) => x.id === qm.dataset.fedquem), render);
  if (e.target.closest('#fednovo')) return form(null, render);
  const ed = e.target.closest('[data-feded]'); if (ed) return form(L.find((x) => x.id === ed.dataset.feded), render);
  const dl = e.target.closest('[data-fedel]');
  if (dl) {
    const a = L.find((x) => x.id === dl.dataset.fedel); if (!a) return;
    modal(`<h2>Apagar aviso</h2><p>"${esc(a.titulo)}" sai do feed de todos.</p><div class="foot"><button class="btn" data-close>Cancelar</button><button class="btn p" id="fedok">Apagar</button></div>`);
    $('#fedok').onclick = async () => { const { error } = await sb.from('feed_avisos').delete().eq('id', a.id); if (error) return toast(error.message); closeM(); toast('Aviso apagado.'); render(); };
  }
}

async function verQuem(a, render) {
  if (!a) return;
  const { data, error } = await sb.rpc('feed_quem', { p_aviso: a.id });
  if (error) return toast(error.message);
  const Q = data || [], conf = Q.filter((x) => x.confirmou_em), falta = Q.filter((x) => !x.confirmou_em), cur = Q.filter((x) => x.curtiu);
  const li = (x, extra) => `<div class="li"><div class="tx"><b class="sm">${esc(x.nome)}</b> <span class="sm mut">· ${esc(x.funcao)}</span></div>${x.curtiu ? `<span class="fdr on sm">${svg(CORACAO, 'currentColor')}</span>` : ''}${extra}</div>`;
  modal(`<h2>${esc(a.titulo)}</h2>
    ${a.pede_confirmacao ? `<p class="sm" style="margin-top:0"><b>${conf.length} de ${Q.length}</b> confirmaram a leitura · ${cur.length} curtida${cur.length === 1 ? '' : 's'}</p>
      ${falta.length ? `<h3>Faltam confirmar (${falta.length})</h3><div class="list">${falta.map((x) => li(x, '')).join('')}</div><div class="foot" style="justify-content:flex-start"><button class="btn s p" id="fedlem">Lembrar quem falta</button></div>` : '<p><span class="tag ok">Todos confirmaram</span></p>'}
      ${conf.length ? `<h3 style="margin-top:18px">Confirmaram</h3><div class="list">${conf.map((x) => li(x, `<span class="sm mut">${quando(x.confirmou_em)}</span>`)).join('')}</div>` : ''}`
    : `<p class="sm" style="margin-top:0">${cur.length} curtida${cur.length === 1 ? '' : 's'}. Este aviso não pede confirmação de leitura.</p>${cur.length ? `<div class="list">${cur.map((x) => li(x, '')).join('')}</div>` : ''}`}
    <div class="foot"><button class="btn" data-close>Fechar</button></div>`, true);
  const lb = $('#fedlem');
  if (lb) lb.onclick = async () => { lb.disabled = true; const { data: n, error: er } = await sb.rpc('feed_lembrar', { p_aviso: a.id }); if (er) { lb.disabled = false; return toast(er.message); } toast(`Lembrete enviado para ${n} pessoa${n === 1 ? '' : 's'}.`); };
}

if (!window.__pqir) { window.__pqir = true; document.addEventListener('click', (e) => { const a = e.target.closest?.('[data-pqir]'); if (a) { try { sessionStorage.setItem('sto.pq.ir', a.dataset.pqir); } catch { /* segue */ } } }, true); }
