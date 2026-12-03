/* Ligações avulsas: STO e lideranças enviam e recebem gravações (boas, ruins, para treinamento).
   Não é feedback: o áudio de feedback fica no próprio card. */
import { sb } from '../sb.js';
import { $, esc, fdt, toast, modal, closeM } from '../ui.js';

const TIPOS = { boa: ['Ligação boa', 'ok'], ruim: ['Ligação ruim', 'co'], outra: ['Outra', 'ln'] };
const UI = { aba: 'rec' };
let L = [];

export async function contarNaoOuvidas(ctx) {
  if (!['admin', 'lider'].includes(ctx.perfil?.perfil)) return 0;
  const { count } = await sb.from('ligacoes').select('id', { count: 'exact', head: true }).eq('para', ctx.perfil.id).is('lida_em', null);
  return count || 0;
}

export async function paginaLigacoes(ctx) {
  const { data, error } = await sb.rpc('minhas_ligacoes');
  if (error) return `<div class="card">Não foi possível carregar as ligações: ${esc(error.message)}</div>`;
  L = data || [];
  const eu = ctx.perfil.id;
  const rec = L.filter((x) => x.para === eu);
  const env = []; const vistos = {};          // enviados: um item por envio, com todos os destinatários
  for (const x of L.filter((y) => y.de === eu)) {
    if (!vistos[x.envio]) { vistos[x.envio] = { ...x, dest: [] }; env.push(vistos[x.envio]); }
    vistos[x.envio].dest.push({ nome: x.para_nome, ouvida: !!x.lida_em });
  }
  const nao = rec.filter((x) => !x.lida_em).length;
  const tabs = `<div class="tabs" id="tlig"><button data-lv="rec" class="${UI.aba === 'rec' ? 'on' : ''}">Recebidas${nao ? ` · ${nao} nova${nao > 1 ? 's' : ''}` : ''}</button><button data-lv="env" class="${UI.aba === 'env' ? 'on' : ''}">Enviadas</button></div>`;
  const info = (x) => `<div class="row" style="gap:8px;flex-wrap:wrap"><span class="tag ${TIPOS[x.tipo][1]}">${TIPOS[x.tipo][0]}</span>${x.agente_nome ? `<span class="sm">Agente: <b>${esc(x.agente_nome)}</b></span>` : ''}<span class="sp"></span><span class="sm mut">${fdt(new Date(x.criado_em).toLocaleString('sv').replace(' ', 'T'))}</span></div>
    ${x.observacao ? `<p style="margin:10px 0 0;white-space:pre-wrap">${esc(x.observacao)}</p>` : ''}
    <div class="sm mut" style="margin-top:8px">${esc(x.nome_arquivo)}</div>`;
  const player = (x) => `<div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn s" data-ouvir="${x.id}">Ouvir</button><button class="btn s" data-baixar="${x.id}">Baixar</button><span data-pl="${x.id}" style="flex:1 1 260px"></span></div>`;
  const lista = UI.aba === 'rec'
    ? rec.map((x) => `<div class="card mb" ${x.lida_em ? '' : 'style="border-color:var(--co)"'}><div class="row mb" style="gap:8px"><b>De ${esc(x.de_nome)}</b>${x.lida_em ? '<span class="tag ln">ouvida</span>' : '<span class="tag co">nova</span>'}<span class="sp"></span>${x.lida_em ? '' : `<button class="btn s" data-lida="${x.id}">Marcar como ouvida</button>`}</div>${info(x)}${player(x)}</div>`).join('') || '<div class="card"><div class="empty">Nenhuma ligação recebida.</div></div>'
    : env.map((x) => `<div class="card mb"><div class="row mb" style="gap:8px;flex-wrap:wrap"><b>Para</b>${x.dest.map((d) => `<span class="tag ln">${esc(d.nome)}</span>`).join('')}<span class="sp"></span><button class="btn s" data-apagar="${x.envio}">Apagar envio</button></div>${info(x)}${player(x)}</div>`).join('') || '<div class="card"><div class="empty">Nenhuma ligação enviada.</div></div>';
  return `<div class="top"><div><h1>Ligações</h1><div class="sub">Gravações avulsas para treinamento e exemplos. Áudio de feedback fica no card do feedback.</div></div><button class="btn p" id="nlig">Enviar ligação</button></div>${tabs}${lista}`;
}

async function url(x, baixar) {
  const { data, error } = await sb.storage.from('ligacoes').createSignedUrl(x.arquivo, 3600, baixar ? { download: x.nome_arquivo } : undefined);
  if (error) { toast('Não foi possível abrir o áudio: ' + error.message); return null; }
  return data.signedUrl;
}
async function ouvida(ctx, x, render) {
  if (x.para !== ctx.perfil.id || x.lida_em) return;
  await sb.rpc('marcar_ligacao_ouvida', { p_id: x.id }); x.lida_em = new Date().toISOString(); ctx.naoOuvidas = Math.max(0, (ctx.naoOuvidas || 1) - 1);
  if (render) render();
}

async function formEnviar(ctx, render) {
  const [ds, ag] = await Promise.all([sb.rpc('destinatarios_ligacao'), sb.from('agentes').select('id, nome, equipe_id').eq('papel', 'agente').eq('ativo', true).order('nome')]);
  const dest = ds.data || [];
  if (!dest.length) return toast('Ainda não há outra conta de STO ou liderança para receber.');
  modal(`<h2>Enviar ligação</h2><form class="form" id="flig">
  <div class="f"><span>Para</span><div class="chips" style="margin-top:6px">${dest.map((d) => `<label class="chip nb" style="cursor:pointer"><input type="checkbox" name="lpara" value="${d.id}" style="margin:0 6px 0 0">${esc(d.nome)}${d.perfil === 'admin' ? ' · STO' : d.equipe ? ' · ' + esc(d.equipe) : ''}</label>`).join('')}</div></div>
  <div class="fr"><label class="f">Tipo<select id="ltipo">${Object.entries(TIPOS).map(([k, [n]]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
  <label class="f">Agente (opcional)<select id="lag"><option value="">—</option>${(ag.data || []).map((a) => `<option value="${a.id}">${esc(a.nome)}</option>`).join('')}</select></label></div>
  <label class="f">Áudio<input type="file" id="larq" accept="audio/*,.wav,.mp3,.ogg,.m4a,.gsm,.opus,.webm" required></label>
  <label class="f">Observação<textarea id="lobs" rows="3" placeholder="O que ouvir nessa ligação, para que usar…"></textarea></label>
  <div class="err" id="lerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Enviar</button></div></form>`);
  $('#flig').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = ev.submitter || $('#flig .btn.p'); const err = $('#lerr');
    const para = [...document.querySelectorAll('[name=lpara]:checked')].map((i) => i.value);
    const fa = $('#larq').files[0];
    if (!para.length) return (err.textContent = 'Escolha para quem enviar.');
    if (!fa) return (err.textContent = 'Anexe o áudio.');
    if (fa.size > 50 * 1024 * 1024) return (err.textContent = 'O arquivo passa de 50 MB.');
    btn.disabled = true; err.textContent = 'Enviando…';
    const envio = crypto.randomUUID();
    const path = `${ctx.perfil.id}/${envio}-${fa.name.replace(/[^\w.\-]+/g, '_')}`;
    const up = await sb.storage.from('ligacoes').upload(path, fa, { contentType: fa.type || 'audio/mpeg' });
    if (up.error) { btn.disabled = false; return (err.textContent = 'O áudio não subiu: ' + up.error.message); }
    const base = { envio, agente_id: $('#lag').value || null, tipo: $('#ltipo').value, observacao: $('#lobs').value.trim() || null, arquivo: path, nome_arquivo: fa.name };
    const { error } = await sb.from('ligacoes').insert(para.map((p) => ({ ...base, para: p })));
    if (error) { await sb.storage.from('ligacoes').remove([path]); btn.disabled = false; return (err.textContent = error.message); }
    closeM(); UI.aba = 'env'; await render(); toast(`Ligação enviada para ${para.length} pessoa${para.length > 1 ? 's' : ''}.`);
  });
}

export async function acoesLigacoes(e, ctx, render) {
  if (ctx.rota !== 'ligacoes' || e.type !== 'click') return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'nlig') return formEnviar(ctx, render);
  if (b.dataset.lv) { UI.aba = b.dataset.lv; return render(); }
  const x = L.find((y) => y.id === (b.dataset.ouvir || b.dataset.baixar || b.dataset.lida));
  if (b.dataset.lida && x) { await ouvida(ctx, x); return render(); }
  if (b.dataset.ouvir && x) {
    const u = await url(x); if (!u) return;
    const pl = document.querySelector(`[data-pl="${x.id}"]`);
    pl.innerHTML = `<audio controls autoplay src="${esc(u)}" style="width:100%;max-width:520px;vertical-align:middle"></audio>`;
    b.remove(); await ouvida(ctx, x);
    document.querySelector('.nav a[href="#ligacoes"] .bd')?.replaceWith(...(ctx.naoOuvidas ? [Object.assign(document.createElement('span'), { className: 'bd', textContent: ctx.naoOuvidas })] : []));
    return;
  }
  if (b.dataset.baixar && x) {
    const u = await url(x, true); if (!u) return;
    const a = Object.assign(document.createElement('a'), { href: u, download: x.nome_arquivo }); document.body.append(a); a.click(); a.remove();
    if (x.para === ctx.perfil.id && !x.lida_em) { await ouvida(ctx, x); render(); }
    return;
  }
  if (b.dataset.apagar) {
    const itens = L.filter((y) => y.envio === b.dataset.apagar);
    if (!confirm('Apagar este envio? Quem recebeu deixa de ter acesso ao áudio.')) return;
    const { error } = await sb.from('ligacoes').delete().eq('envio', b.dataset.apagar);
    if (error) return toast(error.message);
    if (itens[0]) await sb.storage.from('ligacoes').remove([itens[0].arquivo]);
    toast('Envio apagado.'); return render();
  }
}
