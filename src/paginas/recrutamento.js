/* Recrutamento e seleção: turmas, funil por etapas (numeradas e renomeáveis), candidatos com comentários,
   aprovações e feedbacks, e o diário da turma. Suporte e STO gerenciam; heads responsáveis e diretoria
   acompanham, comentam e aprovam. Do candidato guardamos só nome, contato e origem. */
import { sb } from '../sb.js';
import { $, esc, fdy, fdt, today, toast, modal, closeM, ini, lembrar } from '../ui.js';
import { linkParaCandidato } from './funcionarios.js';
import { paginaTreinoInicial } from './treinamento.js';

const UI = lembrar('recrutamento', { turma: null, aba: 'funil', filtro: 'abertas', diaT: null, sec: 'turmas' }, ['turma', 'aba', 'filtro', 'sec']);
const AV = { bom: ['Bom', 'ok'], regular: ['Regular', 'yl'], atencao: ['Atenção', 'co'] };
const tagAv = (a) => a && AV[a] ? `<span class="tag ${AV[a][1]}">${AV[a][0]}</span>` : '';
// etapa de treinamento: a marcada na turma; se não houver, a primeira com "trein" no nome
const etapaTreino = (t) => t.etapa_treino ?? (t.etapas || []).findIndex((e) => /trein/i.test(e));
const emTreino = (t, c) => { const i = etapaTreino(t); return c.situacao === 'ativo' && (i >= 0 ? c.etapa >= i : t.status === 'treinamento'); };
const ORIGENS = ['Indicação', 'Anúncio', 'Redes sociais', 'Site de vagas', 'Outro'];
const STATUS = { aberta: ['Seleção', 'yl'], treinamento: ['Treinamento', 'co'], encerrada: ['Encerrada', 'ln'] };
let T = [], C = [], EV = [], FBT = [], EQ = [], LID = [], AGN = [], RESP = [], GER = false, EU = null;

const col = (c) => (c.situacao === 'contratado' ? 'cont' : c.situacao === 'fora' ? 'fora' : String(c.etapa));

const secoes = (ctx) => `<div class="tabs mb">${[['turmas', 'Turmas'], ['treino', 'Treinamento inicial']].map(([k, n]) => `<button data-rssec="${k}" class="${UI.sec === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
export async function paginaRecrutamento(ctx) {
  // financeiro vê só a ata (para pagar a ajuda de custo)
  if (ctx.perfil.perfil === 'financeiro') return `<div class="top"><div><h1>Treinamento inicial</h1></div></div>` + await paginaTreinoInicial(ctx);
  if (UI.sec === 'treino' && !UI.turma) return `<div class="top"><div><h1>Recrutamento e treinamento</h1></div></div>` + secoes(ctx) + await paginaTreinoInicial(ctx);
  GER = ['admin', 'suporte'].includes(ctx.perfil.perfil); EU = ctx.perfil;
  const [t, eq, ld, ag, rp] = await Promise.all([
    sb.from('turmas').select('*').order('criado_em', { ascending: false }),
    sb.from('equipes').select('id, nome').eq('ativo', true).order('ordem'),
    sb.from('liderancas').select('id, nome, equipe_id').eq('ativo', true),
    sb.from('agentes').select('nome').eq('ativo', true),
    sb.rpc('responsaveis_turma').then((r) => r, () => ({ data: [] })),
  ]);
  if (t.error) return `<div class="card">Não foi possível carregar: ${esc(t.error.message)}</div>`;
  T = t.data || []; EQ = eq.data || []; LID = ld.data || []; RESP = rp.data || []; AGN = [...(ag.data || []).map((a) => a.nome), ...LID.map((l) => l.nome)];
  if (UI.turma && !T.some((x) => x.id === UI.turma)) UI.turma = null;
  const ids = UI.turma ? [UI.turma] : T.map((x) => x.id);
  const cd = ids.length ? await sb.from('candidatos').select('*').in('turma_id', ids).order('criado_em') : { data: [] };
  C = (cd.data || []).map((c) => ({ ...c, situacao: c.situacao || 'ativo', etapa: c.etapa ?? 0 }));
  return UI.turma ? await telaTurma(T.find((x) => x.id === UI.turma)) : telaTurmas();
}

/* ---------- lista de turmas ---------- */
function miniFunil(t) {
  const cs = C.filter((c) => c.turma_id === t.id), et = t.etapas || [];
  const n = (k) => cs.filter((c) => col(c) === k).length, max = Math.max(1, ...et.map((_, i) => n(String(i))), n('cont'));
  return `<div class="rsmf">${et.map((e, i) => `<div data-tip="${esc(e)}: ${n(String(i))}"><i style="height:${(n(String(i)) / max) * 100}%"></i><span>${n(String(i))}</span></div>`).join('')}
    <div class="ok" data-tip="Contratados: ${n('cont')}"><i style="height:${(n('cont') / max) * 100}%"></i><span>${n('cont')}</span></div></div>`;
}
function telaTurmas() {
  const lista = T.filter((t) => (UI.filtro === 'abertas' ? t.status !== 'encerrada' : t.status === 'encerrada'));
  const card = (t) => { const cs = C.filter((c) => c.turma_id === t.id), s = STATUS[t.status] || STATUS.aberta;
    return `<button class="card rst" data-rst="${t.id}"><div class="row" style="gap:8px"><b class="rsn">${esc(t.nome)}</b><span class="sp"></span><span class="tag ${s[1]}">${s[0]}</span></div>
      <div class="sm mut">${esc(EQ.find((e) => e.id === t.equipe_id)?.nome || 'Sem equipe')}${t.inicio ? ' · início ' + fdy(t.inicio) : ''}</div>
      ${miniFunil(t)}
      <div class="sm">${cs.filter((c) => c.situacao === 'ativo').length} no processo · ${cs.filter((c) => c.situacao === 'contratado').length} contratados${respNomes(t).length ? ` · <span class="mut">${respNomes(t).map(esc).join(', ')}</span>` : ''}</div></button>`; };
  return `<div class="top"><div><h1>Recrutamento e treinamento</h1><div class="sub">Turmas de seleção e treinamento.</div></div><div class="ctrls">${GER ? '<button class="btn p" id="rsnova">Nova turma</button>' : ''}</div></div>
    ${secoes()}<div class="tabs">${[['abertas', 'Em andamento'], ['encerradas', 'Encerradas']].map(([k, n]) => `<button data-rsf="${k}" class="${UI.filtro === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    ${lista.length ? `<div class="rsg">${lista.map(card).join('')}</div>` : `<div class="card"><div class="empty">${UI.filtro === 'abertas' ? (GER ? 'Nenhuma turma em andamento. Crie a primeira em "Nova turma".' : 'Nenhuma turma para você acompanhar agora.') : 'Nenhuma turma encerrada.'}</div></div>`}`;
}

/* ---------- uma turma ---------- */
async function telaTurma(t) {
  const [ev, fb] = await Promise.all([
    C.length ? sb.from('candidato_eventos').select('*').in('candidato_id', C.map((c) => c.id)).order('criado_em') : { data: [] },
    sb.from('turma_feedbacks').select('*').eq('turma_id', t.id).order('data', { ascending: false }).order('criado_em', { ascending: false }),
  ]);
  EV = ev.data || []; FBT = fb.data || [];
  const et = t.etapas || [], n = (k) => C.filter((c) => col(c) === k).length, s = STATUS[t.status] || STATUS.aberta;
  const cab = `<div class="top"><div><button class="lgh" id="rsvolta">‹ Turmas</button><h1 style="margin-top:4px">${esc(t.nome)}</h1>
      <div class="sub">${esc(EQ.find((e) => e.id === t.equipe_id)?.nome || 'Sem equipe')}${t.inicio ? ' · início ' + fdy(t.inicio) : ''}${respNomes(t).length ? ' · responsáveis: ' + respNomes(t).map(esc).join(', ') : ''}</div></div>
    <div class="ctrls">${GER ? `<select id="rsstat" aria-label="Situação da turma">${Object.entries(STATUS).map(([k, [nm]]) => `<option value="${k}" ${t.status === k ? 'selected' : ''}>${nm}</option>`).join('')}</select>
      <button class="btn s" id="rsedt">Editar turma</button><button class="btn s" id="rsetp">Etapas</button><button class="btn p" id="rscand">Novo candidato</button>` : `<span class="tag ${s[1]}">${s[0]}</span>`}</div></div>`;
  const conv = `<div class="rscv">${et.map((e, i) => { const ate = C.filter((c) => c.situacao === 'contratado' || (c.etapa >= i)).length; return `<div><span>${esc(e)}</span><b>${ate}</b></div>`; }).join('<i>›</i>')}<i>›</i><div class="ok"><span>Contratados</span><b>${n('cont')}</b></div><div class="fora"><span>Fora do processo</span><b>${n('fora')}</b></div></div>`;
  const abas = `<div class="tabs">${[['funil', 'Funil'], ['diario', `Treinamento${C.some((c) => emTreino(t, c)) ? ' · ' + C.filter((c) => emTreino(t, c)).length + ' em treino' : ''}`]].map(([k, nm]) => `<button data-rsa="${k}" class="${UI.aba === k ? 'on' : ''}">${nm}</button>`).join('')}</div>`;
  let corpo;
  if (UI.aba === 'diario') corpo = telaTreino(t);
  else {
    const colunas = [...et.map((e, i) => [String(i), e]), ['cont', 'Contratados'], ['fora', 'Fora do processo']];
    const cartao = (c) => { const evs = EV.filter((e) => e.candidato_id === c.id), com = evs.filter((e) => e.tipo === 'comentario' || e.tipo === 'feedback').length;
      return `<div class="tk rsc" data-rsc="${c.id}" draggable="true"><b>${esc(c.nome)}</b><div class="sm mut">${esc(c.origem || '')}${c.indicado_por ? ' · ' + esc(c.indicado_por) : ''}</div>
        <div class="sm mut rsci">${com ? `<span>💬 ${com}</span>` : ''}${c.situacao === 'fora' && c.motivo ? `<span>${esc(c.motivo)}</span>` : ''}</div></div>`; };
    corpo = `<div class="kb rskb">${colunas.map(([k, nm]) => { const l = C.filter((c) => col(c) === k); return `<section class="kbc ${k === 'cont' ? 'rsok' : k === 'fora' ? 'rsfora' : ''}" data-rscol="${k}"><div class="kbh"><b>${esc(nm)}</b><span>${l.length}</span></div>${l.map(cartao).join('') || '<div class="sm mut" style="padding:8px 2px">—</div>'}</section>`; }).join('')}</div>`;
  }
  return cab + conv + abas + corpo;
}

/* ---------- ações ---------- */
const evento = (cid, tipo, texto) => sb.from('candidato_eventos').insert({ candidato_id: cid, tipo, texto, autor: EU.id, autor_nome: EU.nome });
const nomeCol = (t, k) => (k === 'cont' ? 'Contratados' : k === 'fora' ? 'Fora do processo' : t.etapas[+k] || 'Etapa ' + (+k + 1));

async function moverPara(c, k, render, motivo) {
  const t = T.find((x) => x.id === c.turma_id), de = nomeCol(t, col(c));
  if (k === col(c)) return;
  if (k === 'cont') {
    if (!GER) return toast('Só o suporte ou o STO cadastram o contratado como agente.');
    let eqC = t?.equipe_id || null;
    if (!eqC) { eqC = await escolherEquipe(c); if (!eqC) return; }
    else if (!confirm(`Contratar ${c.nome}? O sistema cadastra como agente da equipe da turma (ramal e acesso você faz em Configurações).`)) return;
    const { error } = await sb.rpc('contratar_candidato', { p_id: c.id, p_equipe: eqC }); if (error) return toast(error.message);
    toast(`${c.nome} cadastrado como agente.`); await render();
    if (EU.perfil === 'suporte') linkParaCandidato(c);   // já abre o link de admissão para enviar
    return;
  }
  if (k === 'fora') return formFora(c, render);
  const etapa = +k, dados = { etapa, situacao: 'ativo', motivo: null, atualizado_em: new Date().toISOString() };
  const { error } = await sb.from('candidatos').update(dados).eq('id', c.id); if (error) return toast(error.message);
  await evento(c.id, etapa > (c.situacao === 'ativo' ? c.etapa : -1) ? 'aprovado' : 'etapa', `${de} → ${t.etapas[etapa]}${motivo ? ' · ' + motivo : ''}`);
  render();
}
function formFora(c, render) {
  modal(`<h2>${esc(c.nome)} sai do processo</h2><form class="form" id="frsf"><label class="f">Motivo<select id="rsfm"><option>Reprovado</option><option>Desistiu</option><option>Não compareceu</option><option>Outro</option></select></label>
    <label class="f">Observação (opcional)<input id="rsfo"></label><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Confirmar</button></div></form>`);
  $('#frsf').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const t = T.find((x) => x.id === c.turma_id), mot = [$('#rsfm').value, $('#rsfo').value.trim()].filter(Boolean).join(': ');
    const { error } = await sb.from('candidatos').update({ situacao: 'fora', motivo: mot, atualizado_em: new Date().toISOString() }).eq('id', c.id); if (error) return toast(error.message);
    await evento(c.id, 'reprovado', `${nomeCol(t, col(c))} · ${mot}`); closeM(); render();
  });
}

function formCandidato(t, render, c) {
  modal(`<h2>${c ? 'Editar candidato' : 'Novo candidato'}</h2><form class="form" id="frsc">
    <label class="f">Nome<input id="rscn" required maxlength="120" value="${esc(c?.nome || '')}"></label>
    <label class="f">Contato<input id="rscc" maxlength="120" value="${esc(c?.contato || '')}" placeholder="Telefone ou e-mail"></label>
    <div class="fr"><label class="f">Origem<select id="rsco"><option value="">—</option>${ORIGENS.map((o) => `<option ${c?.origem === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
    <label class="f" id="rsciw">Quem indicou<input id="rsci" list="rsagn" value="${esc(c?.indicado_por || '')}" placeholder="Nome de quem indicou"><datalist id="rsagn">${[...new Set(AGN)].map((n) => `<option value="${esc(n)}">`).join('')}</datalist></label></div>
    ${c ? '' : `<label class="f">Etapa<select id="rsce">${t.etapas.map((e, i) => `<option value="${i}">${esc(e)}</option>`).join('')}</select></label>`}
    <div class="err" id="rscerr"></div><div class="foot">${c ? '<button type="button" class="btn dng" id="rscdel">Excluir candidato</button>' : ''}<button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  const ind = () => { $('#rsciw').style.display = $('#rsco').value === 'Indicação' ? '' : 'none'; }; ind(); $('#rsco').onchange = ind;
  $('#rscdel')?.addEventListener('click', async () => { if (!confirm(`Excluir ${c.nome} e todo o histórico?`)) return; const { error } = await sb.from('candidatos').delete().eq('id', c.id); if (error) return toast(error.message); closeM(); toast('Candidato excluído.'); render(); });
  $('#frsc').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const nome = $('#rscn').value.trim(); if (!nome) return ($('#rscerr').textContent = 'Informe o nome.');
    const dados = { nome, contato: $('#rscc').value.trim() || null, origem: $('#rsco').value || null, indicado_por: $('#rsco').value === 'Indicação' ? $('#rsci').value.trim() || null : null };
    const r = c ? await sb.from('candidatos').update({ ...dados, atualizado_em: new Date().toISOString() }).eq('id', c.id) : await sb.from('candidatos').insert({ ...dados, turma_id: t.id, etapa: +$('#rsce').value });
    if (r.error) return ($('#rscerr').textContent = r.error.message);
    closeM(); toast(c ? 'Candidato atualizado.' : 'Candidato adicionado.'); render();
  });
}

function verCandidato(c, render) {
  const t = T.find((x) => x.id === c.turma_id), evs = EV.filter((e) => e.candidato_id === c.id).slice().reverse(), k = col(c);
  const prox = c.situacao === 'ativo' ? (c.etapa < t.etapas.length - 1 ? String(c.etapa + 1) : 'cont') : null;
  const rot = { etapa: 'Mudou de etapa', aprovado: 'Aprovado', reprovado: 'Saiu do processo', contratado: 'Contratado', comentario: 'Comentário', feedback: 'Feedback' };
  modal(`<div class="row" style="gap:10px"><span class="av">${esc(ini(c.nome))}</span><div><h2 style="margin:0">${esc(c.nome)}</h2><div class="sm mut">${esc(nomeCol(t, k))}${c.contato ? ' · ' + esc(c.contato) : ''}${c.origem ? ' · ' + esc(c.origem) : ''}${c.indicado_por ? ' (' + esc(c.indicado_por) + ')' : ''}</div></div><span class="sp"></span>${GER ? '<button class="btn s" id="rscedt">Editar</button>' : ''}</div>
    ${c.situacao === 'ativo' ? `<div class="row" style="gap:8px;margin:14px 0 4px;flex-wrap:wrap"><button class="btn p" id="rsapr">${prox === 'cont' ? (GER ? 'Aprovar e contratar' : 'Aprovar') : `Aprovar → ${esc(t.etapas[+prox])}`}</button><button class="btn" id="rsrep">Reprovar ou desistência</button>${GER ? '<button class="btn" id="rstrl">Acesso ao treinamento</button>' : ''}</div>` : c.situacao === 'fora' ? `<p class="sm"><span class="tag ln">fora do processo</span> ${esc(c.motivo || '')}</p>` : `<div class="row" style="gap:8px;margin:12px 0 4px"><span class="tag ok">contratado</span><span class="sm">cadastrado como agente</span><span class="sp"></span>${EU.perfil === 'suporte' ? '<button class="btn s" id="rsadm">Link de admissão</button>' : ''}</div>`}
    <form class="form" id="frsev" style="margin-top:12px"><div class="row" style="gap:8px"><select id="rsevt" style="max-width:160px"><option value="comentario">Comentário</option><option value="feedback">Feedback</option></select><span class="sp"></span></div>
      <textarea id="rsevx" rows="2" placeholder="Escreva um comentário ou feedback sobre o candidato"></textarea><div class="row"><span class="sp"></span><button class="btn s p">Enviar</button></div></form>
    <div class="rstl">${evs.map((e) => `<div class="${e.tipo}"><div class="sm"><b>${rot[e.tipo]}${e.data ? ' do treinamento · ' + fdy(e.data) : ''}</b> ${tagAv(e.avaliacao)} <span class="mut">· ${esc(e.autor_nome || '')} · ${fdt(new Date(e.criado_em).toLocaleString('sv').replace(' ', 'T'))}</span>${e.autor === EU.id || GER ? ` <button class="lgh" data-rsevdel="${e.id}">apagar</button>` : ''}</div>${e.texto ? `<div>${esc(e.texto).replace(/\n/g, '<br>')}</div>` : ''}</div>`).join('') || '<p class="sm mut">Sem histórico ainda.</p>'}</div>
    <div class="foot"><button class="btn" data-close>Fechar</button></div>`, true);
  $('#rscedt')?.addEventListener('click', () => formCandidato(t, render, c));
  $('#rsadm')?.addEventListener('click', () => linkParaCandidato(c));
  $('#rsapr')?.addEventListener('click', async () => { if (prox === 'cont' && !GER) { await evento(c.id, 'aprovado', `Aprovado em ${t.etapas[c.etapa]} (aguardando contratação)`); toast('Aprovação registrada.'); closeM(); return render(); } closeM(); moverPara(c, prox, render); });
  $('#rsrep')?.addEventListener('click', () => formFora(c, render));
  $('#rstrl')?.addEventListener('click', () => linkTreinamento(c));
  $('#frsev').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const tx = $('#rsevx').value.trim(); if (!tx) return;
    const { error } = await evento(c.id, $('#rsevt').value, tx); if (error) return toast(error.message);
    await render(); const c2 = C.find((x) => x.id === c.id); if (c2) verCandidato(c2, render);
  });
  document.querySelector('.rstl').addEventListener('click', async (ev) => { const id = ev.target.closest('[data-rsevdel]')?.dataset.rsevdel; if (!id) return; const { error } = await sb.from('candidato_eventos').delete().eq('id', id); if (error) return toast(error.message); await render(); const c2 = C.find((x) => x.id === c.id); if (c2) verCandidato(c2, render); });
}

/* login temporário do candidato: link individual de primeiro acesso à área de treinamento */
/* turma sem equipe: o suporte escolhe a equipe do novo agente na hora de contratar */
function escolherEquipe(c) {
  return new Promise((ok) => {
    modal(`<h2>Contratar ${esc(c.nome)}</h2><p class="sm mut" style="margin-top:0">A turma não tem equipe. Escolha em qual equipe o novo agente entra (ramal e acesso você faz em Configurações).</p>
      <form class="form" id="fceq"><label class="f">Equipe<select id="ceq" required><option value="">Escolher</option>${EQ.map((e) => `<option value="${e.id}">${esc(e.nome)}</option>`).join('')}</select></label>
      <div class="foot"><button type="button" class="btn" data-close id="ceqx">Cancelar</button><button class="btn p">Contratar</button></div></form>`);
    $('#ceqx').addEventListener('click', () => ok(null));
    $('#fceq').addEventListener('submit', (ev) => { ev.preventDefault(); const v = $('#ceq').value; if (!v) return; closeM(); ok(v); });
  });
}

async function linkTreinamento(c) {
  const { data, error } = await sb.functions.invoke('acesso-candidato', { body: { candidato: c.id } });
  const corpoErro = error ? await error.context?.json?.().catch(() => null) : null;
  const msgErro = error ? corpoErro?.erro || corpoErro?.error || corpoErro?.message || 'Não foi possível gerar o acesso. Tente de novo em instantes.' : data?.erro;
  if (msgErro) return toast(msgErro);
  const site = `${location.origin}${location.pathname}`, nomeLogin = data.nome_login || data.login.split('.').map((x) => x[0].toUpperCase() + x.slice(1)).join(' ');
  const texto = `Olá, ${c.nome.split(' ')[0]}! Este é o seu acesso à área de treinamento da VORA.\nSite: ${site}\nLogin: ${nomeLogin}${data.senha ? `\nSenha: ${data.senha}` : ''}`;
  modal(`<h2>Acesso ao treinamento · ${esc(c.nome)}</h2><p class="sm mut" style="margin-top:0">${data.existente ? (data.senha ? 'Este candidato já tinha acesso: foi gerada uma nova senha e a anterior deixou de valer.' : 'Este candidato já tem acesso.') : 'Acesso criado.'} Ele entra direto com o nome e esta senha, sem criar senha. Se sair do processo, o acesso é bloqueado na hora; se for contratado, ele cria a própria senha no primeiro login como agente.</p>
    <dl class="meta"><dt>Site</dt><dd>${esc(site)}</dd><dt>Login</dt><dd><b>${esc(nomeLogin)}</b></dd><dt>Senha</dt><dd>${data.senha ? `<b>${esc(data.senha)}</b>` : '<span class="mut">a que ele já usa (se esqueceu, gere um link de nova senha em Acessos)</span>'}</dd></dl>
    <div class="row" style="gap:8px;margin-top:10px"><button class="btn p s" id="rstrc">Copiar mensagem</button></div>
    <div class="foot"><button class="btn" data-close>Fechar</button></div>`);
  $('#rstrc').addEventListener('click', async () => { try { await navigator.clipboard.writeText(texto); toast('Mensagem copiada.'); } catch { toast(texto); } });
}

const respNomes = (t) => [...new Set([...(t.responsaveis || []).map((id) => RESP.find((r) => r.id === id)?.nome), ...(t.heads || []).map((h) => LID.find((l) => l.id === h)?.nome)].filter(Boolean))];
const ROT_PERFIL = { admin: 'STO', diretoria: 'Diretoria', lider: 'Head', closer: 'Closer' };

function formTurma(render, t) {
  modal(`<h2>${t ? 'Editar turma' : 'Nova turma'}</h2><form class="form" id="frst">
    <label class="f">Nome<input id="rstn" required maxlength="80" value="${esc(t?.nome || '')}" placeholder="Ex.: Turma 12 · janeiro"></label>
    <div class="fr"><label class="f">Equipe de destino<select id="rste"><option value="">Sem equipe (escolher na contratação)</option>${EQ.map((e) => `<option value="${e.id}" ${t?.equipe_id === e.id ? 'selected' : ''}>${esc(e.nome)}</option>`).join('')}</select></label>
    <label class="f">Início<input type="date" id="rsti" value="${t?.inicio || ''}"></label></div>
    <label class="f">Ajuda de custo por dia de treinamento (R$)<input type="number" id="rsta" min="0" step="0.01" value="${t?.ajuda_dia ?? ''}" placeholder="Ex.: 50"><small class="mut">Vai para a ata de presença; o Financeiro paga por presença.</small></label>
    <div class="f"><span>Responsáveis</span><div class="chips" style="margin-top:6px">${RESP.map((r) => `<label class="chip nb" style="cursor:pointer"><input type="checkbox" name="rsth" value="${r.id}" ${(t?.responsaveis || []).includes(r.id) ? 'checked' : ''} style="margin:0 6px 0 0">${esc(r.nome)} <span class="mut" style="margin-left:4px">${ROT_PERFIL[r.perfil] || ''}</span></label>`).join('')}</div><small class="mut">Heads, diretoria, STO ou closers. Heads e closers responsáveis passam a ver a turma.</small></div>
    ${t ? '' : '<label class="f">Quantas etapas<input type="number" id="rstq" min="1" max="12" value="5"><small class="mut">Começam como "Etapa 1, Etapa 2…" e dá para renomear depois em Etapas.</small></label>'}
    <div class="err" id="rsterr"></div><div class="foot">${t ? '<button type="button" class="btn dng" id="rstdel">Excluir turma</button>' : ''}<button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#rstdel')?.addEventListener('click', async () => { if (!confirm(`Excluir a turma ${t.nome}, os candidatos e os feedbacks?`)) return; const { error } = await sb.from('turmas').delete().eq('id', t.id); if (error) return toast(error.message); UI.turma = null; closeM(); render(); });
  $('#frst').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const nome = $('#rstn').value.trim(); if (!nome) return ($('#rsterr').textContent = 'Dê um nome.');
    const dados = { nome, equipe_id: $('#rste').value || null, inicio: $('#rsti').value || null, ajuda_dia: $('#rsta').value === '' ? null : +$('#rsta').value, responsaveis: [...document.querySelectorAll('[name=rsth]:checked')].map((x) => x.value) };
    if (!t) { const q = Math.min(12, Math.max(1, +$('#rstq').value || 5)); dados.etapas = [...Array(q)].map((_, i) => `Etapa ${i + 1}`); }
    const r = t ? await sb.from('turmas').update(dados).eq('id', t.id) : await sb.from('turmas').insert(dados).select('id').single();
    if (r.error) return ($('#rsterr').textContent = r.error.message);
    if (!t) UI.turma = r.data.id; closeM(); toast('Turma salva.'); render();
  });
}

function formEtapas(t, render) {
  const usadas = (i) => C.filter((c) => c.situacao === 'ativo' && c.etapa === i).length;
  const linha = (e, i) => `<div class="row rset" style="gap:8px;margin-top:8px"><span class="sm mut" style="width:22px">${i + 1}.</span><input value="${esc(e)}" maxlength="40" style="flex:1"><span class="sm mut" style="width:70px">${usadas(i)} cand.</span></div>`;
  modal(`<h2>Etapas do funil</h2><p class="sm mut" style="margin-top:0">Renomeie à vontade. Só dá para tirar a última etapa quando ela estiver vazia.</p><form class="form" id="frse"><div id="rsel">${t.etapas.map(linha).join('')}</div>
    <div class="row" style="gap:8px;margin-top:8px"><button type="button" class="lgh" id="rsemais">+ etapa</button><button type="button" class="lgh" id="rsemenos">− última etapa</button></div>
    <label class="f" style="margin-top:10px">Etapa do treinamento<select id="rsetr"><option value="">Detectar pelo nome ("Treinamento")</option>${t.etapas.map((e, i) => `<option value="${i}" ${t.etapa_treino === i ? 'selected' : ''}>${i + 1}. ${esc(e)}</option>`).join('')}</select><small class="mut">Quem está nesta etapa (ou depois) aparece para receber feedback individual na aba Treinamento.</small></label>
    <div class="err" id="rseerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#rsemais').onclick = () => { const n = document.querySelectorAll('.rset').length; if (n >= 12) return; $('#rsel').insertAdjacentHTML('beforeend', linha(`Etapa ${n + 1}`, n)); };
  $('#rsemenos').onclick = () => { const l = [...document.querySelectorAll('.rset')]; if (l.length <= 1) return; if (usadas(l.length - 1)) return ($('#rseerr').textContent = 'A última etapa tem candidatos. Mova-os antes de tirar.'); l.pop().remove(); };
  $('#frse').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const et = [...document.querySelectorAll('.rset input')].map((x, i) => x.value.trim() || `Etapa ${i + 1}`);
    const tr = $('#rsetr').value === '' ? null : Math.min(+$('#rsetr').value, et.length - 1);
    const { error } = await sb.from('turmas').update({ etapas: et, etapa_treino: tr }).eq('id', t.id); if (error) return ($('#rseerr').textContent = error.message);
    closeM(); toast('Etapas salvas.'); render();
  });
}

/* ---------- treinamento: feedback do dia (turma + cada pessoa em treino) e acompanhamento individual ---------- */
function telaTreino(t) {
  const tr = C.filter((c) => emTreino(t, c)), it = etapaTreino(t), dia = UI.diaT || today();
  const FI = EV.filter((e) => e.tipo === 'feedback' && e.data && C.some((c) => c.id === e.candidato_id && c.turma_id === t.id));
  const nomeC = (id) => C.find((c) => c.id === id)?.nome || '';
  const aviso = it < 0 && t.status !== 'treinamento' ? `<div class="note" style="margin-bottom:12px">Nenhuma etapa marcada como treinamento. ${GER ? 'Marque em "Etapas".' : 'O suporte marca em "Etapas".'}</div>` : '';
  const form = `<div class="card"><form class="form" id="frsd"><div class="row" style="gap:10px;align-items:flex-end"><h2 style="margin:0">Feedback do dia</h2><span class="sp"></span><label class="f" style="max-width:170px">Dia<input type="date" id="rsdd" value="${dia}"></label></div>
    <label class="f">Turma (geral)<textarea id="rsdt" rows="2" placeholder="O que foi trabalhado, como a turma reagiu, o que reforçar…"></textarea></label>
    ${tr.length ? `<div class="lbl" style="margin-top:4px">Cada pessoa em treinamento${it >= 0 ? ` <span class="mut">(${esc(t.etapas[it])} em diante)</span>` : ''}</div>
    <div class="rstr">${tr.map((c) => `<div class="rstri" data-trc="${c.id}"><div class="row" style="gap:8px"><span class="av sm">${esc(ini(c.nome))}</span><b>${esc(c.nome)}</b><span class="sp"></span>
      <div class="rsav" role="radiogroup" aria-label="Avaliação de ${esc(c.nome)}">${Object.entries(AV).map(([k, [n, cl]]) => `<button type="button" role="radio" aria-checked="false" data-av="${k}" class="${cl}">${n}</button>`).join('')}</div></div>
      <textarea rows="2" placeholder="Como ${esc(c.nome.split(' ')[0])} foi hoje: pontos fortes, o que melhorar…"></textarea></div>`).join('')}</div>` : '<div class="empty sm">Ninguém em treinamento nesta turma agora.</div>'}
    <div class="row"><span class="sp"></span><button type="button" class="btn p" id="rsdsalva">Registrar feedbacks do dia</button></div></form></div>`;
  const acomp = tr.length ? `<div class="card"><h2>Acompanhamento individual</h2><div class="list">${tr.map((c) => { const fs = FI.filter((e) => e.candidato_id === c.id).sort((a, b) => (a.data < b.data ? -1 : 1)), ult = fs[fs.length - 1];
      return `<button class="li rsacp" data-rsc="${c.id}"><span class="av sm">${esc(ini(c.nome))}</span><div class="tx"><b class="sm">${esc(c.nome)}</b><div class="sm mut">${fs.length ? `${fs.length} feedback${fs.length > 1 ? 's' : ''} · último em ${fdy(ult.data)}` : 'sem feedback ainda'}</div></div>
        <span class="rsdots">${fs.slice(-10).map((e) => `<i class="${AV[e.avaliacao]?.[1] || 'ln'}" data-tip="${fdy(e.data)}${e.avaliacao ? ' · ' + AV[e.avaliacao][0] : ''}"></i>`).join('')}</span></button>`; }).join('')}</div></div>` : '';
  const dias = [...new Set([...FBT.map((f) => f.data), ...FI.map((e) => e.data)])].sort().reverse();
  const hist = dias.map((d) => { const g = FBT.filter((f) => f.data === d), ind = FI.filter((e) => e.data === d);
    return `<div class="card rsfb"><div class="row" style="gap:8px"><b>${fdy(d)}</b><span class="sm mut">${ind.length ? pl(ind.length, 'feedback individual', 'feedbacks individuais') : ''}</span></div>
      ${g.map((f) => `<div class="rsfg"><div class="sm"><b>Turma</b> <span class="mut">· ${esc(f.autor_nome || '')}</span>${f.autor === EU.id || GER ? ` <button class="lgh" data-rsfdel="${f.id}">apagar</button>` : ''}</div><p>${esc(f.texto).replace(/\n/g, '<br>')}</p></div>`).join('')}
      ${ind.map((e) => `<div class="rsfi"><div class="sm"><b>${esc(nomeC(e.candidato_id))}</b> ${tagAv(e.avaliacao)} <span class="mut">· ${esc(e.autor_nome || '')}</span>${e.autor === EU.id || GER ? ` <button class="lgh" data-rsedel="${e.id}">apagar</button>` : ''}</div>${e.texto ? `<p>${esc(e.texto).replace(/\n/g, '<br>')}</p>` : ''}</div>`).join('')}</div>`; }).join('');
  return aviso + `<div class="grid g21 mb">${form}${acomp}</div>` + (hist || '<div class="card"><div class="empty">Nenhum feedback do treinamento ainda.</div></div>');
}
const pl = (n, a, b) => `${n} ${n === 1 ? a : b}`;

let arrastaRs = null;
export async function acoesRecrutamento(e, ctx, render) {
  if (ctx.rota !== 'recrutamento') return;
  const t = UI.turma ? T.find((x) => x.id === UI.turma) : null;
  if (e.type === 'change' && e.target.id === 'rsstat' && t) { const { error } = await sb.from('turmas').update({ status: e.target.value }).eq('id', t.id); if (error) return toast(error.message); toast('Situação da turma atualizada.'); return render(); }
  if (e.type === 'click' && e.target.closest('[data-av]') && t) {
    const b = e.target.closest('[data-av]'), on = b.getAttribute('aria-checked') !== 'true';
    b.parentElement.querySelectorAll('[data-av]').forEach((x) => { x.setAttribute('aria-checked', 'false'); x.classList.remove('on'); });
    if (on) { b.setAttribute('aria-checked', 'true'); b.classList.add('on'); }
    return;
  }
  if (e.type === 'change' && e.target.id === 'rsdd') { UI.diaT = e.target.value; return; }
  if (e.type === 'click' && e.target.closest('#rsdsalva') && t) {
    const dia = $('#rsdd').value || today(), tx = $('#rsdt').value.trim();
    const ind = [...document.querySelectorAll('[data-trc]')].map((r) => ({ candidato_id: r.dataset.trc, tipo: 'feedback', data: dia, avaliacao: r.querySelector('[data-av][aria-checked="true"]')?.dataset.av || null, texto: r.querySelector('textarea').value.trim() || null, autor: EU.id, autor_nome: EU.nome }))
      .filter((x) => x.avaliacao || x.texto);
    if (!tx && !ind.length) return toast('Escreva o feedback da turma ou de alguém em treinamento.');
    if (tx) { const { error } = await sb.from('turma_feedbacks').insert({ turma_id: t.id, data: dia, texto: tx, autor: EU.id, autor_nome: EU.nome }); if (error) return toast(error.message); }
    if (ind.length) { const { error } = await sb.from('candidato_eventos').insert(ind); if (error) return toast(error.message); }
    UI.diaT = dia; toast(`Feedback registrado${ind.length ? ` (${ind.length} individua${ind.length > 1 ? 'is' : 'l'})` : ''}.`); return render();
  }
  if (e.type !== 'click') return;
  const b = e.target.closest('button, [data-rsc]'); if (!b) return;
  if (b.dataset.rssec) { UI.sec = b.dataset.rssec; return render(); }
  if (b.dataset.rsf) { UI.filtro = b.dataset.rsf; return render(); }
  if (b.dataset.rst) { UI.turma = b.dataset.rst; UI.aba = 'funil'; return render(); }
  if (b.id === 'rsvolta') { UI.turma = null; return render(); }
  if (b.dataset.rsa) { UI.aba = b.dataset.rsa; return render(); }
  if (b.id === 'rsnova' && GER) return formTurma(render);
  if (b.id === 'rsedt' && GER && t) return formTurma(render, t);
  if (b.id === 'rsetp' && GER && t) return formEtapas(t, render);
  if (b.id === 'rscand' && GER && t) return formCandidato(t, render);
  if (b.dataset.rsedel) { if (!confirm('Apagar este feedback?')) return; const { error } = await sb.from('candidato_eventos').delete().eq('id', b.dataset.rsedel); if (error) return toast(error.message); return render(); }
  if (b.dataset.rsfdel) { const { error } = await sb.from('turma_feedbacks').delete().eq('id', b.dataset.rsfdel); if (error) return toast(error.message); return render(); }
  if (b.dataset.rsc) { const c = C.find((x) => x.id === b.dataset.rsc); if (c) return verCandidato(c, render); }
}
/* arrastar candidatos entre as colunas do funil */
export function ativarArrastoRs(render) {
  if (window.__rsArrasto) return; window.__rsArrasto = true;
  document.addEventListener('dragstart', (e) => { const c = e.target.closest?.('[data-rsc]'); if (!c) return; arrastaRs = c.dataset.rsc; c.classList.add('arr'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', arrastaRs); });
  document.addEventListener('dragend', (e) => { e.target.closest?.('[data-rsc]')?.classList.remove('arr'); document.querySelectorAll('.kbc.alvo').forEach((x) => x.classList.remove('alvo')); });
  document.addEventListener('dragover', (e) => { const col2 = arrastaRs && e.target.closest?.('[data-rscol]'); if (!col2) return; e.preventDefault(); document.querySelectorAll('.kbc.alvo').forEach((x) => x !== col2 && x.classList.remove('alvo')); col2.classList.add('alvo'); });
  document.addEventListener('drop', (e) => { const col2 = arrastaRs && e.target.closest?.('[data-rscol]'); if (!col2) return; e.preventDefault(); col2.classList.remove('alvo'); const c = C.find((x) => x.id === arrastaRs); arrastaRs = null; if (c) moverPara(c, col2.dataset.rscol, render); });
}
