/* Feed de avisos: todos leem; STO, suporte, heads e diretoria publicam (com destaque "importante", fixar no topo e data de validade). */
import { sb } from '../sb.js';
import { $, esc, toast, modal, closeM } from '../ui.js';

const PUBLICA = ['admin', 'suporte', 'lider', 'diretoria'];
let L = [];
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
  const { data, error } = await sb.from('feed_avisos').select('*').order('criado_em', { ascending: false }).limit(200);
  if (error) return `<div class="card">Não foi possível carregar o feed: ${esc(error.message)}</div>`;
  L = data || [];
  const hoje = hojeISO(), vencido = (a) => a.ate && a.ate < hoje;
  const ordem = [...L].sort((a, b) => (vencido(a) - vencido(b)) || (b.fixado - a.fixado) || b.criado_em.localeCompare(a.criado_em));
  const card = (a) => `<article class="card feedc ${a.importante ? 'imp' : ''} ${vencido(a) ? 'venc' : ''}">
      <header class="row" style="gap:10px"><span class="av">${esc(iniciais(a.autor_nome))}</span><div style="flex:1;min-width:0"><b class="sm">${esc(a.autor_nome || '—')}</b> <span class="sm mut">· ${esc(a.autor_rotulo || '')}</span><div class="sm mut">${quando(a.criado_em)}${a.editado_em ? ' · editado' : ''}${a.ate ? ` · ${vencido(a) ? 'venceu' : 'vale até'} ${a.ate.split('-').reverse().slice(0, 2).join('/')}` : ''}</div></div>
        ${a.fixado ? '<span class="tag fpin"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.8V4h6v6.8l3 3.2H6z"/></svg>fixado</span>' : ''}${a.importante ? '<span class="tag co">importante</span>' : ''}
        ${pub && (a.criado_por === eu || mod) ? `<button class="btn s" data-feded="${a.id}">Editar</button><button class="btn s" data-fedel="${a.id}">Apagar</button>` : ''}</header>
      <h2 class="feedt">${esc(a.titulo)}</h2><div class="feedx">${corpo(a.texto)}</div></article>`;
  return `<div class="top"><div><h1>Feed de avisos</h1><div class="sub">Comunicados para toda a equipe.</div></div>${pub ? '<button class="btn p" id="fednovo">Novo aviso</button>' : ''}</div>
    <div class="feedw">${ordem.length ? ordem.map(card).join('') : '<div class="card"><div class="empty">Nenhum aviso publicado ainda.</div></div>'}
    ${pub && L.some(vencido) ? '<p class="sm mut">Avisos vencidos só aparecem para quem publica.</p>' : ''}</div>`;
}

function form(a, render) {
  modal(`<h2>${a ? 'Editar aviso' : 'Novo aviso'}</h2><form class="form" id="ffed">
    <label class="f">Título<input id="fedt" maxlength="120" required value="${esc(a?.titulo || '')}"></label>
    <label class="f">Mensagem<textarea id="fedx" rows="7" maxlength="4000" required>${esc(a?.texto || '')}</textarea></label>
    <div class="row" style="gap:16px;flex-wrap:wrap"><label class="row sm" style="gap:6px"><input type="checkbox" id="fedi" ${a?.importante ? 'checked' : ''}> Importante</label>
      <label class="row sm" style="gap:6px"><input type="checkbox" id="fedf" ${a?.fixado ? 'checked' : ''}> Fixar no topo</label></div>
    <label class="f">Vale até (opcional)<input type="date" id="feda" min="${hojeISO()}" value="${a?.ate || ''}"><small class="mut">Depois dessa data o aviso sai do feed.</small></label>
    ${a ? '' : '<p class="sm mut">Todos recebem uma notificação quando o aviso é publicado.</p>'}
    <div class="err" id="federr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">${a ? 'Salvar' : 'Publicar'}</button></div></form>`, true);
  $('#ffed').onsubmit = async (ev) => {
    ev.preventDefault();
    const v = { titulo: $('#fedt').value.trim(), texto: $('#fedx').value.trim(), importante: $('#fedi').checked, fixado: $('#fedf').checked, ate: $('#feda').value || null };
    if (!v.titulo || !v.texto) return ($('#federr').textContent = 'Preencha o título e a mensagem.');
    const b = ev.submitter; if (b) { b.disabled = true; b.textContent = a ? 'Salvando…' : 'Publicando…'; }
    const { error } = a ? await sb.from('feed_avisos').update(v).eq('id', a.id) : await sb.from('feed_avisos').insert(v);
    if (error) { if (b) { b.disabled = false; b.textContent = a ? 'Salvar' : 'Publicar'; } return ($('#federr').textContent = error.message); }
    closeM(); toast(a ? 'Aviso atualizado.' : 'Aviso publicado.'); render();
  };
}

export function acoesFeed(e, ctx, render) {
  if (ctx.rota !== 'feed' || e.type !== 'click' || !PUBLICA.includes(ctx.perfil?.perfil)) return;
  if (e.target.closest('#fednovo')) return form(null, render);
  const ed = e.target.closest('[data-feded]'); if (ed) return form(L.find((x) => x.id === ed.dataset.feded), render);
  const dl = e.target.closest('[data-fedel]');
  if (dl) {
    const a = L.find((x) => x.id === dl.dataset.fedel); if (!a) return;
    modal(`<h2>Apagar aviso</h2><p>"${esc(a.titulo)}" sai do feed de todos.</p><div class="foot"><button class="btn" data-close>Cancelar</button><button class="btn p" id="fedok">Apagar</button></div>`);
    $('#fedok').onclick = async () => { const { error } = await sb.from('feed_avisos').delete().eq('id', a.id); if (error) return toast(error.message); closeM(); toast('Aviso apagado.'); render(); };
  }
}
