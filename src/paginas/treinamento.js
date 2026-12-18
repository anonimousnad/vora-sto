/* Área de treinamento.
   Candidato (login temporário): ata de presença dos 2 dias, pasta de cada dia (apresentação e atividades, só para ver na tela) e bloco de notas.
   Suporte e STO: sobem os materiais dos dias e veem as presenças. Financeiro: vê a ata com PIX e marca a ajuda de custo como paga.
   Heads responsáveis e diretoria: veem a ata das suas turmas. */
import { sb } from '../sb.js';
import { $, esc, fdy, toast, modal, closeM, lembrar, today } from '../ui.js';
import { telaDinheiro, respostasDinheiro } from './atv_dinheiro.js';
import { mostrarHtml } from '../visor.js';

const UI = lembrar('treinamento', { aba: 'sec0', turma: '', curso: '' }, ['aba', 'turma', 'curso']);
const brl = (v) => (+v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
let MAT = [], PRE = [], TUR = [], CAND = [], CUR = [], NOTA = '', notaTimer = null, MODO = 'inicial';

async function urlArq(m) {
  const { data, error } = await sb.storage.from('treinamento').createSignedUrl(m.arquivo, 3600);
  if (error) { toast('Não foi possível abrir o arquivo.'); return null; }
  return data.signedUrl;
}
const ehImg = (n) => /\.(png|jpe?g|gif|webp)$/i.test(n || ''), ehPdf = (n) => /\.pdf$/i.test(n || '');
const ehVid = (n) => /\.(mp4|webm|mov|m4v)$/i.test(n || ''), ehAud = (n) => /\.(mp3|m4a|wav|ogg|opus|aac)$/i.test(n || '');
// vídeo do YouTube, Vimeo ou Google Drive colado como link: vira player dentro do sistema
function embedDe(u) {
  if (!u) return null;
  let m = u.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/); if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}`;
  m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/); if (m) return `https://player.vimeo.com/video/${m[1]}`;
  m = u.match(/drive\.google\.com\/file\/d\/([\w-]+)/); if (m) return `https://drive.google.com/file/d/${m[1]}/preview`;
  return null;
}
const linkDe = (t) => (String(t || '').match(/https?:\/\/\S+/) || [])[0];
const TIPOS = { apresentacao: 'Apresentação', ferramenta: 'Ferramenta', atividade: 'Atividade', material: 'Material' };
const ATIV = new Set(['dinheiro']), abreEmPagina = (x) => !!x.html || ATIV.has(x.chave);
const formato = (x) => ATIV.has(x.chave) ? 'Atividade no sistema' : x.html ? 'Apresentação no sistema' : x.arquivo ? (ehPdf(x.nome_arquivo) ? 'PDF' : ehImg(x.nome_arquivo) ? 'Imagem' : ehVid(x.nome_arquivo) ? 'Vídeo' : ehAud(x.nome_arquivo) ? 'Áudio' : 'Arquivo') : embedDe(linkDe(x.texto)) ? 'Vídeo' : linkDe(x.texto) ? 'Link' : 'Texto';
const abrirApresentacao = (id) => window.open(location.pathname + location.search + '#apresentacao?m=' + id, '_blank');

/* ---------- candidato ---------- */
async function paginaCandidato(ctx) {
  const [cu, m, p, n] = await Promise.all([
    sb.from('treino_cursos').select('*').eq('inicial', true),
    sb.from('treino_materiais').select('*').order('secao').order('tipo').order('ordem').order('criado_em'),
    sb.from('treino_presencas').select('*').order('dia'),
    sb.from('treino_notas').select('texto').maybeSingle(),
  ]);
  CUR = cu.data || []; const ini = CUR[0];
  MAT = (m.data || []).filter((x) => (!ini || !x.curso_id || x.curso_id === ini.id) && x.tipo !== 'ferramenta'); PRE = (p.data || []).filter((x) => !ctx.perfil.candidato_id || x.candidato_id === ctx.perfil.candidato_id); NOTA = n.data?.texto || '';
  const hoje = today(), assinouHoje = PRE.some((x) => x.data === hoje), prox = PRE.length + 1, ult = PRE[PRE.length - 1];
  const ata = PRE.length >= 2
    ? `<div class="card mb"><h2>Ata de presença</h2><p class="sm" style="margin:0">As duas presenças estão assinadas. ${PRE.map((x) => `Dia ${x.dia}: ${fdy(x.data)}`).join(' · ')}</p></div>`
    : assinouHoje
      ? `<div class="card mb"><h2>Ata de presença</h2><p class="sm" style="margin:0"><span class="tag ok">assinada</span> Presença do dia ${ult.dia} registrada em ${fdy(ult.data)}.${prox <= 2 ? ' Volte amanhã para assinar o dia 2.' : ''}</p></div>`
      : `<div class="card mb"><h2>Ata de presença · dia ${prox}</h2><p class="sm mut" style="margin-top:0">${prox === 1 ? 'Preencha para registrar sua presença de hoje. A chave PIX é para o pagamento da ajuda de custo.' : 'Confira seus dados e confirme a presença de hoje.'}</p>
        <form class="form" id="ftata"><label class="f">Nome completo<input id="tan" required maxlength="120" value="${esc(ult?.nome_completo || ctx.perfil.nome || '')}" autocomplete="name"></label>
        <div class="fr"><label class="f">WhatsApp (com DDD)<input id="taw" required maxlength="30" inputmode="tel" value="${esc(ult?.whatsapp || '')}" placeholder="(81) 90000-0000"></label>
        <label class="f">Chave PIX<input id="tap" required maxlength="120" value="${esc(ult?.pix || '')}" placeholder="CPF, telefone, e-mail ou chave aleatória"></label></div>
        <div class="err" id="taerr"></div><div class="row"><span class="sp"></span><button class="btn p">${prox === 1 ? 'Assinar presença' : 'Confirmar presença do dia 2'}</button></div></form></div>`;
  const { data: minhas } = await sb.from('treino_respostas').select('material_id').eq('perfil_id', ctx.perfil.id).then((r) => r, () => ({ data: [] }));
  const feitas = new Set((minhas || []).map((x) => x.material_id));
  // Dia 1 e Dia 2 usam o mesmo material: tudo numa página só, apresentação em cima e atividades embaixo
  const pasta = () => {
    const ap = MAT.filter((x) => x.tipo === 'apresentacao'), at = MAT.filter((x) => x.tipo === 'atividade');
    const item = (x) => `<button class="li tmit" data-tmver="${x.id}" style="width:100%;text-align:left;background:none;border:0;cursor:pointer"><div class="tx"><b class="sm">${esc(x.titulo)}</b><div class="sm mut">${formato(x)}</div></div>${feitas.has(x.id) ? '<span class="tag ok">feita</span>' : ''}<span class="sm" style="color:var(--co)">Abrir ›</span></button>`;
    return `<div class="card mb"><h2>Apresentação</h2>${ap.length ? `<div class="list">${ap.map(item).join('')}</div>` : '<div class="empty">Ainda não disponível.</div>'}</div>
      <div class="card mb"><h2>Atividades</h2>${at.length ? `<div class="list">${at.map(item).join('')}</div>` : '<div class="empty">Ainda não disponível.</div>'}</div>`;
  };
  const notas = `<div class="card mb"><h2>Bloco de notas</h2><p class="sm mut" style="margin-top:0">Só você vê. Salva sozinho enquanto você escreve.</p>
    <textarea id="tnota" rows="16" style="width:100%;resize:vertical" placeholder="Anote aqui o que for importante do treinamento…">${esc(NOTA)}</textarea><div class="sm mut" id="tnst" style="margin-top:6px"></div></div>`;
  const abas = [['sec0', 'Material e atividades'], ['notas', 'Bloco de notas']];
  if (!abas.some(([k]) => k === UI.aba)) UI.aba = 'sec0';
  const corpo = UI.aba === 'notas' ? notas : pasta();
  return `<div class="top"><div><h1>Treinamento</h1><div class="sub">Bem-vindo(a), ${esc(String(ctx.perfil.nome || '').split(' ')[0])}! Aqui ficam a ata de presença, o material do treinamento, as atividades e o seu bloco de notas. As apresentações abrem numa página própria, só para ver na tela.</div></div></div>
    ${ata}<div class="tabs mb" id="ttabs">${abas.map(([k, n]) => `<button data-tab="${k}" class="${UI.aba === k ? 'on' : ''}">${n}</button>`).join('')}</div>${corpo}`;
}

function verMaterial(m) {
  const lk = linkDe(m.texto), emb = embedDe(lk), txt = m.texto && !lk ? m.texto : (m.texto || '').replace(lk || '', '').trim();
  modal(`<h2>${esc(m.titulo)}</h2><div id="tmcorpo" style="min-height:120px"><div class="sm mut">Carregando…</div></div>
    ${emb ? `<div class="tmvid"><iframe src="${esc(emb)}" title="${esc(m.titulo)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe></div>` : ''}
    ${txt ? `<div class="lobs" style="margin-top:10px;white-space:pre-wrap">${esc(txt)}</div>` : ''}
    ${lk && !emb ? `<p style="margin-top:10px"><a class="btn p" href="${esc(lk)}" target="_blank" rel="noopener">Abrir link</a></p>` : ''}
    <div class="foot"><button class="btn" data-close>Fechar</button></div>`, true);
  const box = $('#tmcorpo');
  if (!m.arquivo) { box.innerHTML = ''; return; }
  urlArq(m).then((u) => {
    if (!u) return;
    box.innerHTML = ehImg(m.nome_arquivo) ? `<img src="${u}" alt="${esc(m.titulo)}" style="max-width:100%;border-radius:8px" oncontextmenu="return false">`
      : ehPdf(m.nome_arquivo) ? `<iframe src="${u}#toolbar=0&navpanes=0" title="${esc(m.titulo)}" style="width:100%;height:70vh;border:0;border-radius:8px"></iframe>`
      : ehVid(m.nome_arquivo) ? `<video src="${u}" controls controlsList="nodownload" disablePictureInPicture oncontextmenu="return false" style="width:100%;max-height:70vh;border-radius:8px;background:#000"></video>`
      : ehAud(m.nome_arquivo) ? `<audio src="${u}" controls controlsList="nodownload" oncontextmenu="return false" style="width:100%"></audio>`
      : `<p class="sm">${esc(m.nome_arquivo || 'Arquivo')} não abre dentro do sistema.</p><p><a class="btn p" href="${u}" target="_blank" rel="noopener">Abrir arquivo</a></p>`;
  });
}

/* ---------- equipe (suporte, STO, financeiro, heads, diretoria) ---------- */
async function paginaGestao(ctx, modo) {
  MODO = modo;
  const pf = ctx.perfil.perfil, ger = ['admin', 'suporte'].includes(pf), paga = ['admin', 'suporte', 'financeiro', 'diretoria'].includes(pf), veMat = pf !== 'financeiro';
  const [t, p, m, cu] = await Promise.all([
    sb.rpc('turmas_da_ata').then((r) => r, () => ({ data: [] })),
    sb.from('treino_presencas').select('*').order('data', { ascending: false }),
    veMat ? sb.from('treino_materiais').select('*').order('secao').order('tipo').order('ordem').order('criado_em') : Promise.resolve({ data: [] }),
    veMat ? sb.from('treino_cursos').select('*').order('inicial', { ascending: false }).order('ordem').order('criado_em') : Promise.resolve({ data: [] }),
  ]);
  PRE = p.data || []; MAT = (m.data || []).filter((x) => x.tipo !== 'ferramenta'); CUR = (cu.data || []).filter((c) => (modo === 'class' ? !c.inicial : c.inicial));
  if (modo === 'class') { if (!CUR.some((c) => c.id === UI.curso)) UI.curso = CUR[0]?.id || ''; return topoClass(ger) + materiaisGestao(ger); }
  const tIds = new Set(PRE.map((x) => x.turma_id));
  TUR = (t.data || []).filter((x) => tIds.has(x.id) || pf !== 'financeiro');
  if (!CUR.some((c) => c.id === UI.curso)) UI.curso = CUR[0]?.id || '';
  const abas = [['ata', 'Ata de presença'], ...(veMat ? [['materiais', 'Materiais de treinamento'], ['atividades', 'Atividades feitas']] : [])];
  if (!abas.some(([k]) => k === UI.aba)) UI.aba = 'ata';
  const top = `<p class="sm mut" style="margin:0 0 10px">${veMat ? 'Ata de presença dos candidatos e o material do treinamento inicial, que é o que eles veem na área deles.' : 'Ata de presença dos candidatos, com WhatsApp e PIX para a ajuda de custo.'}</p>
    ${abas.length > 1 ? `<div class="tabs mb" id="ttabs">${abas.map(([k, n]) => `<button data-tab="${k}" class="${UI.aba === k ? 'on' : ''}">${n}</button>`).join('')}</div>` : ''}`;
  if (UI.aba === 'materiais') return top + materiaisGestao(ger);
  if (UI.aba === 'atividades') {
    const ativ = MAT.filter((x) => ATIV.has(x.chave) && CUR.some((c) => c.id === x.curso_id));
    const { data: rs } = ativ.length ? await sb.from('treino_respostas').select('*').in('material_id', ativ.map((x) => x.id)).order('criado_em', { ascending: false }) : { data: [] };
    return top + (ativ.map((a) => `<div class="card mb"><h2>${esc(a.titulo)}</h2>${respostasDinheiro((rs || []).filter((r) => r.material_id === a.id), ger)}</div>`).join('') || '<div class="card"><div class="empty">Nenhuma atividade no sistema ainda.</div></div>');
  }
  const lista = PRE.filter((x) => !UI.turma || x.turma_id === UI.turma);
  const nomeT = (id) => TUR.find((x) => x.id === id)?.nome || '—';
  const total = lista.reduce((s, x) => s + (+x.valor || 0), 0), aPagar = lista.filter((x) => !x.pago_em).reduce((s, x) => s + (+x.valor || 0), 0);
  return top + `<div class="card"><div class="row mb" style="gap:8px;flex-wrap:wrap"><select id="tturma"><option value="">Todas as turmas</option>${TUR.map((x) => `<option value="${x.id}" ${UI.turma === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select><span class="sp"></span>
    <span class="sm">${lista.length} presença${lista.length === 1 ? '' : 's'} · ajuda de custo ${brl(total)}${aPagar ? ` · <b>${brl(aPagar)} a pagar</b>` : ''}</span></div>
    <div class="scroll"><table class="t stack"><thead><tr><th>Dia</th><th>Nome completo</th><th>WhatsApp</th><th>Chave PIX</th><th>Turma</th><th class="n">Valor</th><th>Pagamento</th></tr></thead><tbody>
    ${lista.map((x) => `<tr><td>Dia ${x.dia} · ${fdy(x.data)}</td><td><b>${esc(x.nome_completo)}</b></td><td>${esc(x.whatsapp)}</td><td><span class="sm" style="overflow-wrap:anywhere">${esc(x.pix)}</span> <button class="btn s" data-tcopia="${esc(x.pix)}" title="Copiar PIX">Copiar</button></td><td>${esc(nomeT(x.turma_id))}</td><td class="n">${x.valor != null ? brl(x.valor) : '—'}</td>
      <td>${x.pago_em ? `<span class="tag ok">pago em ${fdy(x.pago_em)}</span>${paga ? ` <button class="btn s" data-tdespaga="${x.id}">Desfazer</button>` : ''}` : paga ? `<button class="btn s p" data-tpaga="${x.id}">Marcar pago</button>` : '<span class="tag yl">a pagar</span>'}</td></tr>`).join('') || '<tr><td colspan="7" class="sr">Nenhuma presença assinada ainda.</td></tr>'}</tbody></table></div>
    ${ger ? '<p class="sm mut" style="margin-top:10px">O link de acesso do candidato é gerado no Recrutamento: abra o candidato e clique em "Link do treinamento". O valor por dia fica na turma (Editar turma).</p>' : ''}</div>`;
}

const topoClass = (ger) => `<div class="top"><div><h1>Vora Class</h1><div class="sub">Treinamentos internos da equipe. As apresentações abrem numa página do sistema, sem baixar nem imprimir.</div></div><div class="ctrls">${ger ? '<button class="btn p" id="tnovocurso">Novo treinamento</button>' : ''}</div></div>`;
function materiaisGestao(ger) {
  const C = CUR.find((c) => c.id === UI.curso);
  const lista = MODO === 'inicial' ? '' : `<div class="row mb" style="gap:8px;flex-wrap:wrap">${CUR.map((c) => `<button class="btn s ${c.id === UI.curso ? 'p' : ''}" data-tcurso="${c.id}">${esc(c.nome)}</button>`).join('')}
</div>`;
  if (!C) return lista + `<div class="card"><div class="empty">${MODO === 'class' ? (ger ? 'Nenhum treinamento ainda. Crie o primeiro em "Novo treinamento".' : 'Nenhum treinamento ainda.') : 'Treinamento inicial não encontrado.'}</div></div>`;
  const bloco = (nome, i) => {
    const it = MAT.filter((x) => x.curso_id === C.id && x.secao === i);
    return `<div class="card mb"><div class="row mb"><h2 style="margin:0">${esc(nome)}</h2><span class="sp"></span>${ger ? `<button class="btn s p" data-tnovo="${i}">Adicionar</button>` : ''}</div>
      ${it.length ? `<div class="list">${it.map((x) => `<div class="li"><div class="tx"><b class="sm">${esc(x.titulo)}</b><div class="sm mut">${TIPOS[x.tipo] || 'Atividade'} · ${formato(x).toLowerCase()}</div></div><button class="btn s" data-tver="${x.id}">${abreEmPagina(x) ? 'Abrir' : 'Ver'}</button>${ger ? `<button class="btn s" data-tedmat="${x.id}">Editar</button><button class="btn s" data-tdel="${x.id}">Excluir</button>` : ''}</div>`).join('')}</div>` : '<div class="empty">Nada nesta seção ainda.</div>'}</div>`;
  };
  return lista + `<div class="row mb" style="gap:8px"><p class="sm mut" style="margin:0;flex:1">${C.inicial ? 'Este é o treinamento que os candidatos veem na área deles. As apresentações abrem numa página do sistema, sem baixar nem imprimir.' : 'Visível para suporte, heads, STO e diretoria.'}</p>
    ${ger ? `<button class="btn s" data-tedcurso="${C.id}">Editar treinamento</button>` : ''}</div>${(C.secoes || []).map(bloco).join('')}`;
}

function formCurso(C, render) {
  modal(`<h2>${C ? 'Editar treinamento' : 'Novo treinamento'}</h2><form class="form" id="ftcur">
    <label class="f">Nome<input id="tcn" required maxlength="80" value="${esc(C?.nome || '')}" placeholder="Ex.: Reciclagem de objeções"></label>
    <label class="f">Seções (uma por linha)<textarea id="tcs" rows="4" placeholder="Dia 1&#10;Dia 2">${esc((C?.secoes || ['Dia 1', 'Dia 2']).join('\n'))}</textarea><small class="mut">Ex.: Dia 1, Dia 2, ou Módulo 1, Módulo 2. Tirar uma seção não apaga os materiais, mas eles somem da tela.</small></label>
    <div class="err" id="tcerr"></div><div class="foot">${C && !C.inicial ? '<button type="button" class="btn dng" id="tcdel">Excluir treinamento</button>' : ''}<button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#tcdel')?.addEventListener('click', async () => {
    if (!confirm(`Excluir o treinamento ${C.nome} e todos os materiais dele?`)) return;
    const arqs = MAT.filter((x) => x.curso_id === C.id && x.arquivo).map((x) => x.arquivo);
    const { error } = await sb.from('treino_cursos').delete().eq('id', C.id); if (error) return toast(error.message);
    if (arqs.length) await sb.storage.from('treinamento').remove(arqs);
    UI.curso = ''; closeM(); toast('Treinamento excluído.'); render();
  });
  $('#ftcur').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const secoes = $('#tcs').value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 20);
    if (!secoes.length) return ($('#tcerr').textContent = 'Informe pelo menos uma seção.');
    const dados = { nome: $('#tcn').value.trim(), secoes };
    const r = C ? await sb.from('treino_cursos').update(dados).eq('id', C.id) : await sb.from('treino_cursos').insert({ ...dados, ordem: CUR.length }).select('id').single();
    if (r.error) return ($('#tcerr').textContent = r.error.message);
    if (!C) UI.curso = r.data.id; closeM(); toast('Treinamento salvo.'); render();
  });
}

function formMaterial(secao, render, M) {
  const C = CUR.find((c) => c.id === (M?.curso_id || UI.curso)); if (!C) return;
  if (M) secao = M.secao;
  const temHtml = !!M?.html, cls = !C.inicial;
  modal(`<h2>${M ? 'Editar material' : 'Adicionar'} · ${esc(C.nome)} · ${esc(C.secoes[secao] || '')}</h2><form class="form" id="ftmat">
    <div class="fr"><label class="f">Tipo<select id="tmt">${cls ? `<option value="material" ${M?.tipo === 'material' || !M ? 'selected' : ''}>Material (vídeo, PDF, arquivo)</option>` : ''}<option value="apresentacao" ${M?.tipo === 'apresentacao' || (!M && !cls) ? 'selected' : ''}>Apresentação</option><option value="atividade" ${M?.tipo === 'atividade' ? 'selected' : ''}>Atividade</option></select></label>
    <label class="f">Título<input id="tmn" required maxlength="120" value="${esc(M?.titulo || '')}"></label></div>
    <label class="f">Apresentação (arquivo .html, opcional)<input type="file" id="tmh" accept=".html,.htm,text/html">
      <small class="mut">${temHtml ? 'Já tem uma apresentação. Escolha outro arquivo só se quiser trocar.' : 'O conteúdo vai para dentro do sistema e abre numa página do navegador. Ninguém baixa o arquivo.'}</small></label>
    ${temHtml ? '<label class="row sm" style="gap:6px"><input type="checkbox" id="tmhx"> Tirar a apresentação deste material</label>' : ''}
    ${cls ? `<label class="f">Arquivo (vídeo, PDF, imagem, áudio ou outro, opcional)<input type="file" id="tma" accept="video/*,audio/*,image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt">
      <small class="mut">${M?.arquivo ? `Atual: ${esc(M.nome_arquivo || 'arquivo')}. Escolha outro só se quiser trocar.` : 'Até 50 MB por arquivo. Vídeo maior: coloque o link do YouTube, Vimeo ou Google Drive no texto, que ele toca aqui dentro.'}</small></label>` : ''}
    <label class="f">${cls ? 'Texto, instruções ou link de vídeo (opcional)' : 'Texto ou instruções (opcional)'}<textarea id="tmx" rows="4" placeholder="${cls ? 'Instruções, ou o link do vídeo (YouTube, Vimeo, Google Drive)' : 'Instruções da atividade ou tópicos para revisão'}">${esc(M?.texto || '')}</textarea></label>
    <div class="err" id="tmerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#ftmat').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = $('#tmh').files[0], txt = $('#tmx').value.trim(), err = $('#tmerr'), tira = $('#tmhx')?.checked;
    if (f && !/\.html?$/i.test(f.name)) return (err.textContent = 'Escolha o arquivo .html da apresentação.');
    if (f && f.size > 15 * 1024 * 1024) return (err.textContent = 'A apresentação passa de 15 MB.');
    let html = tira ? null : M?.html || null;
    if (f) { html = await f.text(); if (!/<(html|body|div|section|svg)/i.test(html)) return (err.textContent = 'Esse arquivo não parece uma página HTML.'); }
    const fa = $('#tma')?.files[0];
    if (fa && fa.size > 50 * 1024 * 1024) return (err.textContent = 'O arquivo passa de 50 MB. Para vídeo grande, use o link do YouTube, Vimeo ou Google Drive.');
    if (!html && !txt && !fa && !M?.arquivo) return (err.textContent = cls ? 'Envie um arquivo, a apresentação ou escreva o texto/link.' : 'Escolha a apresentação ou escreva o texto.');
    err.textContent = 'Salvando…';
    const dados = { tipo: $('#tmt').value, titulo: $('#tmn').value.trim(), html, texto: txt || null };
    if (fa) {
      const arquivo = `${C.id}/${crypto.randomUUID()}-${fa.name.normalize('NFD').replace(/[^\w.-]+/g, '_')}`;
      const up = await sb.storage.from('treinamento').upload(arquivo, fa, { contentType: fa.type || undefined });
      if (up.error) return (err.textContent = up.error.message);
      if (M?.arquivo) await sb.storage.from('treinamento').remove([M.arquivo]);
      Object.assign(dados, { arquivo, nome_arquivo: fa.name });
    }
    const { error } = M ? await sb.from('treino_materiais').update(dados).eq('id', M.id)
      : await sb.from('treino_materiais').insert({ ...dados, curso_id: C.id, secao, dia: C.inicial && secao < 2 ? secao + 1 : null, ordem: MAT.filter((x) => x.curso_id === C.id && x.secao === secao).length });
    if (error) return (err.textContent = error.message);
    closeM(); toast(M ? 'Material salvo.' : 'Material adicionado.'); render();
  });
}

/* ---------- apresentação aberta numa página própria ---------- */
const BLOQUEIO = `<style>@media print{html,body{display:none!important}}</style><script>(function(){document.addEventListener('keydown',function(e){var k=(e.key||'').toLowerCase();if((e.ctrlKey||e.metaKey)&&(k==='p'||k==='s')){e.preventDefault();e.stopPropagation();}},true);document.addEventListener('contextmenu',function(e){e.preventDefault();},true);document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href^="#ferramenta:"]');if(!a)return;e.preventDefault();e.stopPropagation();parent.postMessage({vora:'ferramenta',chave:a.getAttribute('href').slice(12)},'*');},true);})();<\/script>`;
/* Treinamento inicial para o candidato: só os slides dos dias liberados.
   O slide que começa com "Dia N" abre o conteúdo daquele dia; o que vem antes do primeiro é do dia 1. */
function slidesAteDia(html, dia) {
  // roda dentro da apresentação, antes do script que monta os slides: tira os slides dos dias ainda não liberados
  const corta = `<script>document.addEventListener('DOMContentLoaded',function(){var dia=${+dia || 1};var l=[].slice.call(document.querySelectorAll('.deck-slide'));if(!l.length)l=[].slice.call(document.querySelectorAll('.slide'));var d=1,fora=[];l.forEach(function(x,i){var m=(x.textContent||'').trim().match(/^Dia\\s*(\\d+)/i);if(m)d=+m[1];if(d>dia)fora.push(i);});if(!fora.length)return;fora.forEach(function(i){l[i].remove();});var mo=document.getElementById('deck-motion');if(mo){try{var c=JSON.parse(mo.textContent);if(c.slides)c.slides=c.slides.filter(function(_,i){return fora.indexOf(i)<0;});mo.textContent=JSON.stringify(c);}catch(e){}}});<\/script>`;
  const k = html.lastIndexOf('<script>(function');
  return k > 0 ? html.slice(0, k) + corta + html.slice(k) : html.replace(/<\/body>/i, corta + '</body>');
}
// "Voltar" da apresentação: candidato volta à área dele; a equipe volta ao Recrutamento e treinamento
export const volta = (ctx) => (ctx?.perfil?.perfil === 'candidato' ? 'treinamento' : 'recrutamento');
export function comBloqueio(html) {
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (h) => h + BLOQUEIO) : BLOQUEIO + html;
}
export async function telaApresentacao(id, ctx) {
  const { data: m, error } = await sb.from('treino_materiais').select('id, curso_id, chave, titulo, html, texto').eq('id', id).maybeSingle();
  if (m?.chave === 'dinheiro') return telaDinheiro(m, ctx);
  let aviso = '';
  if (m?.html && ctx?.perfil?.perfil === 'candidato') {
    const { data: pr } = await sb.from('treino_presencas').select('dia');
    const dia = Math.max(1, ...(pr || []).map((x) => +x.dia || 0));
    const temDia = new RegExp('>\\s*Dia\\s*' + (dia + 1) + '\\s*<').test(m.html);
    m.html = slidesAteDia(m.html, dia);
    if (temDia) { aviso = `<span class="sm" style="color:#b8b4ac">O conteúdo do dia ${dia + 1} libera quando você assinar a presença do dia ${dia + 1}.</span>`; }
  }
  if (error || !m) return { html: `<div class="apv"><div class="apvbar"><a class="btn s" href="#${volta(ctx)}" data-apvolta>‹ Voltar</a></div><div class="card" style="margin:24px">Material não encontrado ou sem acesso.</div></div>` };
  if (!m.html) return { html: `<div class="apv"><div class="apvbar"><a class="btn s" href="#${volta(ctx)}" data-apvolta>‹ Voltar</a><b>${esc(m.titulo)}</b></div><div class="card" style="margin:24px;white-space:pre-wrap">${esc(m.texto || 'Sem conteúdo.')}</div></div>` };
  return {
    html: `<div class="apv"><div class="apvbar"><a class="btn s" href="#${volta(ctx)}" data-apvolta>‹ Voltar</a><b>${esc(m.titulo)}</b><span class="sp"></span>${aviso}<button class="btn s" id="apvtc">Tela cheia</button></div>
      <div class="apvcorpo"><iframe id="apvf" title="${esc(m.titulo)}" sandbox="allow-scripts" allow="fullscreen" allowfullscreen></iframe><div class="apvfer" id="apvfer" hidden></div></div></div>`,
    ligar() {
      const f = document.getElementById('apvf');
      mostrarHtml(f, comBloqueio(m.html));
      f.addEventListener('load', () => f.focus());
      // links da apresentação para as ferramentas do mesmo treinamento (simulador, cronômetro…)
      // simulador e cronômetro abrem por cima da própria apresentação, na mesma página
      window.onmessage = async (ev) => {
        if (ev.source !== f.contentWindow || ev.data?.vora !== 'ferramenta') return;
        const { data: fm } = await sb.from('treino_materiais').select('titulo, html').eq('curso_id', m.curso_id).eq('chave', String(ev.data.chave || '')).maybeSingle();
        if (!fm?.html) return toast('Ferramenta não encontrada neste treinamento.');
        const box = document.getElementById('apvfer');
        box.innerHTML = `<div class="apvfbar"><b>${esc(fm.titulo)}</b><span class="sp"></span><button class="btn s" id="apvfx">Voltar à apresentação</button></div><iframe title="${esc(fm.titulo)}" sandbox="allow-scripts" allow="fullscreen" allowfullscreen></iframe>`;
        const fi = box.querySelector('iframe'); mostrarHtml(fi, comBloqueio(fm.html)); fi.addEventListener('load', () => fi.focus());
        box.hidden = false;
        const fecha = () => { box.hidden = true; box.innerHTML = ''; f.focus(); };
        document.getElementById('apvfx').onclick = fecha;
        document.addEventListener('keydown', function esc1(e) { if (e.key === 'Escape') { document.removeEventListener('keydown', esc1); fecha(); } });
      };
      document.getElementById('apvtc').addEventListener('click', () => { const c = document.querySelector('.apvcorpo'); c.requestFullscreen?.()?.catch?.(() => {}); });
      document.title = m.titulo + ' · VORA STO';
    },
  };
}

export async function paginaTreinamento(ctx) {
  return ctx.perfil.perfil === 'candidato' ? paginaCandidato(ctx) : paginaGestao(ctx, 'inicial');
}
/* Recrutamento e treinamento → aba Treinamento inicial (ata + material dos candidatos) */
export const paginaTreinoInicial = (ctx) => paginaGestao(ctx, 'inicial');

export async function acoesTreinamento(e, ctx, render) {
  if (!['treinamento', 'recrutamento'].includes(ctx.rota)) return;
  const t = e.target;
  if (e.type === 'input' && t.id === 'tnota') {
    clearTimeout(notaTimer); $('#tnst').textContent = 'Salvando…';
    notaTimer = setTimeout(async () => {
      const { error } = await sb.from('treino_notas').upsert({ perfil_id: ctx.perfil.id, texto: t.value, atualizado_em: new Date().toISOString() });
      const st = $('#tnst'); if (st) st.textContent = error ? 'Não foi possível salvar: ' + error.message : 'Salvo.';
    }, 700);
    return;
  }
  if (e.type === 'change' && t.id === 'tturma') { UI.turma = t.value; return render(); }
  if (e.type === 'submit' && t.id === 'ftata') {
    e.preventDefault();
    const { data, error } = await sb.rpc('assinar_presenca', { p_nome: $('#tan').value, p_whatsapp: $('#taw').value, p_pix: $('#tap').value });
    if (error) return ($('#taerr').textContent = error.message);
    toast(`Presença do dia ${data} assinada.`); return render();
  }
  if (e.type !== 'click') return;
  const b = t.closest('button'); if (!b) return;
  if (b.dataset.tab) { UI.aba = b.dataset.tab; return render(); }
  if (b.dataset.tmver || b.dataset.tver) { const m = MAT.find((x) => x.id === (b.dataset.tmver || b.dataset.tver)); if (m) (abreEmPagina(m) ? abrirApresentacao(m.id) : verMaterial(m)); return; }
  if (b.dataset.tedmat) { const m = MAT.find((x) => x.id === b.dataset.tedmat); if (m) formMaterial(m.secao, render, m); return; }
  if (b.dataset.tnovo) return formMaterial(+b.dataset.tnovo, render);
  if (b.dataset.tcurso) { UI.curso = b.dataset.tcurso; return render(); }
  if (b.id === 'tnovocurso') return formCurso(null, render);
  if (b.dataset.tedcurso) return formCurso(CUR.find((c) => c.id === b.dataset.tedcurso), render);
  if (b.dataset.tdel) {
    const m = MAT.find((x) => x.id === b.dataset.tdel); if (!m || !confirm(`Excluir "${m.titulo}"?`)) return;
    const { error } = await sb.from('treino_materiais').delete().eq('id', m.id); if (error) return toast(error.message);
    if (m.arquivo) await sb.storage.from('treinamento').remove([m.arquivo]);
    toast('Material excluído.'); return render();
  }
  if (b.dataset.trefaz) {
    if (!confirm('Apagar esta resposta para a pessoa fazer a atividade de novo?')) return;
    const { error } = await sb.from('treino_respostas').delete().eq('id', b.dataset.trefaz); if (error) return toast(error.message);
    toast('Liberado para refazer.'); return render();
  }
  if (b.dataset.tcopia) { try { await navigator.clipboard.writeText(b.dataset.tcopia); toast('PIX copiado.'); } catch { toast('Não foi possível copiar.'); } return; }
  if (b.dataset.tpaga || b.dataset.tdespaga) {
    const pago = !!b.dataset.tpaga;
    const { error } = await sb.from('treino_presencas').update(pago ? { pago_em: today(), pago_por: ctx.perfil.id } : { pago_em: null, pago_por: null }).eq('id', b.dataset.tpaga || b.dataset.tdespaga);
    if (error) return toast(error.message);
    toast(pago ? 'Ajuda de custo marcada como paga.' : 'Pagamento desfeito.'); return render();
  }
}
