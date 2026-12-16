/* Segurança (só diretoria): chave de segurança e botão de emergência.
   Em caso de suspeita de vazamento: apaga as contas de todos (menos a de quem disparou), desliga a planilha,
   apaga todos os dados e arquivos. Pede a frase APAGAR TUDO, a chave de segurança e a senha da própria conta. */
import { sb } from '../sb.js';
import { $, esc, toast, modal, closeM } from '../ui.js';

let TEM = false;
export async function paginaSeguranca(ctx) {
  const { data } = await sb.rpc('emergencia_tem_chave'); TEM = data === true;
  return `<div class="top"><div><h1>Segurança</h1><div class="sub">Chave de segurança e botão de emergência da diretoria.</div></div></div>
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

export function acoesSeguranca(e, ctx, render) {
  if (ctx.rota !== 'seguranca' || e.type !== 'click') return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'sgchave') return formChave(render);
  if (b.id === 'sgemerg') return formEmergencia();
}
