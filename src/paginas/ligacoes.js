/* Ligações: caixa (recebidas e enviadas) e biblioteca com pastas, em três colunas:
   navegação · lista enxuta com busca · detalhe da ligação escolhida (player, ações, observação e transcrição).
   Não é feedback: o áudio de feedback fica no próprio card.
   Na biblioteca, a ligação é a linha sem destinatário (para = null); enviar cria as linhas dos destinatários e ela continua lá. */
import { consertarWav } from '../wavfix.js';
import { sb } from '../sb.js';
import { $, esc, fdt, fdy, toast, modal, closeM, lembrar } from '../ui.js';

const TIPOS = { boa: ['Boa', 'ok'], ruim: ['Ruim', 'co'], outra: ['Outra', 'ln'] };
const UI = lembrar('ligacoes', { sec: 'bib', pasta: '', sel: null, q: '' }, ['sec', 'pasta']);       // pasta: '' todas · 'raiz' sem pasta · id
let L = [], PASTAS = [], ITENS = [], COMP = [], PCOMP = [], PED = [];
let SO_OUVE = false, AGT = false;   // SO_OUVE: só recebe (agente e closer); AGT: agente (ligação some em 7 dias, pode pedir)
let AGP = new Set();                                            // destinatários que são agentes (a ligação some para eles em 7 dias)
const DIAS_AGENTE = 7;
const expira = (iso) => new Date(new Date(iso).getTime() + DIAS_AGENTE * 864e5);
const restam = (iso) => Math.max(0, Math.ceil((expira(iso) - Date.now()) / 864e5));                                            // agente: só recebe e ouve, sem baixar
const URLS = {};
const TR = { ativo: null, msg: '', worker: null };             // uma transcrição por vez
const vel = () => { try { return +localStorage.getItem('sto_vel') || 1; } catch { return 1; } };
const ACEITA = 'audio/*,.wav,.mp3,.ogg,.m4a,.gsm,.opus,.webm';
const semExt = (n) => n.replace(/\.[^.]+$/, '');
const dur = (s) => (s == null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
const hora = (iso) => fdt(new Date(iso).toLocaleString('sv').replace(' ', 'T'));
const dia = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const largo = () => window.matchMedia('(min-width: 1000px)').matches;

export async function contarNaoOuvidas(ctx) {
  if (!['admin', 'lider', 'agente', 'diretoria', 'closer'].includes(ctx.perfil?.perfil) || ctx.rota === 'ligacoes') return 0;   // na própria página tudo fica visto
  const { data } = await sb.rpc('ligacoes_novas');
  return Number(data) || 0;
}

document.addEventListener('loadedmetadata', (e) => { if (e.target.matches?.('audio[data-au]')) e.target.playbackRate = vel(); }, true);
// aviso enquanto o áudio carrega (arquivos .wav grandes podem levar alguns segundos) e se não der para tocar
const avisoAu = (a, txt) => { let d = a.parentElement.querySelector('.laud'); if (!txt) return d?.remove(); if (!d) { d = Object.assign(document.createElement('div'), { className: 'laud sm mut' }); a.after(d); } d.textContent = txt; };
document.addEventListener('loadstart', (e) => { if (e.target.matches?.('audio[data-au]') && e.target.getAttribute('src')) avisoAu(e.target, 'Carregando o áudio…'); }, true);
['loadedmetadata', 'canplay'].forEach((ev) => document.addEventListener(ev, (e) => { if (e.target.matches?.('audio[data-au]')) avisoAu(e.target, ''); }, true));
document.addEventListener('error', (e) => { const a = e.target; if (a.matches?.('audio[data-au]') && a.getAttribute('src') && !/\.wav/i.test(a.getAttribute('src')) && !a.src.startsWith('blob:')) avisoAu(a, 'Não foi possível tocar este áudio no navegador. Use Baixar para ouvir no computador.'); }, true);

/* envio com vários áudios (lote): vira um item só na lista, com o título do envio e os áudios dentro */
function agrupar(lista) {
  const out = [], g = {};
  for (const x of lista) {
    if (!x.lote) { out.push(x); continue; }
    if (!g[x.lote]) {
      g[x.lote] = { ...x, grupo: true, chave: 'g:' + x.lote, nome: x.lote_titulo || 'Envio com vários áudios', itens: [], duracao: 0, lida_em: x.lida_em };
      out.push(g[x.lote]);
    }
    const G = g[x.lote]; G.itens.push(x); G.duracao += +x.duracao || 0;
    if (!x.lida_em) G.lida_em = null;
    if (x.dest?.some((d) => d.nova)) G.dest = G.dest.map((d) => ({ ...d, nova: true }));
  }
  for (const G of Object.values(g)) G.itens.sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR', { numeric: true }));
  return out;
}

/* monta os itens de cada seção a partir das linhas */
function montar(eu) {
  const rec = L.filter((x) => x.para === eu).map((x) => ({ ...x, chave: x.id, nome: x.titulo || semExt(x.nome_arquivo), dest: [], pasta: null }));
  const meus = []; const v = {};
  for (const x of L.filter((y) => y.de === eu)) {
    if (!v[x.envio]) { v[x.envio] = { ...x, chave: x.envio, nome: x.titulo || semExt(x.nome_arquivo), dest: [], pasta: null }; meus.push(v[x.envio]); }
    const it = v[x.envio];
    if (x.para) it.dest.push({ nome: x.para_nome, agente: AGP.has(x.para), resp: x.resposta, em: x.respondida_em, nova: !!x.respondida_em && !x.resposta_vista });
    else { it.pasta = { id: x.id, pasta_id: x.pasta_id, bib: x.biblioteca !== false }; it.titulo = x.titulo; it.tipo = x.tipo; it.observacao = x.observacao; it.nome = x.titulo || semExt(x.nome_arquivo); }
  }
  // biblioteca: o que foi adicionado direto nela e o que foi salvo numa pasta (inclusive recebidas). Enviadas e recebidas ficam só nas suas caixas.
  for (const r of rec) { const c = v[r.envio]; if (c?.pasta?.pasta_id) r.salva = c.pasta.pasta_id; }
  return { rec: agrupar(rec), env: agrupar(meus.filter((x) => x.dest.length)), bib: meus.filter((x) => x.pasta && (x.pasta.pasta_id || (x.pasta.bib && !x.dest.length))) };
}

export async function paginaLigacoes(ctx) {
  const [lg, ps] = await Promise.all([sb.rpc('minhas_ligacoes'), ctx.perfil.perfil === 'agente' ? Promise.resolve({ data: [] }) : sb.from('ligacoes_pastas').select('*').order('nome')]);
  if (lg.error) return `<div class="card">Não foi possível carregar as ligações: ${esc(lg.error.message)}</div>`;
  const pf = ctx.perfil.perfil, eu = ctx.perfil.id;
  // pastas que o STO compartilhou (heads e diretoria) e pedidos de ligação dos agentes
  const [cp, pd] = await Promise.all([
    ['lider', 'diretoria'].includes(pf) ? sb.rpc('ligacoes_compartilhadas').then((r) => r, () => ({ data: [] })) : Promise.resolve({ data: [] }),
    ['admin', 'lider', 'agente'].includes(pf) ? sb.from('ligacao_pedidos').select('*').order('criado_em', { ascending: false }).limit(200).then((r) => r, () => ({ data: [] })) : Promise.resolve({ data: [] })]);
  L = lg.data || []; PASTAS = (ps.data || []).filter((p) => p.dono === eu);
  COMP = (cp.data || []).map((x) => ({ ...x, chave: 'c:' + x.id, nome: x.titulo || semExt(x.nome_arquivo), dest: [], pasta: null, comp: true }));
  PCOMP = [...new Map(COMP.map((x) => [x.pasta_id, { id: x.pasta_id, nome: x.pasta_nome }])).values()];
  PED = pd.data || [];
  AGT = ctx.perfil.perfil === 'agente'; SO_OUVE = AGT || ctx.perfil.perfil === 'closer'; if (SO_OUVE) UI.sec = 'rec';
  if (L.some((x) => (x.para === eu && !x.lida_em) || (x.de === eu && x.respondida_em && !x.resposta_vista))) sb.rpc('marcar_ligacoes_vistas').then(() => {});
  if (UI.sec === 'comp' && !PCOMP.some((p) => p.id === UI.pasta)) { UI.sec = 'bib'; UI.pasta = ''; }
  if (UI.sec === 'ped' && pf === 'diretoria') UI.sec = 'bib';
  if (UI.sec === 'bib' && UI.pasta && UI.pasta !== 'raiz' && !PASTAS.some((p) => p.id === UI.pasta)) UI.pasta = '';
  const paras = [...new Set(L.filter((x) => x.de === eu && x.para).map((x) => x.para))];
  AGP = new Set(paras.length && !SO_OUVE ? ((await sb.rpc('destinatarios_agentes', { p_ids: paras })).data || []).map((x) => x.destinatarios_agentes || x) : []);
  const S = montar(eu);
  const novasRec = S.rec.filter((x) => !x.lida_em).length, novasResp = S.env.reduce((n, x) => n + x.dest.filter((d) => d.nova).length, 0);
  const nP = (f) => S.bib.filter(f).length;

  ITENS = UI.sec === 'comp' ? COMP.filter((x) => x.pasta_id === UI.pasta) : UI.sec === 'ped' ? [] : UI.sec === 'rec' ? S.rec : UI.sec === 'env' ? S.env
    : S.bib.filter((x) => !UI.pasta || (UI.pasta === 'raiz' ? !x.pasta.pasta_id : x.pasta.pasta_id === UI.pasta));
  if (UI.sel && !ITENS.some((x) => x.chave === UI.sel)) UI.sel = null;
  if (!UI.sel && ITENS.length && largo()) UI.sel = ITENS[0].chave;
  const it = ITENS.find((x) => x.chave === UI.sel);

  const nav = (sec, pasta, icone, nome, n, destaque) => `<button class="lnav ${UI.sec === sec && (sec !== 'bib' || UI.pasta === pasta) ? 'on' : ''}" data-ls="${sec}" data-lp="${pasta}"><i>${icone}</i><span>${esc(nome)}</span>${n ? `<b class="${destaque ? 'nv' : ''}">${n}</b>` : ''}</button>`;
  const col1 = SO_OUVE ? '' : `<nav class="lcol1"><div class="lgr">Caixa</div>
    ${nav('rec', '', '↓', 'Recebidas', novasRec, true)}${nav('env', '', '↑', 'Enviadas', novasResp, true)}
    <div class="lgr">Biblioteca</div>
    ${nav('bib', '', '▤', 'Todas', S.bib.length)}${nav('bib', 'raiz', '▢', 'Sem pasta', nP((x) => !x.pasta.pasta_id))}
    ${PASTAS.map((p) => nav('bib', p.id, p.compartilhada ? '◈' : '▣', p.nome, nP((x) => x.pasta.pasta_id === p.id))).join('')}
    <button class="lnav add" id="npasta"><i>+</i><span>Nova pasta</span></button>
    ${PCOMP.length ? `<div class="lgr">Do STO</div>${PCOMP.map((p) => nav('comp', p.id, '◈', p.nome, COMP.filter((x) => x.pasta_id === p.id).length)).join('')}` : ''}
    ${['admin', 'lider'].includes(pf) ? `<div class="lgr">Agentes</div>${nav('ped', '', '?', 'Pedidos de ligação', PED.filter((x) => x.status === 'pendente').length, true)}` : ''}</nav>`;

  const pSel = UI.sec === 'bib' ? PASTAS.find((p) => p.id === UI.pasta) : null, cSel = UI.sec === 'comp' ? PCOMP.find((p) => p.id === UI.pasta) : null;
  const titulo = cSel ? cSel.nome : UI.sec === 'ped' ? 'Pedidos de ligação' : UI.sec === 'rec' ? 'Recebidas' : UI.sec === 'env' ? 'Enviadas' : pSel ? pSel.nome : UI.pasta === 'raiz' ? 'Sem pasta' : 'Biblioteca';
  const linha = (x) => {
    const quem = UI.sec === 'rec' ? `De ${x.de_nome}` : UI.sec === 'env' ? `Para ${x.dest.map((d) => d.nome).join(', ')}` : '';
    const meta = [TIPOS[x.tipo][0], x.agente_nome, x.grupo ? `${x.itens.length} áudios · ${dur(x.duracao)}` : dur(x.duracao), quem].filter(Boolean).join(' · ');
    const busca = [x.nome, ...(x.itens || []).map((y) => y.nome), x.agente_nome, x.observacao, x.transcricao, x.de_nome, ...x.dest.map((d) => d.nome)].filter(Boolean).join(' ').toLowerCase();
    const novo = (UI.sec === 'rec' && !x.lida_em) || (UI.sec === 'env' && x.dest.some((d) => d.nova));
    return `<button class="lrow ${x.chave === UI.sel ? 'on' : ''} ${novo ? 'nv' : ''}" data-lsel="${x.chave}" data-busca="${esc(busca)}"><span class="lt"><b>${esc(x.nome)}</b><small>${esc(meta)}</small></span>
      <span class="ld">${AGT ? `<span class="tag ${restam(x.criado_em) <= 2 ? 'co' : 'ln'}">some em ${restam(x.criado_em)} dia${restam(x.criado_em) !== 1 ? 's' : ''}</span>` : dia(x.criado_em)}</span><span class="li">${x.transcricao ? '<i title="Transcrita">T</i>' : ''}${UI.sec === 'bib' && x.dest.length ? '<i title="Enviada">↑</i>' : ''}</span></button>`;
  };
  const vazio = UI.sec === 'rec' ? (SO_OUVE ? 'Nenhuma ligação ainda. Quando o STO ou um head enviar, ela aparece aqui.' : 'Nenhuma ligação recebida.') : UI.sec === 'env' ? 'Nenhuma ligação enviada.' : UI.pasta ? 'Esta pasta está vazia. Use Adicionar ou arraste arquivos de áudio para cá.' : 'A biblioteca está vazia. Use Adicionar ou arraste arquivos de áudio para cá.';
  const col2 = `<section class="lcol2 ${UI.sec === 'bib' ? 'ldrop' : ''}"><div class="lhd"><h2>${esc(titulo)}</h2>${cSel ? '<span class="tag ln">compartilhada pelo STO · só ouvir</span>' : ''}${pSel && pf === 'admin' ? `<button class="lgh" data-compp="${pSel.id}" title="Heads e diretoria ouvem as ligações desta pasta">${pSel.compartilhada ? '◈ Compartilhada · parar' : 'Compartilhar com heads'}</button>` : ''}${pSel ? `<button class="lgh" data-renp="${pSel.id}">Renomear</button><button class="lgh" data-delp="${pSel.id}">Excluir pasta</button>` : ''}</div>
    <div class="ltb"><input id="lbusca" type="search" placeholder="Buscar título, agente ou texto" value="${esc(UI.q)}" autocomplete="off">${UI.sec === 'bib' ? '<button class="btn s" id="addbib">Adicionar</button>' : ''}</div>
    <div class="llist">${ITENS.map(linha).join('') || `<div class="lvz">${vazio}</div>`}<div class="lvz" id="lsemres" hidden>Nada encontrado.</div></div></section>`;

  const col3 = `<aside class="lcol3">${it ? detalhe(it) : '<div class="lvz">Escolha uma ligação na lista.</div>'}</aside>`;
  const stPed = { pendente: ['aguardando', 'yl'], atendido: ['atendido', 'ok'], recusado: ['recusado', 'ln'] };
  const pedLinha = (x, gestor) => `<div class="li" style="align-items:flex-start"><div class="tx"><div class="row" style="gap:6px;flex-wrap:wrap"><b class="sm">${gestor ? esc(nomeAgente(x)) + ' · ' : ''}${x.data ? fdy(x.data) : 'sem data'}${x.hora ? ' · ' + esc(x.hora) : ''}</b><span class="tag ${(stPed[x.status] || stPed.pendente)[1]}">${(stPed[x.status] || stPed.pendente)[0]}</span></div>
    <div class="sm">${esc(x.descricao)}</div>${x.resposta || x.respondido_nome ? `<div class="sm mut">${x.respondido_nome ? esc(x.respondido_nome) + ': ' : ''}${esc(x.resposta || '')}</div>` : ''}</div>
    ${gestor && x.status === 'pendente' ? `<div class="row" style="gap:6px"><button class="btn s" data-pedok="${x.id}">Atendido</button><button class="btn s" data-pedno="${x.id}">Recusar</button></div>` : ''}</div>`;
  if (UI.sec === 'ped' && !SO_OUVE) {
    const pend = PED.filter((x) => x.status === 'pendente'), feitos = PED.filter((x) => x.status !== 'pendente').slice(0, 50);
    return `<div class="top"><div><h1>Ligações</h1><div class="sub">Pedidos dos agentes. Mande a ligação pela Biblioteca (Enviar) e marque como atendido.</div></div><button class="btn p" id="nlig">Nova ligação</button></div>
    <div class="lib">${col1}<section class="lcol2" style="grid-column:span 2"><div class="lhd"><h2>Pedidos de ligação</h2></div><div style="padding:12px">
      <div class="lsec">Aguardando</div>${pend.length ? `<div class="list">${pend.map((x) => pedLinha(x, true)).join('')}</div>` : '<div class="lvz">Nenhum pedido aguardando.</div>'}
      <div class="lsec" style="margin-top:14px">Respondidos</div>${feitos.length ? `<div class="list">${feitos.map((x) => pedLinha(x, true)).join('')}</div>` : '<div class="lvz">Nenhum ainda.</div>'}</div></section></div>`;
  }
  const meusPed = AGT ? `<div class="card mt"><div class="row"><h2 style="margin:0;flex:1">Meus pedidos de ligação</h2><button class="btn s" id="pedlig">Pedir ligação</button></div>${PED.length ? `<div class="list" style="margin-top:8px">${PED.slice(0, 10).map((x) => pedLinha(x, false)).join('')}</div>` : '<p class="sm mut" style="margin:8px 0 0">Quer ouvir uma ligação sua? Peça aqui: o STO ou o seu head envia para você.</p>'}</div>` : '';
  const html = SO_OUVE
    ? `<div class="top"><div><h1>Ligações</h1><div class="sub">${AGT ? `Ligações que o STO e o seu head enviaram para você ouvir. Cada uma fica disponível por ${DIAS_AGENTE} dias.` : 'Ligações que o STO, a diretoria e os heads enviaram para você.'}</div></div></div>
    <div class="lib so ${it && !largo() ? 'det' : ''}">${col2}${col3}</div>${meusPed}`
    : `<div class="top"><div><h1>Ligações</h1><div class="sub">Gravações avulsas para treinamento e exemplos. Áudio de feedback fica no card do feedback.</div></div><button class="btn p" id="nlig">Nova ligação</button></div>
    <div class="lib ${it && !largo() ? 'det' : ''}">${col1}${col2}${col3}</div>`;
  if (it) setTimeout(() => tocar(it), 0);
  if (UI.q) setTimeout(filtrar, 0);
  return html;
}

function detalhe(x) {
  if (x.grupo) return detalheGrupo(x);
  if (x.comp) return `<button class="lvolta" id="lvolta">‹ Voltar à lista</button><h3 class="ldt">${esc(x.nome)}</h3>
    <div class="sm mut"><span class="tag ${TIPOS[x.tipo][1]}">${TIPOS[x.tipo][0]}</span> ${x.agente_nome ? '· ' + esc(x.agente_nome) + ' ' : ''}· ${hora(x.criado_em)}${x.duracao != null ? ' · ' + dur(x.duracao) : ''}</div>
    <div class="sm" style="margin-top:6px">Compartilhada pelo STO · pasta ${esc(x.pasta_nome || '')}</div>
    <div class="lpl"><audio controls preload="metadata" data-au="${x.chave}"></audio><div class="lvel" role="group" aria-label="Velocidade">${[1, 1.25, 1.5, 2].map((v) => `<button class="${v === vel() ? 'on' : ''}" data-vel="${v}">${String(v).replace('.', ',')}x</button>`).join('')}</div></div>
    <div class="lac"><button class="btn s" data-baixar="${x.chave}">Baixar</button></div>
    ${x.observacao ? `<div class="lsec">Observação</div><div class="lobs">${esc(x.observacao)}</div>` : ''}
    ${x.transcricao ? `<div class="lsec">Transcrição</div><div class="ltx">${esc(x.transcricao)}</div>` : ''}`;
  const VELS = [1, 1.25, 1.5, 2];
  const bib = UI.sec === 'bib', env = UI.sec === 'env', rec = UI.sec === 'rec';
  const acoes = [
    !rec ? `<button class="btn s" data-encam="${x.envio}">Enviar</button>` : '',
    SO_OUVE ? '' : `<button class="btn s" data-baixar="${x.chave}">Baixar</button>`,
    bib ? `<button class="btn s" data-editar="${x.pasta.id}">Editar</button>` : '',
    (env && !x.pasta?.pasta_id) || (rec && !SO_OUVE && !x.salva) ? `<button class="btn s" data-salvar="${x.envio}">Salvar na pasta</button>` : '',
    rec && x.salva ? `<span class="sm mut">Salva em ${esc(PASTAS.find((p) => p.id === x.salva)?.nome || 'pasta')}</span>` : '',
    (bib || (env && x.pasta?.pasta_id)) ? `<label class="lmv">Pasta <select data-mover="${x.pasta.id}"><option value="">${env || !x.pasta.bib ? 'Tirar da pasta' : 'Sem pasta'}</option>${PASTAS.map((p) => `<option value="${p.id}" ${p.id === x.pasta.pasta_id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label>` : '',
    bib ? `<button class="btn s lgh-d" data-tirar="${x.envio}">${x.dest.length ? 'Tirar da biblioteca' : 'Apagar'}</button>` : '',
    env ? `<button class="btn s lgh-d" data-apagar="${x.envio}">Apagar envio</button>` : '',
  ].join('');
  const ate = fdy(expira(x.criado_em).toISOString().slice(0, 10)), exp = restam(x.criado_em) === 0;
  const quem = rec ? `De <b>${esc(x.de_nome)}</b>${AGT ? ` · <span class="tag ${restam(x.criado_em) <= 2 ? 'co' : 'ln'}">disponível até ${ate}</span>` : ''}`
    : x.dest.length ? `Enviada para ${x.dest.map((d) => `<b>${esc(d.nome)}</b>${d.agente ? ` <span class="tag ${exp ? 'ln' : 'yl'}">${exp ? 'já sumiu para o agente' : 'agente vê até ' + ate}</span>` : ''}`).join(', ')}` : 'Só na biblioteca';
  const resp = env ? x.dest.filter((d) => d.resp).map((d) => `<div class="lres"><b>${esc(d.nome)}</b> respondeu${d.nova ? ' <span class="tag co">nova</span>' : ''} <span class="mut">· ${hora(d.em)}</span><div>${esc(d.resp)}</div></div>`).join('') : '';
  const responder = !rec ? '' : x.resposta
    ? `<div class="lsec">Sua resposta</div><div class="lres"><span class="mut">${hora(x.respondida_em)}</span><div>${esc(x.resposta)}</div></div>`
    : `<div class="lsec">Responder <span class="mut">(opcional)</span></div><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn s" data-rok="${x.id}">Recebido, obrigado(a)!</button><button class="btn s" data-rmsg="${x.id}">Escrever resposta</button></div><div data-rbox="${x.id}"></div>`;
  const trans = x.transcricao
    ? `<div class="ltx">${esc(x.transcricao)}</div><div class="row" style="gap:8px;margin-top:8px"><button class="btn s" data-copiar="${x.chave}">Copiar</button><span class="sm mut">Automática; pode errar nomes e termos.</span></div>`
    : `<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn s" data-trans="${x.chave}" ${TR.ativo ? 'disabled' : ''}>Transcrever</button><span class="sm mut" data-trst="${x.envio}">${TR.ativo === x.envio ? esc(TR.msg) : ''}</span></div>`;
  return `<button class="lvolta" id="lvolta">‹ Voltar à lista</button>
    <h3 class="ldt">${esc(x.nome)}</h3>
    <div class="sm mut"><span class="tag ${TIPOS[x.tipo][1]}">${TIPOS[x.tipo][0]}</span> ${x.agente_nome ? '· ' + esc(x.agente_nome) + ' ' : ''}· ${hora(x.criado_em)}${x.duracao != null ? ' · ' + dur(x.duracao) : ''}</div>
    <div class="sm" style="margin-top:6px">${quem}</div>
    <div class="lpl"><audio controls preload="metadata" data-au="${x.chave}" ${SO_OUVE ? 'controlslist="nodownload" oncontextmenu="return false"' : ''}></audio>
    <div class="lvel" role="group" aria-label="Velocidade">${VELS.map((v) => `<button class="${v === vel() ? 'on' : ''}" data-vel="${v}">${String(v).replace('.', ',')}x</button>`).join('')}</div></div>
    <div class="lac">${acoes}</div>
    ${x.observacao ? `<div class="lsec">Observação</div><div class="lobs">${esc(x.observacao)}</div>` : ''}
    ${resp ? `<div class="lsec">Respostas</div>${resp}` : ''}${responder}
    <div class="lsec">Transcrição</div>${trans}
    ${SO_OUVE ? '' : `<div class="sm mut" style="margin-top:14px">${esc(x.nome_arquivo)}</div>`}`;
}

/* envio com vários áudios: cabeçalho do envio e cada áudio com o seu player, download e transcrição */
function detalheGrupo(G) {
  const VELS = [1, 1.25, 1.5, 2];
  const env = UI.sec === 'env', rec = UI.sec === 'rec';
  const ate = fdy(expira(G.criado_em).toISOString().slice(0, 10)), exp = restam(G.criado_em) === 0;
  const quem = rec ? `De <b>${esc(G.de_nome)}</b>${AGT ? ` · <span class="tag ${restam(G.criado_em) <= 2 ? 'co' : 'ln'}">disponível até ${ate}</span>` : ''}`
    : `Enviado para ${G.dest.map((d) => `<b>${esc(d.nome)}</b>${d.agente ? ` <span class="tag ${exp ? 'ln' : 'yl'}">${exp ? 'já sumiu para o agente' : 'agente vê até ' + ate}</span>` : ''}`).join(', ')}`;
  const ids = G.itens.map((y) => y.id).join(',');
  const respostas = env ? [...new Map(G.itens.flatMap((y) => y.dest.filter((d) => d.resp)).map((d) => [d.nome + d.resp, d])).values()]
    .map((d) => `<div class="lres"><b>${esc(d.nome)}</b> respondeu${d.nova ? ' <span class="tag co">nova</span>' : ''} <span class="mut">· ${hora(d.em)}</span><div>${esc(d.resp)}</div></div>`).join('') : '';
  const r0 = G.itens.find((y) => y.resposta);
  const responder = !rec ? '' : r0
    ? `<div class="lsec">Sua resposta</div><div class="lres"><span class="mut">${hora(r0.respondida_em)}</span><div>${esc(r0.resposta)}</div></div>`
    : `<div class="lsec">Responder <span class="mut">(opcional)</span></div><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn s" data-rok="${ids}">Recebido, obrigado(a)!</button><button class="btn s" data-rmsg="${ids}">Escrever resposta</button></div><div data-rbox="${ids}"></div>`;
  const audio = (y) => `<div class="card" style="padding:12px;margin-top:10px"><div class="row" style="gap:8px"><b class="sm" style="flex:1;min-width:0;overflow-wrap:anywhere">${esc(y.nome)}</b><span class="sm mut">${dur(y.duracao)}</span></div>
    <div class="lpl"><audio controls preload="metadata" data-au="${y.chave}" ${SO_OUVE ? 'controlslist="nodownload" oncontextmenu="return false"' : ''}></audio></div>
    <div class="lac">${SO_OUVE ? '' : `<button class="btn s" data-baixar="${y.chave}">Baixar</button>`}${env ? `<button class="btn s" data-encam="${y.envio}">Enviar</button>` : ''}${(env && !y.pasta?.pasta_id) || (rec && !SO_OUVE && !y.salva) ? `<button class="btn s" data-salvar="${y.envio}">Salvar na pasta</button>` : ''}${rec && y.salva ? `<span class="sm mut">Salva em ${esc(PASTAS.find((p) => p.id === y.salva)?.nome || 'pasta')}</span>` : ''}</div>
    ${y.transcricao ? `<details style="margin-top:6px"><summary class="sm">Transcrição</summary><div class="ltx">${esc(y.transcricao)}</div><button class="btn s" data-copiar="${y.chave}" style="margin-top:6px">Copiar</button></details>`
      : `<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:6px"><button class="btn s" data-trans="${y.chave}" ${TR.ativo ? 'disabled' : ''}>Transcrever</button><span class="sm mut" data-trst="${y.envio}">${TR.ativo === y.envio ? esc(TR.msg) : ''}</span></div>`}</div>`;
  return `<button class="lvolta" id="lvolta">‹ Voltar à lista</button>
    <h3 class="ldt">${esc(G.nome)}</h3>
    <div class="sm mut"><span class="tag ${TIPOS[G.tipo][1]}">${TIPOS[G.tipo][0]}</span> ${G.agente_nome ? '· ' + esc(G.agente_nome) + ' ' : ''}· ${hora(G.criado_em)} · ${G.itens.length} áudios · ${dur(G.duracao)}</div>
    <div class="sm" style="margin-top:6px">${quem}</div>
    <div class="lvel" role="group" aria-label="Velocidade" style="margin-top:10px">${VELS.map((v) => `<button class="${v === vel() ? 'on' : ''}" data-vel="${v}">${String(v).replace('.', ',')}x</button>`).join('')}</div>
    ${env ? `<div class="lac" style="margin-top:8px"><button class="btn s" data-renlote="${G.lote}">Renomear envio</button><button class="btn s lgh-d" data-apagarg="${G.itens.map((y) => y.envio).join(',')}">Apagar envio</button></div>` : ''}
    ${G.observacao ? `<div class="lsec">Observação</div><div class="lobs">${esc(G.observacao)}</div>` : ''}
    ${respostas ? `<div class="lsec">Respostas</div>${respostas}` : ''}${responder}
    <div class="lsec">Áudios</div>${G.itens.map(audio).join('')}`;
}

async function urlDe(x, baixar) {
  if (!baixar && URLS[x.arquivo]) return URLS[x.arquivo];
  const { data, error } = await sb.storage.from('ligacoes').createSignedUrl(x.arquivo, 4 * 3600, baixar ? { download: x.nome_arquivo } : undefined);
  if (error) { toast('Não foi possível abrir o áudio: ' + error.message); return null; }
  if (!baixar) URLS[x.arquivo] = data.signedUrl;
  return data.signedUrl;
}
const BLOBS = {};
async function tocar(x, tent = 0) {
  if (x.grupo) { for (const y of x.itens) await tocar(y); return; }
  const a = document.querySelector(`audio[data-au="${x.chave}"]`);
  if (!a) { if (tent < 15) setTimeout(() => tocar(x, tent + 1), 200); return; }   // a tela ainda está montando
  if (a.getAttribute('src')) return;
  if (BLOBS[x.arquivo]) { a.src = BLOBS[x.arquivo]; return; }
  const u = await urlDe(x); if (!u) return;
  // .wav de telefonia: se o navegador não abrir em alguns segundos, baixa e corrige o arquivo aqui mesmo
  if (/\.wav$/i.test(x.arquivo)) {
    let ok = false; const pronto = () => { ok = true; };
    a.addEventListener('loadedmetadata', pronto, { once: true });
    const tentar = () => { if (!ok && !a.dataset.conserto) { a.dataset.conserto = '1'; consertar(a, x, u); } };
    a.addEventListener('error', tentar, { once: true });
    setTimeout(tentar, 6000);
  }
  a.src = u;
}
async function consertar(a, x, u) {
  avisoAu(a, 'Preparando o áudio…');
  try {
    const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status);
    const total = +r.headers.get('content-length') || 0, rd = r.body.getReader(), partes = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; partes.push(value); n += value.length; if (total) avisoAu(a, `Preparando o áudio… ${Math.round((n / total) * 100)}%`); }
    const buf = await new Blob(partes).arrayBuffer();
    const blob = consertarWav(buf);
    if (!blob) return avisoAu(a, 'Este áudio está num formato que o navegador não toca. Use Baixar para ouvir no computador.');
    const bu = URL.createObjectURL(blob); BLOBS[x.arquivo] = bu;
    const t = a.currentTime || 0; a.src = bu; a.currentTime = t; avisoAu(a, '');
  } catch (er) { avisoAu(a, 'Não foi possível carregar o áudio: ' + er.message); }
}
function filtrar() {
  const q = UI.q.trim().toLowerCase(); let n = 0;
  document.querySelectorAll('.lrow').forEach((r) => { const ok = !q || r.dataset.busca.includes(q); r.hidden = !ok; if (ok) n++; });
  const s = $('#lsemres'); if (s) s.hidden = !(q && n === 0 && ITENS.length);
}
async function responder(id, texto, render) {
  for (const um of String(id).split(',')) {   // envio com vários áudios: a resposta vale para todos
    const { error } = await sb.rpc('responder_ligacao', { p_id: um, p_texto: texto });
    if (error) return toast(error.message);
  }
  toast('Resposta enviada.'); return render();
}

/* ---------- formulários ---------- */
async function opcoes() {
  const [ds, ag] = await Promise.all([sb.rpc('destinatarios_ligacao'), sb.from('agentes').select('id, nome, equipe_id').eq('papel', 'agente').eq('ativo', true).order('nome')]);
  return { dest: ds.data || [], ags: ag.data || [] };
}
const selTipo = (v = 'boa') => `<select id="ltipo">${Object.entries(TIPOS).map(([k, [n]]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
const selAg = (ags) => `<select id="lag"><option value="">—</option>${ags.map((a) => `<option value="${a.id}">${esc(a.nome)}</option>`).join('')}</select>`;
const selPasta = (sel) => `<select id="lpasta"><option value="">Sem pasta</option>${PASTAS.map((p) => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select>`;
const chipsDest = (dest, nome) => dest.map((d) => `<label class="chip nb" style="cursor:pointer"><input type="checkbox" name="${nome}" value="${d.id}" style="margin:0 6px 0 0">${esc(d.nome)}</label>`).join('');
const pastaAtual = () => (UI.sec === 'bib' && UI.pasta && UI.pasta !== 'raiz' ? UI.pasta : '');

function medir(fa) {
  return new Promise((ok) => {
    let feito = false; const a = new Audio(); const u = URL.createObjectURL(fa);
    const fim = (v) => { if (feito) return; feito = true; URL.revokeObjectURL(u); ok(v); };
    a.preload = 'metadata'; a.onloadedmetadata = () => fim(Number.isFinite(a.duration) ? Math.round(a.duration) : null); a.onerror = () => fim(null);
    setTimeout(() => fim(null), 5000); a.src = u;
  });
}
async function subir(ctx, fa, linhas) {
  const envio = crypto.randomUUID();
  const path = `${ctx.perfil.id}/${envio}-${fa.name.replace(/[^\w.\-]+/g, '_')}`;
  const duracao = await medir(fa);
  const up = await sb.storage.from('ligacoes').upload(path, fa, { contentType: fa.type || 'audio/mpeg' });
  if (up.error) return { erro: 'O áudio não subiu: ' + up.error.message };
  const { error } = await sb.from('ligacoes').insert(linhas.map((l) => ({ envio, arquivo: path, nome_arquivo: fa.name, duracao, ...l })));
  if (error) { await sb.storage.from('ligacoes').remove([path]); return { erro: error.message }; }
  return { envio };
}

/* "Salvar na pasta": enviada ou recebida entra na biblioteca, na pasta escolhida (o áudio é o mesmo) */
function formSalvarPasta(envio, ctx, render) {
  if (!PASTAS.length) return toast('Crie uma pasta primeiro (Nova pasta, na lista da esquerda).');
  modal(`<h2>Salvar na pasta</h2><form class="form" id="fsalv"><label class="f">Pasta<select id="spasta" required>${PASTAS.map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')}</select></label>
    <div class="err" id="serr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#fsalv').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const pasta = $('#spasta').value, eu = ctx.perfil.id;
    const minha = L.find((y) => y.envio === envio && y.de === eu && !y.para), o = minha || L.find((y) => y.envio === envio);
    if (!o) return closeM();
    const r = minha ? await sb.from('ligacoes').update({ pasta_id: pasta }).eq('id', minha.id)
      : await sb.from('ligacoes').insert({ envio: o.envio, arquivo: o.arquivo, nome_arquivo: o.nome_arquivo, duracao: o.duracao, titulo: o.titulo, tipo: o.tipo, agente_id: o.agente_id, observacao: o.observacao, para: null, pasta_id: pasta });
    if (r.error) return ($('#serr').textContent = r.error.message);
    closeM(); toast(`Salva em ${PASTAS.find((p) => p.id === pasta)?.nome}.`); render();
  });
}

/* nova ligação: envia para quem marcar e, se quiser (ou se não marcar ninguém), guarda na biblioteca */
async function formEnviar(ctx, render) {
  const { dest, ags } = await opcoes();
  modal(`<h2>Nova ligação</h2><form class="form" id="flig">
  <label class="f">Áudio<input type="file" id="larq" accept="${ACEITA}" multiple required><span class="sm mut" style="font-weight:400">Pode escolher vários arquivos de uma vez (segure Ctrl ao clicar). Eles vão juntos num envio só, com o título do envio.</span></label>
  <label class="f" id="ltitw">Título<input id="ltit" maxlength="120" placeholder="Ex.: Contorno de objeção de preço bem feito"></label>
  <div class="f"><span>Enviar para <span class="mut">(opcional)</span></span><div class="chips" style="margin-top:6px">${dest.length ? chipsDest(dest, 'lpara') : '<span class="sm mut">Ainda não há contas de head para receber.</span>'}</div></div>
  <label class="f">Pasta da biblioteca <span class="mut">(opcional: quem não escolher pasta e enviar para alguém fica só em Enviadas)</span>${selPasta(pastaAtual())}</label>
  <div class="fr"><label class="f">Tipo${selTipo()}</label><label class="f">Agente (opcional)${selAg(ags)}</label></div>
  <label class="f">Observação<textarea id="lobs" rows="3" placeholder="O que ouvir nessa ligação, para que usar…"></textarea></label>
  <div class="err" id="lerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  // com mais de um arquivo, o título de cada ligação é o nome do arquivo (dá para editar depois)
  $('#larq').addEventListener('change', () => { const n = $('#larq').files.length; $('#ltitw').firstChild.textContent = n > 1 ? 'Título do envio' : 'Título'; });
  $('#flig').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = ev.submitter || $('#flig .btn.p'); const err = $('#lerr');
    const para = [...document.querySelectorAll('[name=lpara]:checked')].map((i) => i.value);
    const pasta = $('#lpasta').value || null;
    const guarda = !!pasta || !para.length;   // sem ninguém marcado vai para a biblioteca; com pasta escolhida, também
    const fs = [...$('#larq').files];
    if (!fs.length) return (err.textContent = 'Anexe o áudio.');
    const grandes = fs.filter((f) => f.size > 50 * 1024 * 1024); if (grandes.length) return (err.textContent = `Passa de 50 MB: ${grandes.map((f) => f.name).join(', ')}`);
    btn.disabled = true;
    const tituloEnvio = $('#ltit').value.trim(), titulo = fs.length === 1 ? tituloEnvio : '';
    const lote = fs.length > 1 ? { lote: crypto.randomUUID(), lote_titulo: tituloEnvio || `${fs.length} ligações` } : {};
    const falhas = []; let ultimo = null, ok = 0;
    for (let i = 0; i < fs.length; i++) {
      err.textContent = fs.length > 1 ? `Enviando ${i + 1} de ${fs.length}…` : 'Enviando…';
      const base = { ...lote, titulo: titulo || semExt(fs[i].name), agente_id: $('#lag').value || null, tipo: $('#ltipo').value, observacao: $('#lobs').value.trim() || null };
      const linhas = [...para.map((p) => ({ ...base, para: p })), ...(guarda ? [{ ...base, para: null, pasta_id: pasta, biblioteca: !para.length }] : [])];
      const r = await subir(ctx, fs[i], linhas);
      if (r.erro) falhas.push(`${fs[i].name}: ${r.erro}`); else { ultimo = r.envio; ok++; }
    }
    if (para.length) UI.sec = 'env'; else { UI.sec = 'bib'; UI.pasta = pasta || ''; }
    if (ultimo) UI.sel = ultimo; UI.q = '';
    if (falhas.length) { btn.disabled = false; err.textContent = 'Não foram: ' + falhas.join(' · '); if (ok) render(); return; }
    closeM(); await render();
    const qual = ok > 1 ? `${ok} ligações` : 'Ligação';
    toast(para.length ? `${qual} enviada${ok > 1 ? 's' : ''} para ${para.length} pessoa${para.length > 1 ? 's' : ''}${pasta ? ` e guardada${ok > 1 ? 's' : ''} em ${PASTAS.find((p) => p.id === pasta)?.nome}` : ''}.` : `${qual} guardada${ok > 1 ? 's' : ''} na biblioteca.`);
  });
}

/* adicionar várias gravações do computador direto na biblioteca (botão ou arrastando para a lista) */
async function formBiblioteca(ctx, render, arquivos) {
  const { ags } = await opcoes();
  modal(`<h2>Adicionar à biblioteca</h2><form class="form" id="fpas">
  <label class="f">Arquivos de áudio<input type="file" id="parq" accept="${ACEITA}" multiple required><span class="sm mut" style="font-weight:400">Pode escolher vários. O título de cada um começa com o nome do arquivo e dá para editar depois.</span></label>
  <div class="fr"><label class="f">Pasta${selPasta(pastaAtual())}</label><label class="f">Tipo${selTipo('outra')}</label></div>
  <label class="f">Agente (opcional)${selAg(ags)}</label>
  <label class="f">Observação (opcional, vale para todos)<textarea id="lobs" rows="2"></textarea></label>
  <div class="err" id="perr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Adicionar</button></div></form>`);
  if (arquivos?.length) { const dt = new DataTransfer(); [...arquivos].forEach((f) => dt.items.add(f)); $('#parq').files = dt.files; }
  $('#fpas').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = ev.submitter || $('#fpas .btn.p'); const err = $('#perr');
    const fs = [...$('#parq').files];
    if (!fs.length) return (err.textContent = 'Escolha ao menos um arquivo.');
    const grandes = fs.filter((f) => f.size > 50 * 1024 * 1024); if (grandes.length) return (err.textContent = `Passa de 50 MB: ${grandes.map((f) => f.name).join(', ')}`);
    btn.disabled = true;
    const pasta = $('#lpasta').value || null;
    const comum = { para: null, biblioteca: true, pasta_id: pasta, agente_id: $('#lag').value || null, tipo: $('#ltipo').value, observacao: $('#lobs').value.trim() || null };
    const falhas = []; let ultimo = null;
    for (let i = 0; i < fs.length; i++) {
      err.textContent = `Subindo ${i + 1} de ${fs.length}…`;
      const r = await subir(ctx, fs[i], [{ ...comum, titulo: semExt(fs[i].name) }]); if (r.erro) falhas.push(`${fs[i].name}: ${r.erro}`); else ultimo = r.envio;
    }
    UI.sec = 'bib'; UI.pasta = pasta || ''; UI.q = ''; if (ultimo) UI.sel = ultimo;
    if (falhas.length) { btn.disabled = false; err.textContent = 'Não subiram: ' + falhas.join(' · '); if (falhas.length < fs.length) render(); return; }
    closeM(); await render(); toast(`${fs.length} ligaç${fs.length > 1 ? 'ões adicionadas' : 'ão adicionada'} à biblioteca.`);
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

function formPasta(render, p) {
  modal(`<h2>${p ? 'Renomear pasta' : 'Nova pasta'}</h2><form class="form" id="fsub"><label class="f">Nome<input id="snome" maxlength="60" required value="${esc(p?.nome || '')}" placeholder="Ex.: Objeções de preço"></label>
  <div class="err" id="serr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#snome').focus();
  $('#fsub').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const nome = $('#snome').value.trim(); if (!nome) return;
    const r = p ? await sb.from('ligacoes_pastas').update({ nome }).eq('id', p.id) : await sb.from('ligacoes_pastas').insert({ nome }).select('id').single();
    if (r.error) return ($('#serr').textContent = r.error.message);
    if (!p && r.data) { UI.sec = 'bib'; UI.pasta = r.data.id; UI.sel = null; }
    closeM(); render();
  });
}

/* ---------- transcrição no navegador ---------- */
function status(envio, msg) {
  TR.msg = msg; const el = document.querySelector(`[data-trst="${envio}"]`); if (el) el.textContent = msg;
}
const mb = (n) => Math.round(n / 1048576);
async function transcrever(x, render) {
  if (!x || TR.ativo) return;
  TR.ativo = x.envio; document.querySelectorAll('[data-trans]').forEach((b) => (b.disabled = true));
  status(x.envio, 'Preparando o áudio…');
  let audio;
  try {
    const u = await urlDe(x); if (!u) throw new Error();
    const buf = await (await fetch(u)).arrayBuffer();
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

/* ---------- enviar e apagar ---------- */
async function encaminhar(ctx, envio, render) {
  const base = L.find((y) => y.envio === envio && y.de === ctx.perfil.id && !y.para) || L.find((y) => y.envio === envio && y.de === ctx.perfil.id); if (!base) return;
  const ja = new Set(L.filter((y) => y.envio === envio && y.para).map((y) => y.para));
  const { data: ds } = await sb.rpc('destinatarios_ligacao'); const dest = (ds || []).filter((d) => !ja.has(d.id));
  if (!dest.length) return toast(ja.size ? 'Já foi enviada para todas as contas disponíveis.' : 'Ainda não há contas de head para receber.');
  modal(`<h2>Enviar ligação</h2><p class="sm mut" style="margin-top:0">${esc(base.titulo || base.nome_arquivo)}</p><form class="form" id="fenc"><div class="chips">${chipsDest(dest, 'epara')}</div>
  <div class="err" id="eerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Enviar</button></div></form>`);
  $('#fenc').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const para = [...document.querySelectorAll('[name=epara]:checked')].map((i) => i.value);
    if (!para.length) return ($('#eerr').textContent = 'Escolha para quem enviar.');
    const ag = await sb.from('ligacoes').select('agente_id').eq('envio', envio).limit(1);
    const linha = { envio, titulo: base.titulo || null, agente_id: ag.data?.[0]?.agente_id || null, tipo: base.tipo, observacao: base.observacao, arquivo: base.arquivo, nome_arquivo: base.nome_arquivo, duracao: base.duracao ?? null, transcricao: base.transcricao || null };
    const { error } = await sb.from('ligacoes').insert(para.map((p) => ({ ...linha, para: p })));
    if (error) return ($('#eerr').textContent = error.message);
    closeM(); await render(); toast(`Ligação enviada para ${para.length} pessoa${para.length > 1 ? 's' : ''}.`);
  });
}
/* apaga linhas de um envio; o arquivo só sai do armazenamento quando nenhuma linha usa mais */
async function apagarLinhas(envio, soBiblioteca, render, msg) {
  const itens = L.filter((y) => y.envio === envio); if (!itens.length) return;
  let q = sb.from('ligacoes').delete().eq('envio', envio); q = soBiblioteca ? q.is('para', null) : q.not('para', 'is', null);
  const { error } = await q; if (error) return toast(error.message);
  if (!itens.some((y) => (soBiblioteca ? y.para : !y.para))) await sb.storage.from('ligacoes').remove([itens[0].arquivo]);
  UI.sel = null; if (msg) toast(msg); render();
}

/* arrastar arquivos para a lista da biblioteca */
let CTXR = null;
document.addEventListener('dragover', (e) => { const z = e.target.closest?.('.lcol2.ldrop'); if (z && e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); z.classList.add('sobre'); } });
document.addEventListener('dragleave', (e) => { const z = e.target.closest?.('.lcol2.ldrop'); if (z && !z.contains(e.relatedTarget)) z.classList.remove('sobre'); });
document.addEventListener('drop', (e) => {
  const z = e.target.closest?.('.lcol2.ldrop'); if (!z || !CTXR) return;
  e.preventDefault(); z.classList.remove('sobre');
  const fs = [...e.dataTransfer.files].filter((f) => f.type.startsWith('audio/') || /\.(wav|mp3|ogg|m4a|gsm|opus|webm)$/i.test(f.name));
  if (!fs.length) return toast('Arraste arquivos de áudio.');
  formBiblioteca(CTXR.ctx, CTXR.render, fs);
});

export async function acoesLigacoes(e, ctx, render) {
  if (ctx.rota !== 'ligacoes') return;
  CTXR = { ctx, render };
  if (e.type === 'input') { if (e.target.id === 'lbusca') { UI.q = e.target.value; filtrar(); } return; }
  if (e.type === 'change') {
    const s = e.target.closest('[data-mover]'); if (!s) return;
    const { error } = await sb.from('ligacoes').update({ pasta_id: s.value || null }).eq('id', s.dataset.mover);
    if (error) return toast(error.message);
    toast(s.value ? `Movida para ${PASTAS.find((p) => p.id === s.value)?.nome}.` : 'Movida para Sem pasta.'); return render();
  }
  if (e.type !== 'click') return;
  const b = e.target.closest('button'); if (!b) return;
  if (SO_OUVE && (b.id === 'nlig' || b.id === 'addbib' || b.id === 'npasta' || b.dataset.ls || b.dataset.encam || b.dataset.apagar || b.dataset.tirar || b.dataset.editar)) return;
  if (b.id === 'pedlig') return formPedido(render);
  if (b.dataset.pedok || b.dataset.pedno) return responderPedido(b.dataset.pedok || b.dataset.pedno, !!b.dataset.pedok, render);
  if (b.dataset.compp) {
    const p = PASTAS.find((y) => y.id === b.dataset.compp); if (!p) return;
    const { error } = await sb.from('ligacoes_pastas').update({ compartilhada: !p.compartilhada }).eq('id', p.id); if (error) return toast(error.message);
    toast(p.compartilhada ? 'A pasta não está mais compartilhada.' : 'Pasta compartilhada: heads e diretoria já podem ouvir.'); return render();
  }
  if (b.id === 'nlig') return formEnviar(ctx, render);
  if (b.id === 'addbib') return formBiblioteca(ctx, render);
  if (b.dataset.salvar) return formSalvarPasta(b.dataset.salvar, ctx, render);
  if (b.id === 'npasta') return formPasta(render);
  if (b.id === 'lvolta') { UI.sel = null; document.querySelector('.lib')?.classList.remove('det'); return; }
  if (b.dataset.ls) { UI.sec = b.dataset.ls; UI.pasta = b.dataset.lp || ''; UI.sel = null; UI.q = ''; return render(); }
  if (b.dataset.lsel) { UI.sel = b.dataset.lsel; return render(); }
  if (b.dataset.renp) return formPasta(render, PASTAS.find((p) => p.id === b.dataset.renp));
  if (b.dataset.delp) {
    const p = PASTAS.find((y) => y.id === b.dataset.delp);
    if (!confirm(`Excluir a pasta "${p?.nome}"? As ligações dela não são apagadas: passam para "Sem pasta".`)) return;
    const { error } = await sb.from('ligacoes_pastas').delete().eq('id', b.dataset.delp); if (error) return toast(error.message);
    UI.pasta = ''; toast('Pasta excluída.'); return render();
  }
  if (b.dataset.editar) return formEditar(b.dataset.editar, render);
  if (b.dataset.rok) return responder(b.dataset.rok, 'Recebido, obrigado(a)!', render);
  if (b.dataset.renlote) {
    const G = ITENS.find((y) => y.grupo && y.lote === b.dataset.renlote);
    modal(`<h2>Renomear envio</h2><form class="form" id="frlote"><label class="f">Título do envio<input id="rlt" maxlength="120" required value="${esc(G?.nome || '')}"></label>
      <div class="err" id="rlerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
    $('#frlote').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const { error } = await sb.rpc('renomear_envio', { p_lote: b.dataset.renlote, p_titulo: $('#rlt').value });
      if (error) return ($('#rlerr').textContent = error.message);
      closeM(); toast('Título do envio atualizado.'); render();
    });
    return;
  }
  if (b.dataset.apagarg) {
    if (!confirm('Apagar este envio com todos os áudios? Quem recebeu deixa de ter acesso.')) return;
    for (const e2 of b.dataset.apagarg.split(',')) await apagarLinhas(e2, false, () => {}, '');
    toast('Envio apagado.'); return render();
  }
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
  const x = [...ITENS, ...COMP, ...ITENS.flatMap((g) => g.itens || [])].find((y) => y.chave === (b.dataset.copiar || b.dataset.trans || b.dataset.baixar));
  if (b.dataset.copiar && x) { try { await navigator.clipboard.writeText(x.transcricao); toast('Transcrição copiada.'); } catch { toast('Não foi possível copiar.'); } return; }
  if (b.dataset.trans) return transcrever(x, render);
  if (b.dataset.encam) return encaminhar(ctx, b.dataset.encam, render);
  if (b.dataset.vel) {
    const v = +b.dataset.vel; try { localStorage.setItem('sto_vel', v); } catch {}
    document.querySelectorAll('.lcol3 audio').forEach((a) => (a.playbackRate = v));
    b.parentElement.querySelectorAll('[data-vel]').forEach((y) => y.classList.toggle('on', y === b)); return;
  }
  if (b.dataset.baixar && x && !SO_OUVE) {
    const u = await urlDe(x, true); if (!u) return;
    const a = Object.assign(document.createElement('a'), { href: u, download: x.nome_arquivo }); document.body.append(a); a.click(); a.remove();
    return;
  }
  if (b.dataset.apagar) {
    const naBib = L.some((y) => y.envio === b.dataset.apagar && !y.para);
    if (!confirm(`Apagar este envio? Quem recebeu deixa de ter acesso ao áudio.${naBib ? ' A ligação continua na sua biblioteca.' : ''}`)) return;
    return apagarLinhas(b.dataset.apagar, false, render, 'Envio apagado.');
  }
  if (b.dataset.tirar) {
    const enviada = L.some((y) => y.envio === b.dataset.tirar && y.para);
    if (!confirm(enviada ? 'Tirar da biblioteca? Quem recebeu continua com a ligação.' : 'Apagar esta ligação? Ela não foi enviada para ninguém, então o áudio é apagado de vez.')) return;
    return apagarLinhas(b.dataset.tirar, true, render, enviada ? 'Ligação tirada da biblioteca.' : 'Ligação apagada.');
  }
}

/* ---------- pedidos de ligação (agente pede; STO e o head da equipe respondem) ---------- */
let AGN = null;
function nomeAgente(x) { return (AGN && AGN[x.agente_id]) || 'Agente'; }
sb.from('agentes').select('id, nome').then(({ data }) => { AGN = Object.fromEntries((data || []).map((a) => [a.id, a.nome])); }, () => {});
function formPedido(render) {
  modal(`<h2>Pedir ligação</h2><p class="sm mut" style="margin-top:0">Diga qual ligação você quer ouvir. O STO ou o seu head envia para você aqui em Ligações.</p>
    <form class="form" id="fped"><div class="fr"><label class="f">Dia da ligação<input type="date" id="pedd"></label><label class="f">Horário aproximado<input id="pedh" maxlength="20" placeholder="Ex.: 15h"></label></div>
    <label class="f">Qual ligação e por quê<textarea id="pedx" rows="3" required maxlength="1000" placeholder="Ex.: a ligação em que o cliente pediu desconto; quero entender onde perdi a venda"></textarea></label>
    <div class="err" id="pederr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Enviar pedido</button></div></form>`);
  $('#fped').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { error } = await sb.from('ligacao_pedidos').insert({ data: $('#pedd').value || null, hora: $('#pedh').value.trim() || null, descricao: $('#pedx').value.trim() });
    if (error) return ($('#pederr').textContent = error.message);
    closeM(); toast('Pedido enviado.'); render();
  });
}
function responderPedido(id, ok, render) {
  modal(`<h2>${ok ? 'Marcar como atendido' : 'Recusar pedido'}</h2><form class="form" id="fpedr"><label class="f">Mensagem para o agente (opcional)<textarea id="pedr" rows="2" maxlength="500" placeholder="${ok ? 'Ex.: enviei em Ligações, ouça com atenção ao contorno do preço' : 'Ex.: essa ligação não foi gravada'}"></textarea></label>
    <div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">${ok ? 'Atendido' : 'Recusar'}</button></div></form>`);
  $('#fpedr').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { error } = await sb.from('ligacao_pedidos').update({ status: ok ? 'atendido' : 'recusado', resposta: $('#pedr').value.trim() || null }).eq('id', id);
    if (error) return toast(error.message);
    closeM(); toast(ok ? 'Pedido marcado como atendido.' : 'Pedido recusado.'); render();
  });
}
