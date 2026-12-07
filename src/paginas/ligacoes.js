/* Ligações avulsas: STO e lideranças enviam e recebem gravações (boas, ruins, para treinamento) e guardam numa pasta com subpastas.
   Não é feedback: o áudio de feedback fica no próprio card.
   Na pasta, a ligação é a linha sem destinatário (para = null); enviar cria as linhas dos destinatários e ela continua na pasta. */
import { sb } from '../sb.js';
import { $, esc, fdt, toast, modal, closeM } from '../ui.js';

const TIPOS = { boa: ['Ligação boa', 'ok'], ruim: ['Ligação ruim', 'co'], outra: ['Outra', 'ln'] };
const UI = { aba: 'rec', sub: '' };          // sub: '' todas · 'raiz' sem subpasta · id da subpasta
let L = [], PASTAS = [];
let URLS = {};
const TR = { ativo: null, msg: '', worker: null };      // uma transcrição por vez
const vel = () => { try { return +localStorage.getItem('sto_vel') || 1; } catch { return 1; } };
const ACEITA = 'audio/*,.wav,.mp3,.ogg,.m4a,.gsm,.opus,.webm';
const semExt = (n) => n.replace(/\.[^.]+$/, '');

export async function contarNaoOuvidas(ctx) {
  if (!['admin', 'lider'].includes(ctx.perfil?.perfil) || ctx.rota === 'ligacoes') return 0;   // na própria página tudo fica visto
  const { data } = await sb.rpc('ligacoes_novas');
  return Number(data) || 0;
}

// cada áudio começa na velocidade escolhida por último
document.addEventListener('loadedmetadata', (e) => { if (e.target.matches?.('audio[data-au]')) e.target.playbackRate = vel(); }, true);
// tocar um áudio pausa os outros
document.addEventListener('play', (e) => { if (e.target.matches?.('audio[data-au]')) document.querySelectorAll('audio[data-au]').forEach((a) => a !== e.target && a.pause()); }, true);

export async function paginaLigacoes(ctx) {
  const [lg, ps] = await Promise.all([sb.rpc('minhas_ligacoes'), sb.from('ligacoes_pastas').select('*').order('nome')]);
  if (lg.error) return `<div class="card">Não foi possível carregar as ligações: ${esc(lg.error.message)}</div>`;
  L = lg.data || []; PASTAS = ps.data || [];
  if (UI.sub && UI.sub !== 'raiz' && !PASTAS.some((p) => p.id === UI.sub)) UI.sub = '';
  const eu = ctx.perfil.id;
  const arqs = [...new Set(L.map((x) => x.arquivo))];       // links temporários para tocar direto na página
  URLS = {};
  if (arqs.length) { const { data: us } = await sb.storage.from('ligacoes').createSignedUrls(arqs, 4 * 3600); for (const u of us || []) if (u.signedUrl) URLS[u.path] = u.signedUrl; }
  if (L.some((x) => (x.para === eu && !x.lida_em) || (x.de === eu && x.respondida_em && !x.resposta_vista))) sb.rpc('marcar_ligacoes_vistas').then(() => {});
  const rec = L.filter((x) => x.para === eu);
  const meus = []; const vistos = {};          // um item por envio: destinatários e, se houver, a linha da pasta
  for (const x of L.filter((y) => y.de === eu)) {
    if (!vistos[x.envio]) { vistos[x.envio] = { ...x, dest: [], pasta: null }; meus.push(vistos[x.envio]); }
    const v = vistos[x.envio];
    if (x.para) v.dest.push({ nome: x.para_nome, resp: x.resposta, em: x.respondida_em, nova: !!x.respondida_em && !x.resposta_vista });
    else v.pasta = { id: x.id, pasta_id: x.pasta_id };
  }
  const pasta = meus.filter((x) => x.pasta), envd = meus.filter((x) => x.dest.length);
  const nao = rec.filter((x) => !x.lida_em).length, nr = envd.reduce((n, x) => n + x.dest.filter((d) => d.nova).length, 0);
  const tabs = `<div class="tabs" id="tlig"><button data-lv="rec" class="${UI.aba === 'rec' ? 'on' : ''}">Recebidas${nao ? ` · ${nao} nova${nao > 1 ? 's' : ''}` : ''}</button><button data-lv="env" class="${UI.aba === 'env' ? 'on' : ''}">Enviadas${nr ? ` · ${nr} resposta${nr > 1 ? 's' : ''}` : ''}</button><button data-lv="pasta" class="${UI.aba === 'pasta' ? 'on' : ''}">Pasta${pasta.length ? ` · ${pasta.length}` : ''}</button></div>`;
  const hora = (iso) => fdt(new Date(iso).toLocaleString('sv').replace(' ', 'T'));
  const info = (x) => `${x.titulo ? `<div style="font-size:16px;font-weight:600;margin-bottom:8px">${esc(x.titulo)}</div>` : ''}<div class="row" style="gap:8px;flex-wrap:wrap"><span class="tag ${TIPOS[x.tipo][1]}">${TIPOS[x.tipo][0]}</span>${x.agente_nome ? `<span class="sm">Agente: <b>${esc(x.agente_nome)}</b></span>` : ''}<span class="sp"></span><span class="sm mut">${hora(x.criado_em)}</span></div>
    ${x.observacao ? `<p style="margin:10px 0 0;white-space:pre-wrap">${esc(x.observacao)}</p>` : ''}
    <div class="sm mut" style="margin-top:8px">${esc(x.nome_arquivo)}</div>`;
  const responder = (x) => x.resposta
    ? `<div class="sm" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--ln)"><span class="mut">Sua resposta · ${hora(x.respondida_em)}</span><div style="white-space:pre-wrap;margin-top:3px">${esc(x.resposta)}</div></div>`
    : `<div class="row" style="gap:8px;margin-top:12px;padding-top:10px;border-top:1px solid var(--ln);flex-wrap:wrap"><button class="btn s" data-rok="${x.id}">Recebido, obrigado(a)!</button><button class="btn s" data-rmsg="${x.id}">Responder</button><span class="sm mut">Opcional</span></div><div data-rbox="${x.id}"></div>`;
  const VELS = [1, 1.25, 1.5, 2];
  const trans = (x) => x.transcricao
    ? `<details class="ltr"><summary>Transcrição</summary><div class="ltx">${esc(x.transcricao)}</div><div class="row" style="gap:8px;margin-top:8px"><button class="btn s" data-copiar="${x.id}">Copiar</button><span class="sm mut">Feita automaticamente; pode ter erros em nomes e termos.</span></div></details>`
    : `<div class="row" style="gap:8px;margin-top:10px"><button class="btn s" data-trans="${x.id}" ${TR.ativo ? 'disabled' : ''}>Transcrever</button><span class="sm mut" data-trst="${x.id}">${TR.ativo === x.envio ? esc(TR.msg) : ''}</span></div>`;
  const player = (x, pre = 'metadata') => `<div class="lpl"><audio controls preload="${pre}" src="${esc(URLS[x.arquivo] || '')}" data-au="${x.id}"></audio>
    <div class="lvel" role="group" aria-label="Velocidade">${VELS.map((v) => `<button class="${v === vel() ? 'on' : ''}" data-vel="${v}">${String(v).replace('.', ',')}x</button>`).join('')}</div>
    <button class="btn s" data-baixar="${x.id}">Baixar</button></div>${trans(x)}`;
  const respostas = (x) => x.dest.filter((d) => d.resp).map((d) => `<div class="sm" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--ln)"><b>${esc(d.nome)}</b> respondeu${d.nova ? ' <span class="tag co">nova</span>' : ''} <span class="mut">· ${hora(d.em)}</span><div style="white-space:pre-wrap;margin-top:3px">${esc(d.resp)}</div></div>`).join('');
  const optPastas = (sel) => `<option value="">Sem subpasta</option>${PASTAS.map((p) => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}`;

  let corpo = '';
  if (UI.aba === 'rec') {
    corpo = rec.map((x) => `<div class="card mb" ${x.lida_em ? '' : 'style="border-color:var(--co)"'}><div class="row mb" style="gap:8px"><b>De ${esc(x.de_nome)}</b>${x.lida_em ? '' : '<span class="tag co">nova</span>'}</div>${info(x)}${player(x)}${responder(x)}</div>`).join('') || '<div class="card"><div class="empty">Nenhuma ligação recebida.</div></div>';
  } else if (UI.aba === 'env') {
    corpo = envd.map((x) => `<div class="card mb"><div class="row mb" style="gap:8px;flex-wrap:wrap"><b>Para</b>${x.dest.map((d) => `<span class="tag ln">${esc(d.nome)}</span>`).join('')}${x.pasta ? '<span class="sm mut">· também na pasta</span>' : ''}<span class="sp"></span><button class="btn s" data-encam="${x.envio}">Enviar para…</button><button class="btn s" data-apagar="${x.envio}">Apagar envio</button></div>${info(x)}${player(x)}${respostas(x)}</div>`).join('') || '<div class="card"><div class="empty">Nenhuma ligação enviada.</div></div>';
  } else {
    const n = (f) => pasta.filter(f).length;
    const chips = [['', 'Todas', pasta.length], ['raiz', 'Sem subpasta', n((x) => !x.pasta.pasta_id)], ...PASTAS.map((p) => [p.id, p.nome, n((x) => x.pasta.pasta_id === p.id)])];
    const sel = PASTAS.find((p) => p.id === UI.sub);
    const vis = pasta.filter((x) => !UI.sub || (UI.sub === 'raiz' ? !x.pasta.pasta_id : x.pasta.pasta_id === UI.sub));
    corpo = `<div class="card mb"><div class="row" style="gap:8px;flex-wrap:wrap">${chips.map(([id, nome, q]) => `<button class="lsub ${UI.sub === id ? 'on' : ''}" data-sub="${id}">${esc(nome)} <span>${q}</span></button>`).join('')}<button class="lsub add" id="npasta">+ Nova subpasta</button></div>
      <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn p s" id="addpasta">Adicionar ligações${sel ? ' em ' + esc(sel.nome) : ''}</button>${sel ? `<span class="sp"></span><button class="btn s" data-renp="${sel.id}">Renomear subpasta</button><button class="btn s" data-delp="${sel.id}">Excluir subpasta</button>` : ''}</div></div>
      ${vis.map((x) => `<div class="card mb"><div class="row mb" style="gap:8px;flex-wrap:wrap"><label class="sm mut" style="display:flex;align-items:center;gap:6px">Subpasta <select data-mover="${x.pasta.id}" style="padding:5px 8px">${optPastas(x.pasta.pasta_id)}</select></label>${x.dest.length ? `<span class="sm mut">· enviada para ${x.dest.map((d) => esc(d.nome)).join(', ')}</span>` : ''}<span class="sp"></span><button class="btn s" data-editar="${x.pasta.id}">Editar</button><button class="btn s" data-encam="${x.envio}">Enviar para…</button><button class="btn s" data-tirar="${x.envio}">${x.dest.length ? 'Tirar da pasta' : 'Apagar'}</button></div>${info(x)}${player(x, 'none')}</div>`).join('') || `<div class="card"><div class="empty">${pasta.length ? 'Nenhuma ligação nesta subpasta.' : 'A pasta está vazia. Use "Adicionar ligações" para subir gravações do computador.'}</div></div>`}`;
  }
  return `<div class="top"><div><h1>Ligações</h1><div class="sub">Gravações avulsas para treinamento e exemplos. Áudio de feedback fica no card do feedback.</div></div><button class="btn p" id="nlig">Nova ligação</button></div>${tabs}${corpo}`;
}

async function url(x, baixar) {
  const { data, error } = await sb.storage.from('ligacoes').createSignedUrl(x.arquivo, 3600, baixar ? { download: x.nome_arquivo } : undefined);
  if (error) { toast('Não foi possível abrir o áudio: ' + error.message); return null; }
  return data.signedUrl;
}
async function responder(id, texto, render) {
  const { error } = await sb.rpc('responder_ligacao', { p_id: id, p_texto: texto });
  if (error) return toast(error.message);
  toast('Resposta enviada.'); return render();
}

async function opcoes() {
  const [ds, ag] = await Promise.all([sb.rpc('destinatarios_ligacao'), sb.from('agentes').select('id, nome, equipe_id').eq('papel', 'agente').eq('ativo', true).order('nome')]);
  return { dest: ds.data || [], ags: ag.data || [] };
}
const selTipo = (v = 'boa') => `<select id="ltipo">${Object.entries(TIPOS).map(([k, [n]]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
const selAg = (ags) => `<select id="lag"><option value="">—</option>${ags.map((a) => `<option value="${a.id}">${esc(a.nome)}</option>`).join('')}</select>`;
const selPasta = (sel) => `<select id="lpasta"><option value="">Sem subpasta</option>${PASTAS.map((p) => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select>`;
const chipsDest = (dest, nome) => dest.map((d) => `<label class="chip nb" style="cursor:pointer"><input type="checkbox" name="${nome}" value="${d.id}" style="margin:0 6px 0 0">${esc(d.nome)}${d.perfil === 'admin' ? ' · STO' : d.equipe ? ' · ' + esc(d.equipe) : ''}</label>`).join('');
const subAtual = () => (UI.sub && UI.sub !== 'raiz' ? UI.sub : '');

async function subir(ctx, fa, linhas) {
  const envio = crypto.randomUUID();
  const path = `${ctx.perfil.id}/${envio}-${fa.name.replace(/[^\w.\-]+/g, '_')}`;
  const up = await sb.storage.from('ligacoes').upload(path, fa, { contentType: fa.type || 'audio/mpeg' });
  if (up.error) return 'O áudio não subiu: ' + up.error.message;
  const { error } = await sb.from('ligacoes').insert(linhas.map((l) => ({ envio, arquivo: path, nome_arquivo: fa.name, ...l })));
  if (error) { await sb.storage.from('ligacoes').remove([path]); return error.message; }
  return null;
}

/* nova ligação: envia para quem marcar e, se quiser (ou se não marcar ninguém), guarda na pasta */
async function formEnviar(ctx, render) {
  const { dest, ags } = await opcoes();
  modal(`<h2>Nova ligação</h2><form class="form" id="flig">
  <label class="f">Título<input id="ltit" maxlength="120" placeholder="Ex.: Contorno de objeção de preço bem feito"></label>
  <div class="f"><span>Para <span class="mut">(opcional)</span></span><div class="chips" style="margin-top:6px">${dest.length ? chipsDest(dest, 'lpara') : '<span class="sm mut">Ainda não há contas de liderança para receber.</span>'}</div></div>
  <div class="fr"><label class="f" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" id="lguarda" checked style="width:auto"> Guardar na minha pasta</label><label class="f">Subpasta${selPasta(subAtual())}</label></div>
  <div class="fr"><label class="f">Tipo${selTipo()}</label><label class="f">Agente (opcional)${selAg(ags)}</label></div>
  <label class="f">Áudio<input type="file" id="larq" accept="${ACEITA}" required></label>
  <label class="f">Observação<textarea id="lobs" rows="3" placeholder="O que ouvir nessa ligação, para que usar…"></textarea></label>
  <div class="err" id="lerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#flig').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = ev.submitter || $('#flig .btn.p'); const err = $('#lerr');
    const para = [...document.querySelectorAll('[name=lpara]:checked')].map((i) => i.value);
    const guarda = $('#lguarda').checked || !para.length;
    const fa = $('#larq').files[0];
    if (!fa) return (err.textContent = 'Anexe o áudio.');
    if (fa.size > 50 * 1024 * 1024) return (err.textContent = 'O arquivo passa de 50 MB.');
    btn.disabled = true; err.textContent = 'Enviando…';
    const base = { titulo: $('#ltit').value.trim() || semExt(fa.name), agente_id: $('#lag').value || null, tipo: $('#ltipo').value, observacao: $('#lobs').value.trim() || null };
    const linhas = [...para.map((p) => ({ ...base, para: p })), ...(guarda ? [{ ...base, para: null, pasta_id: $('#lpasta').value || null }] : [])];
    const e2 = await subir(ctx, fa, linhas);
    if (e2) { btn.disabled = false; return (err.textContent = e2); }
    closeM(); UI.aba = para.length ? 'env' : 'pasta'; await render();
    toast(para.length ? `Ligação enviada para ${para.length} pessoa${para.length > 1 ? 's' : ''}${guarda ? ' e guardada na pasta' : ''}.` : 'Ligação salva na pasta.');
  });
}

/* adicionar várias gravações do computador direto na pasta */
async function formPasta(ctx, render) {
  const { ags } = await opcoes();
  modal(`<h2>Adicionar ligações à pasta</h2><form class="form" id="fpas">
  <label class="f">Arquivos de áudio<input type="file" id="parq" accept="${ACEITA}" multiple required><span class="sm mut" style="font-weight:400">Pode escolher vários de uma vez. O título de cada um começa com o nome do arquivo e dá para editar depois.</span></label>
  <div class="fr"><label class="f">Subpasta${selPasta(subAtual())}</label><label class="f">Tipo${selTipo()}</label></div>
  <label class="f">Agente (opcional)${selAg(ags)}</label>
  <label class="f">Observação (opcional, vale para todos)<textarea id="lobs" rows="2"></textarea></label>
  <div class="err" id="perr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Adicionar</button></div></form>`);
  $('#fpas').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = ev.submitter || $('#fpas .btn.p'); const err = $('#perr');
    const fs = [...$('#parq').files];
    if (!fs.length) return (err.textContent = 'Escolha ao menos um arquivo.');
    const grandes = fs.filter((f) => f.size > 50 * 1024 * 1024); if (grandes.length) return (err.textContent = `Passa de 50 MB: ${grandes.map((f) => f.name).join(', ')}`);
    btn.disabled = true;
    const comum = { para: null, pasta_id: $('#lpasta').value || null, agente_id: $('#lag').value || null, tipo: $('#ltipo').value, observacao: $('#lobs').value.trim() || null };
    const falhas = [];
    for (let i = 0; i < fs.length; i++) {
      err.textContent = `Subindo ${i + 1} de ${fs.length}…`;
      const e2 = await subir(ctx, fs[i], [{ ...comum, titulo: semExt(fs[i].name) }]); if (e2) falhas.push(`${fs[i].name}: ${e2}`);
    }
    if (falhas.length) { btn.disabled = false; err.textContent = 'Não subiram: ' + falhas.join(' · '); if (falhas.length < fs.length) render(); return; }
    closeM(); UI.aba = 'pasta'; await render(); toast(`${fs.length} ligaç${fs.length > 1 ? 'ões adicionadas' : 'ão adicionada'} à pasta.`);
  });
}

function formEditar(id, render) {
  const x = L.find((y) => y.id === id); if (!x) return;
  modal(`<h2>Editar ligação</h2><form class="form" id="fedl">
  <label class="f">Título<input id="etit" maxlength="120" value="${esc(x.titulo || '')}"></label>
  <label class="f">Tipo${selTipo(x.tipo)}</label>
  <label class="f">Observação<textarea id="lobs" rows="3">${esc(x.observacao || '')}</textarea></label>
  <div class="err" id="eerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#fedl').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { error } = await sb.from('ligacoes').update({ titulo: $('#etit').value.trim() || null, tipo: $('#ltipo').value, observacao: $('#lobs').value.trim() || null }).eq('id', id);
    if (error) return ($('#eerr').textContent = error.message);
    closeM(); render();
  });
}

function formSubpasta(render, p) {
  modal(`<h2>${p ? 'Renomear subpasta' : 'Nova subpasta'}</h2><form class="form" id="fsub"><label class="f">Nome<input id="snome" maxlength="60" required value="${esc(p?.nome || '')}" placeholder="Ex.: Objeções de preço"></label>
  <div class="err" id="serr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#snome').focus();
  $('#fsub').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const nome = $('#snome').value.trim(); if (!nome) return;
    const r = p ? await sb.from('ligacoes_pastas').update({ nome }).eq('id', p.id) : await sb.from('ligacoes_pastas').insert({ nome }).select('id').single();
    if (r.error) return ($('#serr').textContent = r.error.message);
    if (!p && r.data) UI.sub = r.data.id;
    closeM(); render();
  });
}
function status(envio, msg) {
  TR.msg = msg; const x = L.find((y) => y.envio === envio);
  const el = x && document.querySelector(`[data-trst="${x.id}"]`); if (el) el.textContent = msg;
}
const mb = (n) => Math.round(n / 1048576);
async function transcrever(x, render) {
  if (!x || TR.ativo) return;
  TR.ativo = x.envio; document.querySelectorAll('[data-trans]').forEach((b) => (b.disabled = true));
  status(x.envio, 'Preparando o áudio…');
  let audio;
  try {
    const buf = await (await fetch(URLS[x.arquivo])).arrayBuffer();
    const ac = new AudioContext({ sampleRate: 16000 });
    const dec = await ac.decodeAudioData(buf); ac.close();
    audio = dec.getChannelData(0);
    if (dec.numberOfChannels > 1) { const r = dec.getChannelData(1); audio = audio.map((v, i) => (v + r[i]) / 2); }
  } catch {
    TR.ativo = null; render(); return toast('O navegador não conseguiu ler esse áudio. Envie em .mp3 ou .wav.');
  }
  TR.worker ||= new Worker(new URL('../transcrever.worker.js', import.meta.url), { type: 'module' });
  const baixados = {};
  TR.worker.onmessage = async ({ data: m }) => {
    if (m.tipo === 'baixando') { baixados[m.arquivo] = m; const v = Object.values(baixados); const c = v.reduce((s, y) => s + y.carregado, 0), t = v.reduce((s, y) => s + y.total, 0); status(x.envio, `Baixando o modelo de transcrição (só na primeira vez): ${mb(c)} de ${mb(t)} MB…`); }
    else if (m.tipo === 'preparando') status(x.envio, 'Carregando o modelo…');
    else if (m.tipo === 'transcrevendo') status(x.envio, `Transcrevendo… trecho ${m.parte} de ${m.total}. Pode continuar usando o sistema, só não feche esta aba.`);
    else if (m.tipo === 'fim') {
      const { error } = await sb.rpc('salvar_transcricao', { p_envio: x.envio, p_texto: m.texto || '(sem fala reconhecida)' });
      TR.ativo = null; if (error) toast('A transcrição terminou, mas não foi salva: ' + error.message); else toast('Transcrição pronta.');
      if (location.hash === '#ligacoes') render();
    } else if (m.tipo === 'erro') { TR.ativo = null; toast('Não foi possível transcrever: ' + m.msg); if (location.hash === '#ligacoes') render(); }
  };
  TR.worker.postMessage({ audio }, [audio.buffer]);
}

async function encaminhar(ctx, envio, render) {
  const base = L.find((y) => y.envio === envio && y.de === ctx.perfil.id); if (!base) return;
  const ja = new Set(L.filter((y) => y.envio === envio && y.para).map((y) => y.para));
  const { data: ds } = await sb.rpc('destinatarios_ligacao'); const dest = (ds || []).filter((d) => !ja.has(d.id));
  if (!dest.length) return toast(ja.size ? 'Já foi enviada para todas as contas disponíveis.' : 'Ainda não há contas de liderança para receber.');
  modal(`<h2>Enviar ligação</h2><p class="sm mut" style="margin-top:0">${esc(base.titulo || base.nome_arquivo)}</p><form class="form" id="fenc"><div class="chips">${chipsDest(dest, 'epara')}</div>
  <div class="err" id="eerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Enviar</button></div></form>`);
  $('#fenc').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const para = [...document.querySelectorAll('[name=epara]:checked')].map((i) => i.value);
    if (!para.length) return ($('#eerr').textContent = 'Escolha para quem enviar.');
    const ag = await sb.from('ligacoes').select('agente_id').eq('envio', envio).limit(1);
    const linha = { envio, titulo: base.titulo || null, agente_id: ag.data?.[0]?.agente_id || null, tipo: base.tipo, observacao: base.observacao, arquivo: base.arquivo, nome_arquivo: base.nome_arquivo, transcricao: base.transcricao || null };
    const { error } = await sb.from('ligacoes').insert(para.map((p) => ({ ...linha, para: p })));
    if (error) return ($('#eerr').textContent = error.message);
    closeM(); await render(); toast(`Ligação enviada para ${para.length} pessoa${para.length > 1 ? 's' : ''}.`);
  });
}

/* apaga linhas de um envio; o arquivo só sai do armazenamento quando nenhuma linha usa mais */
async function apagarLinhas(envio, soPasta, render, msg) {
  const itens = L.filter((y) => y.envio === envio); if (!itens.length) return;
  let q = sb.from('ligacoes').delete().eq('envio', envio); q = soPasta ? q.is('para', null) : q.not('para', 'is', null);
  const { error } = await q; if (error) return toast(error.message);
  const resta = itens.some((y) => (soPasta ? y.para : !y.para));
  if (!resta) await sb.storage.from('ligacoes').remove([itens[0].arquivo]);
  toast(msg); render();
}

export async function acoesLigacoes(e, ctx, render) {
  if (ctx.rota !== 'ligacoes') return;
  if (e.type === 'change') {
    const s = e.target.closest('[data-mover]'); if (!s) return;
    const { error } = await sb.from('ligacoes').update({ pasta_id: s.value || null }).eq('id', s.dataset.mover);
    if (error) return toast(error.message);
    toast(s.value ? `Movida para ${PASTAS.find((p) => p.id === s.value)?.nome}.` : 'Movida para Sem subpasta.'); return render();
  }
  if (e.type !== 'click') return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'nlig') return formEnviar(ctx, render);
  if (b.id === 'addpasta') return formPasta(ctx, render);
  if (b.id === 'npasta') return formSubpasta(render);
  if (b.dataset.sub !== undefined) { UI.sub = b.dataset.sub; return render(); }
  if (b.dataset.renp) return formSubpasta(render, PASTAS.find((p) => p.id === b.dataset.renp));
  if (b.dataset.delp) {
    const p = PASTAS.find((y) => y.id === b.dataset.delp);
    if (!confirm(`Excluir a subpasta "${p?.nome}"? As ligações dela não são apagadas: passam para "Sem subpasta".`)) return;
    const { error } = await sb.from('ligacoes_pastas').delete().eq('id', b.dataset.delp); if (error) return toast(error.message);
    UI.sub = ''; toast('Subpasta excluída.'); return render();
  }
  if (b.dataset.lv) { UI.aba = b.dataset.lv; return render(); }
  if (b.dataset.editar) return formEditar(b.dataset.editar, render);
  if (b.dataset.rok) return responder(b.dataset.rok, 'Recebido, obrigado(a)!', render);
  if (b.dataset.rmsg) {
    const box = document.querySelector(`[data-rbox="${b.dataset.rmsg}"]`);
    box.innerHTML = `<div class="form" style="margin-top:10px"><textarea rows="3" id="rt-${b.dataset.rmsg}" placeholder="Escreva sua resposta…"></textarea><div class="row" style="gap:8px"><button class="btn s p" data-renv="${b.dataset.rmsg}">Enviar resposta</button></div></div>`;
    box.querySelector('textarea').focus(); return;
  }
  if (b.dataset.renv) {
    const t = document.getElementById('rt-' + b.dataset.renv).value.trim();
    if (!t) return toast('Escreva a resposta.');
    return responder(b.dataset.renv, t, render);
  }
  if (b.dataset.copiar) { const x = L.find((y) => y.id === b.dataset.copiar); try { await navigator.clipboard.writeText(x.transcricao); toast('Transcrição copiada.'); } catch { toast('Não foi possível copiar.'); } return; }
  if (b.dataset.encam) return encaminhar(ctx, b.dataset.encam, render);
  if (b.dataset.trans) return transcrever(L.find((y) => y.id === b.dataset.trans), render);
  if (b.dataset.vel) {
    const v = +b.dataset.vel; try { localStorage.setItem('sto_vel', v); } catch {}
    const box = b.closest('.lpl'); box.querySelector('audio').playbackRate = v;
    box.querySelectorAll('[data-vel]').forEach((y) => y.classList.toggle('on', y === b)); return;
  }
  if (b.dataset.baixar) {
    const x = L.find((y) => y.id === b.dataset.baixar); if (!x) return;
    const u = await url(x, true); if (!u) return;
    const a = Object.assign(document.createElement('a'), { href: u, download: x.nome_arquivo }); document.body.append(a); a.click(); a.remove();
    return;
  }
  if (b.dataset.apagar) {
    const naPasta = L.some((y) => y.envio === b.dataset.apagar && !y.para);
    if (!confirm(`Apagar este envio? Quem recebeu deixa de ter acesso ao áudio.${naPasta ? ' A ligação continua na sua pasta.' : ''}`)) return;
    return apagarLinhas(b.dataset.apagar, false, render, 'Envio apagado.');
  }
  if (b.dataset.tirar) {
    const enviada = L.some((y) => y.envio === b.dataset.tirar && y.para);
    if (!confirm(enviada ? 'Tirar da pasta? Quem recebeu continua com a ligação.' : 'Apagar esta ligação? Ela não foi enviada para ninguém, então o áudio é apagado de vez.')) return;
    return apagarLinhas(b.dataset.tirar, true, render, enviada ? 'Ligação tirada da pasta.' : 'Ligação apagada.');
  }
}
