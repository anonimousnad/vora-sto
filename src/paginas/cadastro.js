/* Configurações · Agentes, ramais e nomes alternativos (avatares do CSV) */
import { sb } from '../sb.js';
import { $, esc, fdy, ini, today, toast, modal, closeM } from '../ui.js';
import { recalcularTudo } from './produtividade.js';

let D = { equipes: [], agentes: [] };
let alterado = false;

async function carregar() {
  const [eq, ag] = await Promise.all([
    sb.from('equipes').select('*').order('ordem'),
    sb.from('agentes').select('*, agente_ramais(id, ramal, desde, ate), agente_nomes(id, nome)').order('ordem'),
  ]);
  if (eq.error) throw eq.error; if (ag.error) throw ag.error;
  D = { equipes: eq.data, agentes: ag.data };
}
const AG = (id) => D.agentes.find((a) => a.id === id);

const linhas = (lista) => lista.map((a, i) => `<tr class="${a.ativo ? '' : 'inat'}"><td>${i + 1}</td>
  <td><div class="who"><span class="av">${esc(ini(a.nome))}</span><div><b>${esc(a.nome)}</b><small>${a.papel === 'closer' ? esc(a.rotulo || D.equipes.find((e) => e.id === a.escopo_equipe_id)?.nome || 'Geral') : ''}</small></div></div></td>
  <td><div class="chips">${(a.agente_ramais || []).sort((x, y) => x.desde.localeCompare(y.desde)).map((r) => `<span class="chip" title="desde ${fdy(r.desde)}${r.ate ? ' até ' + fdy(r.ate) : ''}">${esc(r.ramal)}${r.ate ? ' até ' + fdy(r.ate).slice(0, 5) : ''}<button data-rmr="${r.id}" class="chx" title="Apagar ou encerrar o ramal" aria-label="Apagar ramal">×</button></span>`).join('')}<button class="btn s" data-addr="${a.id}">+ ramal</button></div></td>
  <td><div class="chips">${(a.agente_nomes || []).map((n) => `<span class="chip">${esc(n.nome)}<button data-rmn="${n.id}" aria-label="Remover nome">×</button></span>`).join('')}<button class="btn s" data-addn="${a.id}">+ nome</button></div></td>
  <td><button class="btn s" data-tog="${a.id}">${a.ativo ? 'Ativo' : 'Inativo'}</button></td>
  <td><button class="btn s" data-edag="${a.id}">Editar</button></td></tr>`).join('');

export async function paginaCadastro() {
  try { await carregar(); } catch (e) { return `<div class="card">Não foi possível carregar: ${esc(e.message)}</div>`; }
  const thead = '<thead><tr><th>#</th><th>Nome</th><th>Ramais</th><th>Nomes no CSV (avatares)</th><th>Situação</th><th></th></tr></thead>';
  const ags = D.agentes.filter((a) => a.papel === 'agente');
  return `${alterado ? `<div class="card mb" style="border-color:var(--co)"><div class="row"><b>Cadastros alterados.</b><span class="sm">Recalcule para a produtividade usar os ramais e nomes novos.</span><span class="sp"></span><button class="btn p s" id="recalc2">Recalcular agora</button></div></div>` : ''}
  ${D.equipes.map((e) => `<div class="card mb"><div class="row mb"><h2 style="margin:0">${esc(e.nome)}</h2><span class="sp"></span><button class="btn s" data-novoag="${e.id}">Adicionar agente</button></div><div class="scroll"><table class="t stack">${thead}<tbody>${linhas(ags.filter((a) => a.equipe_id === e.id)) || '<tr><td colspan="6" class="sr">Nenhum agente.</td></tr>'}</tbody></table></div></div>`).join('')}
  ${ags.some((a) => !a.equipe_id) ? `<div class="card mb"><h2>Sem equipe</h2><div class="scroll"><table class="t stack">${thead}<tbody>${linhas(ags.filter((a) => !a.equipe_id))}</tbody></table></div></div>` : ''}
  <div class="card mb"><div class="row mb"><h2 style="margin:0">Closers</h2><span class="sm mut">registros separados das equipes</span></div><div class="scroll"><table class="t stack">${thead}<tbody>${linhas(D.agentes.filter((a) => a.papel === 'closer')) || '<tr><td colspan="6" class="sr">Nenhum closer.</td></tr>'}</tbody></table></div></div>
  <p class="sm mut">Ramal vale a partir da data informada. Inativos ficam no histórico, mas não recebem novos registros. Nomes no CSV são os nomes de usuário/avatar que aparecem na telefonia para o mesmo agente.</p>`;
}

const marcar = async (render, msg) => { alterado = true; toast(msg); await render(); };

export async function acoesCadastro(e, render) {
  const t = e.target.closest('button'); if (!t) return;
  if (t.id === 'recalc2') {
    t.disabled = true; t.textContent = 'Recalculando…';
    try { await recalcularTudo(); alterado = false; toast('Apuração refeita com os cadastros atuais.'); } catch (er) { toast(er.message); }
    return render();
  }
  if (t.dataset.addr) {
    const a = AG(t.dataset.addr);
    modal(`<h2>Novo ramal · ${esc(a.nome)}</h2><form class="form" id="fr"><div class="fr"><label class="f">Ramal<input type="text" id="rn" inputmode="numeric" required></label><label class="f">Vale desde<input type="date" id="rd" value="${today()}" required></label></div><div class="err" id="rerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
    $('#fr').addEventListener('submit', async (ev) => {
      ev.preventDefault(); const ramal = $('#rn').value.replace(/\D/g, ''); if (!ramal) return;
      const dono = D.agentes.find((x) => x.id !== a.id && (x.agente_ramais || []).some((r) => r.ramal === ramal && !r.ate));
      if (dono) return ($('#rerr').textContent = `O ramal ${ramal} está ativo com ${dono.nome}. Remova de lá primeiro.`);
      if ((a.agente_ramais || []).some((r) => r.ramal === ramal && !r.ate)) return ($('#rerr').textContent = `${a.nome} já tem o ramal ${ramal}.`);
      const { error } = await sb.from('agente_ramais').insert({ agente_id: a.id, ramal, desde: $('#rd').value });
      if (error) return ($('#rerr').textContent = error.message);
      closeM(); marcar(render, `Ramal ${ramal} adicionado a ${a.nome}.`);
    });
    return;
  }
  if (t.dataset.rmr) {
    const r = D.agentes.flatMap((a) => (a.agente_ramais || []).map((x) => ({ ...x, a }))).find((x) => x.id === t.dataset.rmr);
    modal(`<h2>Ramal ${esc(r.ramal)} · ${esc(r.a.nome)}</h2><p class="sm"><b>Apagar</b> tira o ramal do agente de vez: as ligações desse ramal deixam de contar para ${esc(r.a.nome)}. Use quando o ramal foi cadastrado errado.<br><b>Encerrar</b> mantém o histórico até a data escolhida. Use quando o agente trocou de ramal ou saiu.</p>
    <form class="form" id="fe"><label class="f">Encerrar em<input type="date" id="ea" value="${today()}"></label><div class="foot"><button type="button" class="btn dng" id="rmdel">Apagar ramal</button><button class="btn p">Encerrar nesta data</button></div></form>`);
    $('#rmdel').onclick = async () => { const { error } = await sb.from('agente_ramais').delete().eq('id', r.id); closeM(); if (error) return toast(error.message); marcar(render, `Ramal ${r.ramal} apagado de ${r.a.nome}.`); };
    $('#fe').addEventListener('submit', async (ev) => { ev.preventDefault(); const { error } = await sb.from('agente_ramais').update({ ate: $('#ea').value }).eq('id', r.id); closeM(); if (error) return toast(error.message); marcar(render, `Ramal ${r.ramal} encerrado.`); });
    return;
  }
  if (t.dataset.addn) {
    const a = AG(t.dataset.addn);
    modal(`<h2>Novo nome no CSV · ${esc(a.nome)}</h2><p class="sm mut">Use exatamente como aparece na coluna Usuário da telefonia (antes do " - ").</p><form class="form" id="fn"><label class="f">Nome<input type="text" id="nn" required></label><div class="err" id="nerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
    $('#fn').addEventListener('submit', async (ev) => {
      ev.preventDefault(); const nome = $('#nn').value.trim(); if (!nome) return;
      const conflito = D.agentes.find((x) => x.id !== a.id && (x.nome.toLowerCase() === nome.toLowerCase() || (x.agente_nomes || []).some((n) => n.nome.toLowerCase() === nome.toLowerCase())));
      if (conflito) return ($('#nerr').textContent = `Esse nome já pertence a ${conflito.nome}.`);
      const { error } = await sb.from('agente_nomes').insert({ agente_id: a.id, nome });
      if (error) return ($('#nerr').textContent = error.message);
      closeM(); marcar(render, `"${nome}" cadastrado para ${a.nome}.`);
    });
    return;
  }
  if (t.dataset.rmn) {
    const n = D.agentes.flatMap((a) => (a.agente_nomes || []).map((x) => ({ ...x, a }))).find((x) => x.id === t.dataset.rmn);
    modal(`<h2>Remover "${esc(n.nome)}" de ${esc(n.a.nome)}?</h2><div class="foot"><button class="btn" data-close>Voltar</button><button class="btn p" id="okn">Remover</button></div>`);
    $('#okn').onclick = async () => { const { error } = await sb.from('agente_nomes').delete().eq('id', n.id); closeM(); if (error) return toast(error.message); marcar(render, `"${n.nome}" removido de ${n.a.nome}.`); };
    return;
  }
  if (t.dataset.tog) {
    const a = AG(t.dataset.tog);
    modal(`<h2>${a.ativo ? 'Inativar' : 'Reativar'} ${esc(a.nome)}?</h2><p class="sm">${a.ativo ? 'Use para desligamento. O histórico continua; novas ligações dos ramais dele deixam de contar. Se houver ficha em Funcionários ligada a ele, ela também fica como desligada.' : 'Volta a receber registros. A ficha em Funcionários ligada a ele também volta a ficar ativa.'}</p>${a.ativo ? `<form class="form" id="ft"><label class="f">Encerrar os ramais em<input type="date" id="ta" value="${today()}"></label><div class="foot"><button type="button" class="btn" data-close>Voltar</button><button class="btn p">Inativar</button></div></form>` : '<div class="foot"><button class="btn" data-close>Voltar</button><button class="btn p" id="okt">Reativar</button></div>'}`);
    if (a.ativo) $('#ft').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const r1 = await sb.from('agentes').update({ ativo: false }).eq('id', a.id);
      const r2 = await sb.from('agente_ramais').update({ ate: $('#ta').value }).eq('agente_id', a.id).is('ate', null);
      await sb.from('marcacoes_dia').upsert({ data: $('#ta').value, agente_id: a.id, status: 'Desligamento' });
      closeM(); if (r1.error || r2.error) return toast((r1.error || r2.error).message); marcar(render, `${a.nome} inativado.`);
    });
    else $('#okt').onclick = async () => { const { error } = await sb.from('agentes').update({ ativo: true }).eq('id', a.id); closeM(); if (error) return toast(error.message); marcar(render, `${a.nome} reativado.`); };
    return;
  }
  if (t.dataset.edag) {
    const a = AG(t.dataset.edag);
    modal(`<h2>Editar ${esc(a.nome)}</h2><form class="form" id="fed"><label class="f">Nome<input type="text" id="edn" value="${esc(a.nome)}" required></label>
    ${a.papel === 'agente' ? `<label class="f">Equipe<select id="ede">${D.equipes.map((e) => `<option value="${e.id}" ${a.equipe_id === e.id ? 'selected' : ''}>${esc(e.nome)}</option>`).join('')}</select></label>` : ''}
    <label class="f">Posição na lista<input type="number" id="edo" value="${a.ordem}" min="0"></label><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
    $('#fed').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const up = { nome: $('#edn').value.trim(), ordem: +$('#edo').value || 0 }; if (a.papel === 'agente') up.equipe_id = $('#ede').value;
      const { error } = await sb.from('agentes').update(up).eq('id', a.id); closeM(); if (error) return toast(error.message); marcar(render, 'Cadastro atualizado.');
    });
    return;
  }
  if (t.dataset.novoag) {
    const eq = t.dataset.novoag;
    modal(`<h2>Novo agente · ${esc(D.equipes.find((e) => e.id === eq)?.nome || '')}</h2><form class="form" id="fna"><div class="fr"><label class="f">Nome<input type="text" id="nan" required></label><label class="f">Ramal<input type="text" id="nar" inputmode="numeric"></label><label class="f">Vale desde<input type="date" id="nad" value="${today()}"></label></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Adicionar</button></div></form>`);
    $('#fna').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const ordem = Math.max(0, ...D.agentes.map((x) => x.ordem || 0)) + 1;
      const { data, error } = await sb.from('agentes').insert({ nome: $('#nan').value.trim(), papel: 'agente', equipe_id: eq, ordem, entrada: $('#nad').value }).select('id').single();
      if (error) return toast(error.message);
      const ramal = $('#nar').value.replace(/\D/g, '');
      if (ramal) await sb.from('agente_ramais').insert({ agente_id: data.id, ramal, desde: $('#nad').value });
      closeM(); marcar(render, 'Agente adicionado ao fim da lista.');
    });
  }
}

/* ---------- Avatares dos outros setores (STO, diretoria, financeiro, suporte, heads, TI) ----------
   A pessoa é identificada pela conta. O avatar é o nome que aparece no sistema no lugar do nome da conta;
   "nomes no CSV" são os usuários dela na telefonia. */
let AV = [];
export async function paginaAvatares() {
  const { data, error } = await sb.rpc('avatares_contas');
  if (error) return `<div class="card">Não foi possível carregar: ${esc(error.message)}</div>`;
  AV = data || [];
  return `<div class="card"><h2>Avatares dos outros setores</h2>
    <p class="sm mut" style="margin-top:0">Para quem tem conta no sistema e não é agente. O avatar é o nome que aparece no Inventário, no ponto e nas listas. Os nomes no CSV são os usuários da telefonia dessa pessoa. Um nome não pode ser de duas pessoas.</p>
    ${AV.length ? `<div class="scroll"><table class="t fut"><thead><tr><th>Conta</th><th>Função</th><th>Código</th><th>Avatar</th><th>Nomes no CSV</th></tr></thead><tbody>
    ${AV.map((x) => `<tr><td><b>${esc(x.conta)}</b></td><td>${esc(x.funcao || '')}</td><td>${esc(x.codigo || '—')}</td>
      <td><input type="text" class="avin" data-avc="${x.id}" value="${esc(x.avatar || '')}" placeholder="Nome no sistema" maxlength="60" style="width:14em"></td>
      <td><div class="chips">${(x.nomes || []).map((n) => `<span class="chip">${esc(n.nome)}<button data-avrm="${n.id}" aria-label="Remover nome">×</button></span>`).join('')}<button class="btn s" data-avadd="${x.id}">+ nome</button></div></td></tr>`).join('')}
    </tbody></table></div>` : '<div class="empty">Nenhuma conta de outro setor ainda. Crie as contas em Acessos e planilha.</div>'}</div>`;
}

export function acoesAvatares(e, render) {
  if (e.type === 'change' && e.target.dataset?.avc) {
    const inp = e.target;
    sb.rpc('definir_avatar_conta', { p_id: inp.dataset.avc, p_avatar: inp.value }).then(({ data, error }) => {
      if (error) { toast(error.message); inp.focus(); return; }
      inp.value = data || ''; toast(data ? `Avatar ${data} salvo.` : 'Avatar removido.');
    });
    return;
  }
  if (e.type !== 'click') return;
  const add = e.target.closest('[data-avadd]');
  if (add) {
    const x = AV.find((a) => a.id === add.dataset.avadd);
    modal(`<h2>Nome no CSV · ${esc(x.avatar || x.conta)}</h2><form class="form" id="favn"><label class="f">Usuário como aparece na telefonia<input type="text" id="avn" required maxlength="80"></label>
      <div class="err" id="avnerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Adicionar</button></div></form>`);
    $('#favn').onsubmit = async (ev) => {
      ev.preventDefault();
      const nome = $('#avn').value.trim().replace(/\s+/g, ' ');
      const { data: uso } = await sb.rpc('nome_em_uso', { p_nome: nome, p_perfil: x.id });
      if (uso) return ($('#avnerr').textContent = 'Esse nome já é de outra pessoa.');
      const { error } = await sb.from('perfil_nomes').insert({ perfil_id: x.id, nome });
      if (error) return ($('#avnerr').textContent = /duplicate|unique/i.test(error.message) ? 'Esse nome já está cadastrado.' : error.message);
      closeM(); toast('Nome adicionado.'); render();
    };
    return;
  }
  const rm = e.target.closest('[data-avrm]');
  if (rm) sb.from('perfil_nomes').delete().eq('id', rm.dataset.avrm).then(({ error }) => { if (error) return toast(error.message); toast('Nome removido.'); render(); });
}
