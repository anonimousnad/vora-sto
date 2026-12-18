/* Segurança (só diretoria): chave de segurança e botão de emergência.
   Em caso de suspeita de vazamento: apaga as contas de todos (menos a de quem disparou), desliga a planilha,
   apaga todos os dados e arquivos. Pede a frase APAGAR TUDO, a chave de segurança e a senha da própria conta. */
import { sb } from '../sb.js';
import { $, esc, toast, modal, closeM, fdt, lembrar } from '../ui.js';

let TEM = false;
const UI = lembrar('seguranca', { aba: 'emerg', conv: null, q: '', tipo: '', quem: '' }, ['aba', 'tipo', 'quem']);
const abas = () => G_DIR === false ? '' : `<div class="itabs"><a href="#seguranca" data-sgaba="emerg" class="${UI.aba === 'emerg' ? 'on' : ''}">Emergência</a><a href="#seguranca" data-sgaba="conv" class="${UI.aba === 'conv' ? 'on' : ''}">Conversas</a></div>`;
let G_DIR = true;
export async function paginaSeguranca(ctx) {
  G_DIR = ctx.perfil.perfil === 'diretoria'; if (!G_DIR) UI.aba = 'conv';   // liberado pela diretoria: só a consulta de conversas
  if (UI.aba === 'conv') return `<div class="top"><div><h1>Segurança</h1><div class="sub">Consulta de conversas do chat.</div></div></div>${abas()}${await paginaConversas()}`;
  const { data } = await sb.rpc('emergencia_tem_chave'); TEM = data === true;
  return `<div class="top"><div><h1>Segurança</h1><div class="sub">Chave de segurança e botão de emergência da diretoria.</div></div></div>${abas()}
    <div class="card mb"><h2>Chave de segurança</h2>
      <p class="sm">${TEM ? '<span class="tag ok">definida</span> A chave já existe. Só quem sabe a chave atual consegue trocá-la.' : '<span class="tag co">não definida</span> Crie a chave antes de precisar do botão de emergência.'}</p>
      <p class="sm mut">A diretoria cria e guarda a chave. O sistema só guarda uma versão embaralhada: ninguém consegue ler a chave, nem o STO. Se ela for esquecida, não há como recuperar.</p>
      <button class="btn p s" id="sgchave">${TEM ? 'Trocar a chave' : 'Criar a chave'}</button></div>
    <div class="card" style="border:2px solid #C0392B"><h2 style="color:#C0392B">Botão de emergência</h2>
      <p class="sm">Use só em caso de suspeita de vazamento de dados. Ao confirmar, o sistema:</p>
      <ul class="sm"><li>apaga as contas de login de todos, inclusive do STO e das outras contas da diretoria;</li>
      <li>desliga a planilha de resultados;</li><li>apaga todos os dados do sistema e todos os arquivos (áudios, comprovantes, documentos);</li>
      <li>deixa só a sua conta, com acesso total, num sistema vazio para recomeçar.</li></ul>
      <p class="sm"><b>Não tem como desfazer.</b></p>
      <button class="btn" id="sgemerg" style="background:#C0392B;color:#fff" ${TEM ? '' : 'disabled title="Crie a chave de segurança primeiro"'}>Apagar tudo</button></div>`;
}

function formChave(render) {
  modal(`<h2>${TEM ? 'Trocar a chave de segurança' : 'Criar a chave de segurança'}</h2><form class="form" id="fsgc">
    ${TEM ? '<label class="f">Chave atual<input type="password" id="sga" required autocomplete="off"></label>' : ''}
    <label class="f">Nova chave (pelo menos 12 caracteres)<input type="password" id="sgn" required minlength="12" autocomplete="new-password"></label>
    <label class="f">Repita a nova chave<input type="password" id="sgn2" required autocomplete="new-password"></label>
    <p class="sm mut">Guarde num lugar seguro, fora do sistema. Ninguém consegue recuperá-la.</p>
    <div class="err" id="sgcerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#fsgc').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if ($('#sgn').value !== $('#sgn2').value) return ($('#sgcerr').textContent = 'As duas chaves não são iguais.');
    const { error } = await sb.rpc('emergencia_definir_chave', { p_nova: $('#sgn').value, p_atual: $('#sga')?.value || null });
    if (error) return ($('#sgcerr').textContent = error.message);
    closeM(); toast('Chave de segurança salva.'); render();
  });
}

function formEmergencia() {
  modal(`<h2 style="color:#C0392B">Apagar tudo</h2><p class="sm">Apaga todas as contas (menos a sua), desliga a planilha e apaga todos os dados e arquivos. <b>Não tem como desfazer.</b></p><form class="form" id="fsge">
    <label class="f">Digite APAGAR TUDO<input id="sgf" required autocomplete="off"></label>
    <label class="f">Chave de segurança<input type="password" id="sgk" required autocomplete="off"></label>
    <label class="f">Sua senha<input type="password" id="sgs" required autocomplete="current-password"></label>
    <div class="err" id="sgeerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn" id="sgok" style="background:#C0392B;color:#fff">Apagar tudo agora</button></div></form>`);
  $('#fsge').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if ($('#sgf').value.trim().toUpperCase() !== 'APAGAR TUDO') return ($('#sgeerr').textContent = 'Digite APAGAR TUDO para confirmar.');
    $('#sgok').disabled = true; $('#sgok').textContent = 'Apagando…';
    const { data, error } = await sb.functions.invoke('emergencia', { body: { frase: $('#sgf').value, chave: $('#sgk').value, senha: $('#sgs').value } });
    const corpo = error ? await error.context?.json?.().catch(() => null) : null;
    if (error) { $('#sgok').disabled = false; $('#sgok').textContent = 'Apagar tudo agora'; return ($('#sgeerr').textContent = corpo?.erro || 'Não foi possível concluir. Tente de novo.'); }
    closeM();
    alert(data?.ok ? `Concluído: ${data.contas} contas apagadas, dados e ${data.arquivos} arquivos apagados. A planilha foi desligada.`
      : `Concluído com avisos: ${(data?.erros || []).slice(0, 3).join(' · ')}. Abra o botão de novo para tentar terminar.`);
    location.hash = ''; location.reload();
  });
}

/* ---------- Conversas: grupos e o que ficou guardado das conversas privadas (até 3 meses) ---------- */
let PES = new Map(), CONVS = [], BUSCA = null;
const nomeP = (id) => PES.get(id)?.nome || 'Conta removida';
const rotuloConv = (c) => c ? (c.tipo === 'g' ? c.nome || 'Grupo' : (c.pessoas || []).join(' e ') || 'Conversa privada') : 'Conversa';
const MOTIVO = { apagada: 'apagada', 'conversa apagada': 'conversa apagada', 'temporária': 'temporária' };
function conteudo(m) {
  const d = m.dados || {};
  const arq = (rot) => d.path ? `<button class="btn s" data-sgarq="${esc(d.path)}">${rot}</button>` : `<span class="mut">${rot} (arquivo indisponível)</span>`;
  if (m.tipo === 'txt') return esc(m.texto || '').replace(/\n/g, '<br>');
  if (m.tipo === 'like') return '<span class="mut">curtida</span>';
  if (m.tipo === 'img') return arq('Ver imagem');
  if (m.tipo === 'aud') return arq('Ouvir áudio');
  if (m.tipo === 'arq') return arq(`Abrir ${esc(d.nome || 'arquivo')}`);
  if (m.tipo === 'fig') return arq('Ver figurinha');
  if (m.tipo === 'enq') return `<b>Enquete:</b> ${esc(d.pergunta || '')}<br><span class="mut sm">${(d.opcoes || []).map(esc).join(' · ')}</span>`;
  if (m.tipo === 'sis') return `<span class="mut">${esc(m.texto || '')}</span>`;
  return `<span class="mut">${esc(m.tipo)}</span>`;
}
async function paginaConversas() {
  const [pe, cv] = await Promise.all([sb.rpc('chat_pessoas_todas'), sb.rpc('chat_aud_conversas')]);
  if (cv.error) return `<div class="card"><p class="sm">Não foi possível carregar as conversas. ${esc(cv.error.message)}</p></div>`;
  PES = new Map((pe.data || []).map((p) => [p.id, p])); CONVS = cv.data || [];
  const nomes = [...new Set(CONVS.flatMap((c) => c.pessoas || []))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const lista = CONVS.filter((c) => (!UI.tipo || c.tipo === UI.tipo) && (!UI.quem || (c.pessoas || []).includes(UI.quem)));
  if (UI.conv && !CONVS.some((c) => c.id === UI.conv)) UI.conv = null;
  const linhas = lista.map((c) => `<button class="sgconv${UI.conv === c.id && !BUSCA ? ' on' : ''}" data-sgconv="${c.id}">
      <span class="row" style="justify-content:space-between;gap:8px"><b>${esc(rotuloConv(c))}</b><span class="tag ${c.tipo === 'g' ? '' : 'co'}">${c.tipo === 'g' ? 'Grupo' : 'Privada'}</span></span>
      ${c.tipo === 'g' ? `<small class="mut">${esc((c.pessoas || []).join(', '))}</small>` : ''}
      <small class="mut">${c.msgs} ${c.msgs === 1 ? 'mensagem' : 'mensagens'}${c.guardadas ? ` · ${c.guardadas} apagada${c.guardadas === 1 ? '' : 's'}` : ''} · ${fdt(c.ultima)}</small></button>`).join('');
  let direita = '<p class="sm mut">Escolha uma conversa ou busque um texto.</p>';
  if (BUSCA) {
    direita = `<div class="row" style="justify-content:space-between"><h2>Busca: "${esc(BUSCA.q)}"</h2><button class="btn s" id="sglimpar">Limpar busca</button></div>
      ${BUSCA.r.length ? BUSCA.r.map((m) => `<button class="sgmsg sgres" data-sgconv="${m.conversa_id}"><span class="row" style="justify-content:space-between;gap:8px"><b>${esc(nomeP(m.de))}</b><small class="mut">${fdt(m.criada_em)}</small></span>
        <small class="mut">${esc(rotuloConv(CONVS.find((c) => c.id === m.conversa_id)))}${m.motivo ? ` · ${esc(MOTIVO[m.motivo] || m.motivo)}` : ''}</small><div>${esc(m.texto)}</div></button>`).join('') : '<p class="sm mut">Nada encontrado.</p>'}`;
  } else if (UI.conv) {
    const c = CONVS.find((x) => x.id === UI.conv);
    const { data: ms, error } = await sb.rpc('chat_aud_mensagens', { p_conv: UI.conv });
    direita = `<h2>${esc(rotuloConv(c))}</h2><p class="sm mut">${esc((c.pessoas || []).join(', '))}</p>
      ${error ? `<p class="sm">${esc(error.message)}</p>` : (ms || []).length ? (ms || []).map((m) => `<div class="sgmsg${m.tipo === 'sis' ? ' sis' : ''}">
        <span class="row" style="justify-content:space-between;gap:8px"><b>${m.tipo === 'sis' ? '' : esc(nomeP(m.de))}</b><small class="mut">${fdt(m.criada_em)}${m.motivo ? ` · <span class="tag co">${esc(MOTIVO[m.motivo] || m.motivo)} em ${fdt(m.guardada_em)}</span>` : ''}</small></span>
        <div>${conteudo(m)}</div></div>`).join('') : '<p class="sm mut">Sem mensagens.</p>'}`;
  }
  return `<div class="card mb"><form class="row" id="sgbusca" style="gap:8px;flex-wrap:wrap">
      <input id="sgq" type="search" autocomplete="off" placeholder="Buscar um texto em todas as conversas" value="${esc(UI.q)}" style="flex:1;min-width:220px">
      <button class="btn p">Buscar</button>
      <select id="sgtipo" style="width:auto"><option value="">Todas</option><option value="g"${UI.tipo === 'g' ? ' selected' : ''}>Grupos</option><option value="p"${UI.tipo === 'p' ? ' selected' : ''}>Privadas</option></select>
      <select id="sgquem" style="width:auto"><option value="">Todas as pessoas</option>${nomes.map((n) => `<option${UI.quem === n ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></form>
      <p class="sm mut" style="margin:8px 0 0">O que foi apagado fica disponível por até 3 meses.</p></div>
    <div class="sggrade"><div class="card sglista">${linhas || '<p class="sm mut">Nenhuma conversa para consultar.</p>'}</div><div class="card sgver">${direita}</div></div>`;
}

export function acoesSeguranca(e, ctx, render) {
  if (ctx.rota !== 'seguranca') return;
  if (e.type === 'submit' && e.target.id === 'sgbusca') {
    e.preventDefault(); const q = $('#sgq').value.trim(); UI.q = q;
    if (q.length < 2) { BUSCA = null; return toast('Digite pelo menos 2 letras.'); }
    return sb.rpc('chat_aud_busca', { p_q: q }).then(({ data, error }) => { if (error) return toast(error.message); BUSCA = { q, r: data || [] }; render(); });
  }
  if (e.type === 'change' && (e.target.id === 'sgtipo' || e.target.id === 'sgquem')) { UI[e.target.id === 'sgtipo' ? 'tipo' : 'quem'] = e.target.value; return render(); }
  if (e.type !== 'click') return;
  const a = e.target.closest('[data-sgaba]'); if (a) { e.preventDefault(); UI.aba = a.dataset.sgaba; return render(); }
  const cv = e.target.closest('[data-sgconv]'); if (cv) { UI.conv = cv.dataset.sgconv; BUSCA = null; return render(); }
  const f = e.target.closest('[data-sgarq]');
  if (f) return sb.storage.from('chat').createSignedUrl(f.dataset.sgarq, 300).then(({ data, error }) => error || !data?.signedUrl ? toast('Arquivo indisponível.') : window.open(data.signedUrl, '_blank', 'noopener'));
  if (e.target.closest('#sglimpar')) { BUSCA = null; UI.q = ''; return render(); }
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'sgchave') return formChave(render);
  if (b.id === 'sgemerg') return formEmergencia();
}
