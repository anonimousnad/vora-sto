/* Chamados de suporte técnico e Acessos do T.I.
   Chamados: qualquer pessoa abre (computador, headset, internet, discador, sistema, acesso); o T.I. e o STO assumem e resolvem.
   Acessos e contas (T.I.): link de primeiro acesso, link de nova senha e ativar/desativar contas. Contas do STO e da diretoria
   ficam fora (só o STO mexe nelas). Nomes: sempre o nome no sistema. */
import { liberada } from './acessos_dir.js';
import { sb } from '../sb.js';
import { $, esc, fdy, toast, modal, closeM, lembrar } from '../ui.js';

const CATS = ['Internet e rede', 'Energia', 'Fone (headset)', 'Máquina virtual (VM)', 'Computador', 'Carregador', 'Telefonia e discador', 'CRM', 'Sistema VORA STO', 'Acesso e senha', 'Outro'];
const ALC = [['pessoa', 'Só eu (ou uma pessoa) estou parado'], ['operacao', 'A operação inteira (ou várias pessoas) está parada'], ['ninguem', 'Ninguém está parado, mas precisa de ajuste']];
/* nível calculado no servidor; aqui só para mostrar */
const NIV = { operacao: ['Para a operação', 'co', 'Energia, ou algo que parou todo mundo'], agente: ['Para o agente', 'yl', 'Fone, VM, internet, computador, carregador, discador, CRM'], normal: ['Demais', 'ln', 'Sistema, acesso e ajustes'] };
const nivelDe = (c) => c.nivel || (c.prioridade === 'Urgente' ? 'agente' : 'normal');
const espera = (c) => { const m = Math.max(0, Math.round((Date.now() - new Date(c.criado_em)) / 60000)); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : `${Math.floor(m / 1440)} dia${m >= 2880 ? 's' : ''}`; };
const ST = { aberto: ['Aberto', 'yl'], andamento: ['Em andamento', 'co'], resolvido: ['Resolvido', 'ok'], cancelado: ['Cancelado', 'ln'] };
const UI = lembrar('chamados', { filtro: 'abertos' }, ['filtro']);
const dt = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
let CH = [], ATENDE = false, TODOS = false;

/* status do T.I.: o T.I. escolhe; quem abre chamado vê antes de abrir */
export const TI_ST = { disponivel: ['Disponível', 'ok', 'Atendendo os chamados normalmente.'], externa: ['Em demanda externa', 'yl', 'Fora da sala: o atendimento pode demorar.'],
  urgente: ['Atendendo uma urgência', 'co', 'Resolvendo um problema urgente: os outros chamados esperam um pouco.'], reuniao: ['Em reunião', 'yl', 'Volta em breve.'], ausente: ['Ausente', 'ln', 'Fora do expediente ou ausente: os chamados ficam na fila.'] };
let TIS = null;
const horaSP = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
// status em estilo "online" de rede social: bolinha colorida + texto, ao lado do título
function pilulaStatus() {
  const v = TIS || { status: 'disponivel' }, [nome, cor, dica] = TI_ST[v.status] || TI_ST.disponivel;
  const extra = [v.msg, v.volta ? `volta às ${v.volta}` : ''].filter(Boolean).join(' · ');
  return `<span class="tist" title="${esc(v.msg || dica)}"><i class="tidot ${v.status}"></i><span>T.I. <b>${nome}</b></span>${extra ? `<span class="sm mut">· ${esc(extra)}</span>` : ''}</span>`;
}
function controlesStatus() {
  const v = TIS || { status: 'disponivel' };
  return `<div class="card mb"><div class="row" style="gap:10px;flex-wrap:wrap;align-items:center"><span class="sm mut">Meu status</span><div class="seg" style="flex-wrap:wrap">${Object.entries(TI_ST).map(([k, [n]]) => `<button class="${v.status === k ? 'on' : ''}" data-tist="${k}"><i class="tidot ${k}"></i> ${n}</button>`).join('')}</div></div>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px"><input id="timsg" placeholder="Recado para quem abre chamado (opcional)" value="${esc(v.msg || '')}" maxlength="160" style="flex:1;min-width:220px"><input id="tivolta" type="time" value="${esc(v.volta || '')}" title="Volta às (opcional)" style="width:auto"><button class="btn s" id="tisalva">Salvar recado</button></div></div>`;
}

export async function paginaChamados(ctx) {
  // atende: T.I. e financeiro; STO, suporte e heads só se a diretoria liberou "Chamados (atender)"
  ATENDE = ['ti', 'financeiro'].includes(ctx.perfil.perfil) || liberada(ctx, 'chamados');
  TODOS = ATENDE;
  const [{ data, error }, st] = await Promise.all([sb.from('chamados').select('*').order('criado_em', { ascending: false }).limit(500), sb.from('configuracoes').select('valor').eq('chave', 'ti_status').limit(1)]);
  TIS = st.data?.[0]?.valor || null;
  if (error) return `<div class="card">Não foi possível carregar os chamados: ${esc(error.message)}</div>`;
  CH = data || [];
  const abertos = CH.filter((c) => ['aberto', 'andamento'].includes(c.status));
  const lista = TODOS ? (UI.filtro === 'abertos' ? abertos : CH.filter((c) => !['aberto', 'andamento'].includes(c.status))) : CH.filter((c) => c.aberto_por === ctx.perfil.id);
  const urg = abertos.filter((c) => nivelDe(c) === 'operacao').length;
  const linha = (c) => `<button class="li chl${TODOS && nivelDe(c) !== 'normal' && ['aberto', 'andamento'].includes(c.status) ? ' pisca' : ''}" data-chver="${c.id}" style="width:100%;text-align:left;background:none;border:0;cursor:pointer">
    <div class="tx"><div class="row" style="gap:6px;flex-wrap:wrap"><b>#${c.id} · ${esc(c.titulo)}</b>${nivelDe(c) !== 'normal' ? `<span class="tag ${NIV[nivelDe(c)][1]}">${NIV[nivelDe(c)][0].toLowerCase()}</span>` : ''}${['aberto', 'andamento'].includes(c.status) && TODOS ? `<span class="sm mut">há ${espera(c)}</span>` : ''}</div>
    <div class="sm mut">${esc(c.categoria)}${TODOS ? ' · ' + esc(c.aberto_nome || '') : ''} · aberto em ${dt(c.criado_em)}${c.atendente_nome ? ' · ' + esc(c.atendente_nome) : ''}</div></div>
    <span class="tag ${ST[c.status][1]}">${ST[c.status][0]}</span></button>`;
  return `<div class="top"><div><div class="row" style="gap:12px;flex-wrap:wrap;align-items:center"><h1 style="margin:0">Chamados</h1>${pilulaStatus()}</div><div class="sub">${TODOS ? `Suporte técnico: ${abertos.length} em aberto${urg ? ` · <b style="color:var(--cot)">${urg} parando a operação</b>` : ''}.` : 'Problema com computador, headset, internet, discador, sistema ou acesso? Abra um chamado para o T.I.'}</div></div>
    ${ctx.perfil.perfil === 'ti' ? '' : '<div class="ctrls"><button class="btn p" id="chnovo">Abrir chamado</button></div>'}</div>
    ${ctx.perfil.perfil === 'ti' ? controlesStatus() : ''}
    ${TODOS ? `<div class="tabs mb">${[['abertos', `Em aberto (${abertos.length})`], ['fechados', 'Resolvidos e cancelados']].map(([k, n]) => `<button data-chf="${k}" class="${UI.filtro === k ? 'on' : ''}">${n}</button>`).join('')}</div>` : '<h2 class="vh">Meus chamados</h2>'}
    ${TODOS && UI.filtro === 'abertos'
      ? ['operacao', 'agente', 'normal'].map((k) => { const L = lista.filter((c) => nivelDe(c) === k).sort((a, b) => a.criado_em.localeCompare(b.criado_em));
          return `<div class="card mb chniv ${k}"><div class="row" style="gap:8px;flex-wrap:wrap"><h2 style="margin:0">${NIV[k][0]}</h2><span class="tag ${NIV[k][1]}">${L.length}</span><span class="sm mut">${NIV[k][2]}</span></div>
            ${L.length ? `<div class="list" style="margin-top:8px">${L.map(linha).join('')}</div>` : '<div class="sm mut" style="margin-top:6px">Nada aqui.</div>'}</div>`; }).join('')
      : `<div class="card">${lista.length ? `<div class="list">${lista.map(linha).join('')}</div>` : `<div class="empty">${TODOS ? 'Nenhum chamado aqui.' : 'Você ainda não abriu chamados.'}</div>`}</div>`}`;
}

function formNovo(render) {
  const st = TIS && TIS.status !== 'disponivel' ? TI_ST[TIS.status] : null;
  modal(`<h2>Abrir chamado</h2>${st ? `<div class="note" style="margin-bottom:10px"><b>T.I.: ${st[0]}.</b> ${esc(TIS.msg || st[2])}${TIS.volta ? ` Volta às ${esc(TIS.volta)}.` : ''}</div>` : ''}<form class="form" id="fch">
    <div class="fr"><label class="f">Assunto<select id="chc" required>${CATS.map((c) => `<option>${c}</option>`).join('')}</select></label>
    <label class="f">Quem está parado?<select id="chp">${ALC.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label></div>
    <p class="sm mut" style="margin:-4px 0 0">A urgência é definida sozinha: energia ou operação parada vem primeiro; fone, VM, internet, computador, carregador, discador e CRM de uma pessoa vêm em seguida.</p>
    <label class="f">Título<input id="cht" required maxlength="120" placeholder="Ex.: fone sem som no ramal 2034"></label>
    <label class="f">O que está acontecendo<textarea id="chd" rows="4" maxlength="2000" placeholder="Descreva o problema e desde quando acontece"></textarea></label>
    <div class="err" id="cherr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Abrir chamado</button></div></form>`);
  $('#fch').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { error } = await sb.from('chamados').insert({ categoria: $('#chc').value, alcance: $('#chp').value, titulo: $('#cht').value.trim(), descricao: $('#chd').value.trim() || null });
    if (error) return ($('#cherr').textContent = error.message);
    closeM(); toast('Chamado aberto. O T.I. vai responder por aqui.'); render();
  });
}

function verChamado(c, ctx, render) {
  const meu = c.aberto_por === ctx.perfil.id;
  modal(`<div class="row" style="gap:8px;padding-right:40px"><h2 style="margin:0;flex:1">#${c.id} · ${esc(c.titulo)}</h2><span class="tag ${ST[c.status][1]}">${ST[c.status][0]}</span></div>
    <dl class="meta" style="margin-top:10px"><dt>Assunto</dt><dd>${esc(c.categoria)} · <span class="tag ${NIV[nivelDe(c)][1]}">${NIV[nivelDe(c)][0]}</span>${ATENDE && !['resolvido', 'cancelado'].includes(c.status) ? ` <select id="chniv" aria-label="Reclassificar" style="width:auto;margin-left:6px">${Object.entries(NIV).map(([k, v]) => `<option value="${k}" ${nivelDe(c) === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select>` : ''}</dd><dt>Aberto por</dt><dd>${esc(c.aberto_nome || '')} em ${dt(c.criado_em)}</dd>
    ${c.atendente_nome ? `<dt>Atendimento</dt><dd>${esc(c.atendente_nome)}${c.resolvido_em ? ' · resolvido em ' + dt(c.resolvido_em) : ''}</dd>` : ''}</dl>
    ${c.descricao ? `<div class="lobs" style="margin-top:10px;white-space:pre-wrap">${esc(c.descricao)}</div>` : ''}
    ${c.resposta && !ATENDE ? `<div class="sec" style="margin-top:10px"><div class="lbl">Resposta do T.I.</div><p style="white-space:pre-wrap">${esc(c.resposta)}</p></div>` : ''}
    ${ATENDE && !['resolvido', 'cancelado'].includes(c.status) ? `<form class="form" id="fcha" style="margin-top:12px"><label class="f">Resposta / o que foi feito<textarea id="char" rows="3" maxlength="2000">${esc(c.resposta || '')}</textarea></label>
      <div class="foot">${c.status === 'aberto' ? '<button type="button" class="btn" id="chass">Assumir</button>' : ''}<button type="button" class="btn" id="chcan">Cancelar chamado</button><button class="btn p">Marcar como resolvido</button></div></form>`
      : ATENDE && c.resposta ? `<div class="sec" style="margin-top:10px"><div class="lbl">Resposta</div><p style="white-space:pre-wrap">${esc(c.resposta)}</p></div>` : ''}
    ${!ATENDE && meu && c.status === 'aberto' ? '<div class="foot"><button class="btn" id="chcan">Cancelar chamado</button><button class="btn p" data-close>Fechar</button></div>' : !ATENDE || ['resolvido', 'cancelado'].includes(c.status) ? '<div class="foot"><button class="btn p" data-close>Fechar</button></div>' : ''}`, true);
  const upd = async (dados, msg) => { const { error } = await sb.from('chamados').update(dados).eq('id', c.id); if (error) return toast(error.message); closeM(); toast(msg); render(); };
  $('#chniv')?.addEventListener('change', (e) => upd({ nivel: e.target.value }, 'Chamado reclassificado.'));
  $('#chass')?.addEventListener('click', () => upd({ status: 'andamento', resposta: $('#char').value.trim() || null }, 'Chamado assumido.'));
  $('#chcan')?.addEventListener('click', () => { if (confirm('Cancelar este chamado?')) upd({ status: 'cancelado', ...(ATENDE ? { resposta: $('#char')?.value.trim() || null } : {}) }, 'Chamado cancelado.'); });
  $('#fcha')?.addEventListener('submit', (ev) => { ev.preventDefault(); const r = $('#char').value.trim(); if (!r) return toast('Escreva o que foi feito.'); upd({ status: 'resolvido', resposta: r }, 'Chamado resolvido.'); });
}

/* ---------- Acessos e contas (T.I.) ---------- */
const PERFIS_TI = [['agente', 'Agente'], ['closer', 'Closer'], ['lider', 'Head'], ['suporte', 'Suporte'], ['financeiro', 'Financeiro'], ['ti', 'T.I.']];
const NOME_P = { admin: 'STO', diretoria: 'Diretoria', agente: 'Agente', closer: 'Closer', lider: 'Head', suporte: 'Suporte', financeiro: 'Financeiro', ti: 'T.I.' };
let CT = [], AGT = [], LID = [];
export async function paginaTiAcessos() {
  const [c, a, l] = await Promise.all([sb.rpc('ti_contas'), sb.from('agentes').select('id, nome, papel, ativo').eq('ativo', true).order('nome'), sb.from('liderancas').select('id, nome, ativo').eq('ativo', true).order('nome')]);
  if (c.error) return `<div class="card">Não foi possível carregar as contas: ${esc(c.error.message)}</div>`;
  CT = c.data || []; AGT = a.data || []; LID = l.data || [];
  return `<div class="top"><div><h1>Acessos e contas</h1><div class="sub">Link de primeiro acesso, link de nova senha e ativar ou desativar contas. Contas do STO e da diretoria só o STO altera.</div></div>
    <div class="ctrls"><button class="btn p" id="tinovo">Novo link de acesso</button></div></div>
    <div class="card"><div class="scroll"><table class="t fut"><thead><tr><th>Nome no sistema</th><th>Login</th><th>Perfil</th><th>Equipe</th><th>Situação</th><th></th></tr></thead><tbody>
    ${CT.map((x) => `<tr><td><b>${esc(x.nome)}</b></td><td class="sm">${esc(x.login || '')}</td><td>${esc(NOME_P[x.perfil] || x.perfil)}</td><td>${esc(x.equipe || '—')}</td><td>${x.ativo ? '<span class="tag ok">ativa</span>' : '<span class="tag ln">desativada</span>'}</td>
      <td>${x.protegida ? '<span class="sm mut">só o STO</span>' : `<button class="btn s" data-tisenha="${x.id}">Link de nova senha</button> <button class="btn s" data-tiat="${x.id}" data-v="${x.ativo ? 0 : 1}">${x.ativo ? 'Desativar' : 'Ativar'}</button>`}</td></tr>`).join('')}</tbody></table></div></div>`;
}
function mostrarLink(tk, titulo) {
  const url = `${location.origin}${location.pathname}#/primeiro-acesso?t=${tk}`;
  modal(`<h2>${esc(titulo)}</h2><p class="sm mut" style="margin-top:0">Envie para a pessoa. O link vale uma vez.</p><div class="row" style="gap:8px"><input id="tilk" readonly value="${esc(url)}" style="flex:1"><button class="btn p" id="ticp">Copiar</button></div><div class="foot"><button class="btn" data-close>Fechar</button></div>`);
  $('#ticp').onclick = async () => { try { await navigator.clipboard.writeText(url); toast('Link copiado.'); } catch { $('#tilk').select(); } };
}
function formLink() {
  modal(`<h2>Novo link de acesso</h2><form class="form" id="ftil"><label class="f">Perfil<select id="tip">${PERFIS_TI.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
    <label class="f" id="tiagw">Agente<select id="tiag"></select></label><label class="f" id="tildw" hidden>Head<select id="tild">${LID.map((l) => `<option value="${l.id}">${esc(l.nome)}</option>`).join('')}</select></label>
    <label class="f">Identificação do link (opcional)<input id="tirot" maxlength="60" placeholder="Ex.: nome da pessoa"></label>
    <div class="err" id="tierr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Gerar link</button></div></form>`);
  const aj = () => {
    const p = $('#tip').value, ag = p === 'agente' || p === 'closer';
    $('#tiagw').hidden = !ag; $('#tildw').hidden = p !== 'lider';
    if (ag) $('#tiag').innerHTML = AGT.filter((a) => a.papel === p).map((a) => `<option value="${a.id}">${esc(a.nome)}</option>`).join('');
  };
  $('#tip').addEventListener('change', aj); aj();
  $('#ftil').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const p = $('#tip').value;
    const { data, error } = await sb.rpc('criar_convite', { p_perfil: p, p_lideranca: p === 'lider' ? $('#tild').value : null, p_agente: ['agente', 'closer'].includes(p) ? $('#tiag').value : null, p_reserva: false, p_rotulo: $('#tirot').value.trim() || null });
    if (error) return ($('#tierr').textContent = error.message);
    mostrarLink(data, 'Link de primeiro acesso');
  });
}

export async function acoesChamados(e, ctx, render) {
  if (!['chamados', 'tiacessos'].includes(ctx.rota) || e.type !== 'click') return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tist || b.id === 'tisalva') {
    const v = { status: b.dataset.tist || TIS?.status || 'disponivel', msg: $('#timsg')?.value.trim() || null, volta: $('#tivolta')?.value || null, em: b.dataset.tist ? new Date().toISOString() : (TIS?.em || new Date().toISOString()), por: ctx.perfil.id };
    if (b.dataset.tist === 'disponivel') { v.msg = null; v.volta = null; }
    const { error } = await sb.from('configuracoes').upsert({ chave: 'ti_status', valor: v }, { onConflict: 'chave' });
    if (error) return toast(error.message);
    toast(`Status: ${TI_ST[v.status][0]}.`); return render();
  }
  if (b.id === 'chnovo') return formNovo(render);
  if (b.dataset.chf) { UI.filtro = b.dataset.chf; return render(); }
  if (b.dataset.chver) { const c = CH.find((x) => String(x.id) === b.dataset.chver); if (c) verChamado(c, ctx, render); return; }
  if (b.id === 'tinovo') return formLink();
  if (b.dataset.tisenha) {
    const x = CT.find((y) => y.id === b.dataset.tisenha);
    const { data, error } = await sb.rpc('criar_redefinicao', { p_usuario: x.id }); if (error) return toast(error.message);
    return mostrarLink(data, `Link de nova senha · ${x.nome}`);
  }
  if (b.dataset.tiat) {
    const x = CT.find((y) => y.id === b.dataset.tiat), ativo = b.dataset.v === '1';
    if (!ativo && !confirm(`Desativar a conta de ${x.nome}? A pessoa não consegue mais entrar até ser ativada de novo.`)) return;
    const { error } = await sb.rpc('ti_conta_ativa', { p_id: x.id, p_ativo: ativo }); if (error) return toast(error.message);
    toast(ativo ? 'Conta ativada.' : 'Conta desativada.'); return render();
  }
}
