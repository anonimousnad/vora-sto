/* Ligações avulsas: STO e lideranças enviam e recebem gravações (boas, ruins, para treinamento).
   Não é feedback: o áudio de feedback fica no próprio card. */
import { sb } from '../sb.js';
import { $, esc, fdt, toast, modal, closeM } from '../ui.js';

const TIPOS = { boa: ['Ligação boa', 'ok'], ruim: ['Ligação ruim', 'co'], outra: ['Outra', 'ln'] };
const UI = { aba: 'rec' };
let L = [];
let URLS = {};
const TR = { ativo: null, msg: '', worker: null };      // uma transcrição por vez
const vel = () => { try { return +localStorage.getItem('sto_vel') || 1; } catch { return 1; } };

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
  const { data, error } = await sb.rpc('minhas_ligacoes');
  if (error) return `<div class="card">Não foi possível carregar as ligações: ${esc(error.message)}</div>`;
  L = data || [];
  const eu = ctx.perfil.id;
  const arqs = [...new Set(L.map((x) => x.arquivo))];       // links temporários para tocar direto na página
  URLS = {};
  if (arqs.length) { const { data: us } = await sb.storage.from('ligacoes').createSignedUrls(arqs, 4 * 3600); for (const u of us || []) if (u.signedUrl) URLS[u.path] = u.signedUrl; }
  if (L.some((x) => (x.para === eu && !x.lida_em) || (x.de === eu && x.respondida_em && !x.resposta_vista))) sb.rpc('marcar_ligacoes_vistas').then(() => {});
  const rec = L.filter((x) => x.para === eu);
  const env = []; const vistos = {};          // enviados: um item por envio, com todos os destinatários
  for (const x of L.filter((y) => y.de === eu)) {
    if (!vistos[x.envio]) { vistos[x.envio] = { ...x, dest: [] }; env.push(vistos[x.envio]); }
    if (x.para) vistos[x.envio].dest.push({ nome: x.para_nome, resp: x.resposta, em: x.respondida_em, nova: !!x.respondida_em && !x.resposta_vista });
  }
  const pasta = env.filter((x) => !x.dest.length), envd = env.filter((x) => x.dest.length);
  const nao = rec.filter((x) => !x.lida_em).length, nr = env.reduce((n, x) => n + x.dest.filter((d) => d.nova).length, 0);
  const tabs = `<div class="tabs" id="tlig"><button data-lv="rec" class="${UI.aba === 'rec' ? 'on' : ''}">Recebidas${nao ? ` · ${nao} nova${nao > 1 ? 's' : ''}` : ''}</button><button data-lv="env" class="${UI.aba === 'env' ? 'on' : ''}">Enviadas${nr ? ` · ${nr} resposta${nr > 1 ? 's' : ''}` : ''}</button><button data-lv="pasta" class="${UI.aba === 'pasta' ? 'on' : ''}">Pasta${pasta.length ? ` · ${pasta.length}` : ''}</button></div>`;
  const info = (x) => `${x.titulo ? `<div style="font-size:16px;font-weight:600;margin-bottom:8px">${esc(x.titulo)}</div>` : ''}<div class="row" style="gap:8px;flex-wrap:wrap"><span class="tag ${TIPOS[x.tipo][1]}">${TIPOS[x.tipo][0]}</span>${x.agente_nome ? `<span class="sm">Agente: <b>${esc(x.agente_nome)}</b></span>` : ''}<span class="sp"></span><span class="sm mut">${hora(x.criado_em)}</span></div>
    ${x.observacao ? `<p style="margin:10px 0 0;white-space:pre-wrap">${esc(x.observacao)}</p>` : ''}
    <div class="sm mut" style="margin-top:8px">${esc(x.nome_arquivo)}</div>`;
  const hora = (iso) => fdt(new Date(iso).toLocaleString('sv').replace(' ', 'T'));
  const responder = (x) => x.resposta
    ? `<div class="sm" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--ln)"><span class="mut">Sua resposta · ${hora(x.respondida_em)}</span><div style="white-space:pre-wrap;margin-top:3px">${esc(x.resposta)}</div></div>`
    : `<div class="row" style="gap:8px;margin-top:12px;padding-top:10px;border-top:1px solid var(--ln);flex-wrap:wrap"><button class="btn s" data-rok="${x.id}">Recebido, obrigado(a)!</button><button class="btn s" data-rmsg="${x.id}">Responder</button><span class="sm mut">Opcional</span></div><div data-rbox="${x.id}"></div>`;
  const VELS = [1, 1.25, 1.5, 2];
  const player = (x) => `<div class="lpl"><audio controls preload="metadata" src="${esc(URLS[x.arquivo] || '')}" data-au="${x.id}"></audio>
    <div class="lvel" role="group" aria-label="Velocidade">${VELS.map((v) => `<button class="${v === vel() ? 'on' : ''}" data-vel="${v}">${String(v).replace('.', ',')}x</button>`).join('')}</div>
    <button class="btn s" data-baixar="${x.id}">Baixar</button></div>${trans(x)}`;
  const trans = (x) => x.transcricao
    ? `<details class="ltr"><summary>Transcrição</summary><div class="ltx">${esc(x.transcricao)}</div><div class="row" style="gap:8px;margin-top:8px"><button class="btn s" data-copiar="${x.id}">Copiar</button><span class="sm mut">Feita automaticamente; pode ter erros em nomes e termos.</span></div></details>`
    : `<div class="row" style="gap:8px;margin-top:10px"><button class="btn s" data-trans="${x.id}" ${TR.ativo ? 'disabled' : ''}>Transcrever</button><span class="sm mut" data-trst="${x.id}">${TR.ativo === x.envio ? esc(TR.msg) : ''}</span></div>`;
  const lista = UI.aba === 'rec'
    ? rec.map((x) => `<div class="card mb" ${x.lida_em ? '' : 'style="border-color:var(--co)"'}><div class="row mb" style="gap:8px"><b>De ${esc(x.de_nome)}</b>${x.lida_em ? '' : '<span class="tag co">nova</span>'}</div>${info(x)}${player(x)}${responder(x)}</div>`).join('') || '<div class="card"><div class="empty">Nenhuma ligação recebida.</div></div>'
    : (UI.aba === 'pasta' ? pasta : envd).map((x) => `<div class="card mb"><div class="row mb" style="gap:8px;flex-wrap:wrap">${x.dest.length ? `<b>Para</b>${x.dest.map((d) => `<span class="tag ln">${esc(d.nome)}</span>`).join('')}` : '<b>Na pasta</b><span class="sm mut">sem destinatário</span>'}<span class="sp"></span><button class="btn s" data-encam="${x.envio}">Enviar para…</button><button class="btn s" data-apagar="${x.envio}">Apagar</button></div>${info(x)}${player(x)}${x.dest.filter((d) => d.resp).map((d) => `<div class="sm" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--ln)"><b>${esc(d.nome)}</b> respondeu${d.nova ? ' <span class="tag co">nova</span>' : ''} <span class="mut">· ${hora(d.em)}</span><div style="white-space:pre-wrap;margin-top:3px">${esc(d.resp)}</div></div>`).join('')}</div>`).join('') || `<div class="card"><div class="empty">${UI.aba === 'pasta' ? 'Nenhuma ligação na pasta. Em "Nova ligação", salve sem destinatário para guardar aqui.' : 'Nenhuma ligação enviada.'}</div></div>`;
  return `<div class="top"><div><h1>Ligações</h1><div class="sub">Gravações avulsas para treinamento e exemplos. Áudio de feedback fica no card do feedback.</div></div><button class="btn p" id="nlig">Nova ligação</button></div>${tabs}${lista}`;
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

async function formEnviar(ctx, render) {
  const [ds, ag] = await Promise.all([sb.rpc('destinatarios_ligacao'), sb.from('agentes').select('id, nome, equipe_id').eq('papel', 'agente').eq('ativo', true).order('nome')]);
  const dest = ds.data || [];
  modal(`<h2>Nova ligação</h2><form class="form" id="flig">
  <label class="f">Título<input id="ltit" maxlength="120" placeholder="Ex.: Contorno de objeção de preço bem feito"></label>
  <div class="f"><span>Para <span class="mut">(opcional: sem destinatário, a ligação vai para a sua pasta e você envia depois)</span></span><div class="chips" style="margin-top:6px">${dest.length ? '' : '<span class="sm mut">Ainda não há contas de liderança para receber.</span>'}${dest.map((d) => `<label class="chip nb" style="cursor:pointer"><input type="checkbox" name="lpara" value="${d.id}" style="margin:0 6px 0 0">${esc(d.nome)}${d.perfil === 'admin' ? ' · STO' : d.equipe ? ' · ' + esc(d.equipe) : ''}</label>`).join('')}</div></div>
  <div class="fr"><label class="f">Tipo<select id="ltipo">${Object.entries(TIPOS).map(([k, [n]]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
  <label class="f">Agente (opcional)<select id="lag"><option value="">—</option>${(ag.data || []).map((a) => `<option value="${a.id}">${esc(a.nome)}</option>`).join('')}</select></label></div>
  <label class="f">Áudio<input type="file" id="larq" accept="audio/*,.wav,.mp3,.ogg,.m4a,.gsm,.opus,.webm" required></label>
  <label class="f">Observação<textarea id="lobs" rows="3" placeholder="O que ouvir nessa ligação, para que usar…"></textarea></label>
  <div class="err" id="lerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#flig').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = ev.submitter || $('#flig .btn.p'); const err = $('#lerr');
    const para = [...document.querySelectorAll('[name=lpara]:checked')].map((i) => i.value);
    const fa = $('#larq').files[0];
    if (!fa) return (err.textContent = 'Anexe o áudio.');
    if (fa.size > 50 * 1024 * 1024) return (err.textContent = 'O arquivo passa de 50 MB.');
    btn.disabled = true; err.textContent = 'Enviando…';
    const envio = crypto.randomUUID();
    const path = `${ctx.perfil.id}/${envio}-${fa.name.replace(/[^\w.\-]+/g, '_')}`;
    const up = await sb.storage.from('ligacoes').upload(path, fa, { contentType: fa.type || 'audio/mpeg' });
    if (up.error) { btn.disabled = false; return (err.textContent = 'O áudio não subiu: ' + up.error.message); }
    const base = { envio, titulo: $('#ltit').value.trim() || null, agente_id: $('#lag').value || null, tipo: $('#ltipo').value, observacao: $('#lobs').value.trim() || null, arquivo: path, nome_arquivo: fa.name };
    const { error } = await sb.from('ligacoes').insert((para.length ? para : [null]).map((p) => ({ ...base, para: p })));
    if (error) { await sb.storage.from('ligacoes').remove([path]); btn.disabled = false; return (err.textContent = error.message); }
    closeM(); UI.aba = para.length ? 'env' : 'pasta'; await render(); toast(para.length ? `Ligação enviada para ${para.length} pessoa${para.length > 1 ? 's' : ''}.` : 'Ligação salva na pasta.');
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
  modal(`<h2>Enviar ligação</h2><p class="sm mut" style="margin-top:0">${esc(base.titulo || base.nome_arquivo)}</p><form class="form" id="fenc"><div class="chips">${dest.map((d) => `<label class="chip nb" style="cursor:pointer"><input type="checkbox" name="epara" value="${d.id}" style="margin:0 6px 0 0">${esc(d.nome)}${d.perfil === 'admin' ? ' · STO' : d.equipe ? ' · ' + esc(d.equipe) : ''}</label>`).join('')}</div>
  <div class="err" id="eerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Enviar</button></div></form>`);
  $('#fenc').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const para = [...document.querySelectorAll('[name=epara]:checked')].map((i) => i.value);
    if (!para.length) return ($('#eerr').textContent = 'Escolha para quem enviar.');
    const linha = { envio, titulo: base.titulo || null, agente_id: null, tipo: base.tipo, observacao: base.observacao, arquivo: base.arquivo, nome_arquivo: base.nome_arquivo, transcricao: base.transcricao || null };
    const ag = await sb.from('ligacoes').select('agente_id').eq('envio', envio).limit(1); linha.agente_id = ag.data?.[0]?.agente_id || null;
    const { error } = await sb.from('ligacoes').insert(para.map((p) => ({ ...linha, para: p })));
    if (error) return ($('#eerr').textContent = error.message);
    if (!ja.size) await sb.from('ligacoes').delete().eq('envio', envio).is('para', null);   // sai da pasta e passa para Enviadas
    closeM(); UI.aba = 'env'; await render(); toast(`Ligação enviada para ${para.length} pessoa${para.length > 1 ? 's' : ''}.`);
  });
}

export async function acoesLigacoes(e, ctx, render) {
  if (ctx.rota !== 'ligacoes' || e.type !== 'click') return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'nlig') return formEnviar(ctx, render);
  if (b.dataset.lv) { UI.aba = b.dataset.lv; return render(); }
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
  const x = L.find((y) => y.id === b.dataset.baixar);
  if (b.dataset.copiar) { const x = L.find((y) => y.id === b.dataset.copiar); try { await navigator.clipboard.writeText(x.transcricao); toast('Transcrição copiada.'); } catch { toast('Não foi possível copiar.'); } return; }
  if (b.dataset.encam) return encaminhar(ctx, b.dataset.encam, render);
  if (b.dataset.trans) return transcrever(L.find((y) => y.id === b.dataset.trans), render);
  if (b.dataset.vel) {
    const v = +b.dataset.vel; try { localStorage.setItem('sto_vel', v); } catch {}
    const box = b.closest('.lpl'); box.querySelector('audio').playbackRate = v;
    box.querySelectorAll('[data-vel]').forEach((y) => y.classList.toggle('on', y === b)); return;
  }
  if (b.dataset.baixar && x) {
    const u = await url(x, true); if (!u) return;
    const a = Object.assign(document.createElement('a'), { href: u, download: x.nome_arquivo }); document.body.append(a); a.click(); a.remove();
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
