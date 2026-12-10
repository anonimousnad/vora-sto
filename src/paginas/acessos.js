/* Configurações · Acessos: contas, links de primeiro acesso, equipes, heads e closers (só administradora) */
import { sb, PERFIS, SUPABASE_URL, SUPABASE_KEY } from '../sb.js';
import { $, esc, toast, modal, closeM } from '../ui.js';

let D = { equipes: [], liderancas: [], closers: [], agentes: [], perfis: [], convites: [], integ: null };

const fdt = (iso) => iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 12);
const EQ = (id) => D.equipes.find((e) => e.id === id);
const LD = (id) => D.liderancas.find((l) => l.id === id);
const CL = (id) => D.closers.find((c) => c.id === id);
const vinculo = (x) =>
  x.perfil === 'lider' ? (LD(x.lideranca_id) ? esc(LD(x.lideranca_id).nome) + ' · ' + esc(EQ(LD(x.lideranca_id).equipe_id)?.nome || '') : '—')
  : x.perfil === 'closer' ? (CL(x.agente_id) ? esc(CL(x.agente_id).nome) : '—')
  : x.perfil === 'agente' ? (D.agentes.find((a) => a.id === x.agente_id) ? esc(D.agentes.find((a) => a.id === x.agente_id).nome) + ' · ' + esc(EQ(D.agentes.find((a) => a.id === x.agente_id).equipe_id)?.nome || '') : '—')
  : x.reserva ? 'Conta reserva' : '—';

async function carregar() {
  const [eq, ld, cl, agl, pf, cv] = await Promise.all([
    sb.from('equipes').select('*').order('ordem'),
    sb.from('liderancas').select('*').order('nome'),
    sb.from('agentes').select('*, agente_ramais(ramal, desde, ate)').eq('papel', 'closer').order('nome'),
    sb.from('agentes').select('id, nome, equipe_id, ativo').eq('papel', 'agente').order('nome'),
    sb.from('perfis').select('*').order('criado_em'),
    sb.from('convites').select('*').is('usado_em', null).gt('expira_em', new Date().toISOString()).order('criado_em', { ascending: false }),
  ]);
  const ig = await sb.from('integracoes').select('nome, criado_em, ultimo_envio').eq('nome', 'planilha').maybeSingle();
  const erro = [eq, ld, cl, agl, pf, cv].find((r) => r.error);
  if (erro) throw erro.error;
  D = { equipes: eq.data, liderancas: ld.data, closers: cl.data, agentes: agl.data, perfis: pf.data, convites: cv.data, integ: ig.data || null };
}

export async function paginaAcessos(ctx) {
  if (ctx.perfil.perfil !== 'admin') return '<div class="card">Sem acesso.</div>';
  try { await carregar(); } catch (e) { return `<div class="card">Não foi possível carregar os acessos: ${esc(e.message)}</div>`; }
  const optEq = D.equipes.map((e) => `<option value="${esc(e.id)}">${esc(e.nome)}</option>`).join('');
  return `
  <div class="card mb"><div class="row mb"><h2 style="margin:0">Contas</h2><span class="sp"></span><button class="btn p s" id="novolink">Gerar link de acesso</button></div>
   <div class="scroll"><table class="t stack"><thead><tr><th>Nome</th><th>Perfil</th><th>Vínculo</th><th>Criada em</th><th>Situação</th><th></th></tr></thead><tbody>
   ${D.perfis.map((p) => `<tr><td><b>${esc(p.nome)}</b></td><td>${PERFIS[p.perfil].nome}</td><td>${vinculo(p)}</td><td>${fdt(p.criado_em)}</td>
     <td>${p.ativo ? '<span class="tag">Ativa</span>' : '<span class="tag co">Desativada</span>'}</td>
     <td class="n">${p.id === ctx.perfil.id ? '<span class="sm mut">você</span>' : `<button class="btn s" data-redef="${p.id}">Link de nova senha</button> <button class="btn s" data-ativo="${p.id}">${p.ativo ? 'Desativar' : 'Reativar'}</button>`}</td></tr>`).join('') || '<tr><td colspan="6" class="sr">Nenhuma conta.</td></tr>'}
   </tbody></table></div></div>

  <div class="card mb"><h2>Links aguardando uso</h2>
   ${D.convites.length ? `<div class="scroll"><table class="t stack"><thead><tr><th>Tipo</th><th>Perfil</th><th>Vínculo</th><th>Expira em</th><th></th></tr></thead><tbody>
   ${D.convites.map((c) => `<tr><td>${c.tipo === 'redefinicao' ? 'Nova senha · ' + esc(D.perfis.find((p) => p.id === c.usuario_id)?.nome || '') : 'Primeiro acesso'}</td><td>${PERFIS[c.perfil].nome}</td><td>${c.tipo === 'redefinicao' ? '—' : vinculo(c)}</td><td>${fdt(c.expira_em)}</td><td class="n"><button class="btn s" data-cvdel="${c.id}">Cancelar link</button></td></tr>`).join('')}
   </tbody></table></div>` : '<p class="sm mut">Nenhum link pendente. Por segurança, o link só aparece uma vez, na hora em que é gerado.</p>'}</div>

  <div class="grid g2 mb">
   <div class="card"><h2>Equipes</h2>
    <table class="t"><tbody>${D.equipes.map((e) => `<tr><td>${esc(e.nome)}</td><td class="sm mut">${esc(e.id)}</td></tr>`).join('') || '<tr><td class="sr">Nenhuma equipe.</td></tr>'}</tbody></table>
    <form class="form" id="feq" style="margin-top:12px"><div class="fr"><label class="f">Nova equipe<input type="text" id="eqn" required placeholder="Nome da equipe"></label></div><div class="foot"><button class="btn s">Adicionar</button></div></form></div>

   <div class="card"><h2>Heads</h2>
    <table class="t"><tbody>${D.liderancas.map((l) => `<tr><td>${esc(l.nome)}</td><td class="sm mut">${esc(EQ(l.equipe_id)?.nome || '')}</td></tr>`).join('') || '<tr><td class="sr">Nenhum head.</td></tr>'}</tbody></table>
    <form class="form" id="fld" style="margin-top:12px"><div class="fr"><label class="f">Nome<input type="text" id="ldn" required></label><label class="f">Equipe<select id="lde" required><option value="">Selecione</option>${optEq}</select></label></div><div class="foot"><button class="btn s">Adicionar</button></div></form></div>
  </div>

  <div class="card mb"><div class="row mb"><h2 style="margin:0">Planilha de resultados</h2><span class="sp"></span><button class="btn s" id="chplan">${D.integ ? 'Trocar chave de conexão' : 'Gerar chave de conexão'}</button></div>
   <p class="sm">${D.integ ? `Conectada desde ${fdt(D.integ.criado_em)}. Último envio: <b>${D.integ.ultimo_envio ? fdt(D.integ.ultimo_envio) : 'ainda não recebido'}</b>.` : 'Ainda não conectada. Gere a chave e cole no Apps Script da planilha.'}</p></div>

  <div class="card mb"><h2>Closers</h2>
   <table class="t"><thead><tr><th>Nome</th><th>Atende</th><th>Ramal</th><th>Meta e faturamento</th><th></th></tr></thead><tbody>${D.closers.map((c) => `<tr><td>${esc(c.nome)}</td><td>${esc(c.rotulo || EQ(c.escopo_equipe_id)?.nome || 'Geral')}</td><td>${esc((c.agente_ramais || []).filter((r) => !r.ate).map((r) => r.ramal).join(' · '))}</td>
     <td class="sm">${c.meta_agentes?.length ? `meta de contas: ${c.meta_agentes.map((id) => esc(D.agentes.find((a) => a.id === id)?.nome || '')).filter(Boolean).join(', ')}` : '<span class="mut">meta de contas: todas</span>'}<br>${c.fat_auxilios ? 'faturamento: só os auxílios' : '<span class="mut">faturamento: todo o escopo</span>'}</td>
     <td><button class="btn s" data-clregra="${c.id}">Regras</button></td></tr>`).join('') || '<tr><td colspan="5" class="sr">Nenhum closer.</td></tr>'}</tbody></table>
   <form class="form" id="fcl" style="margin-top:12px"><div class="fr"><label class="f">Nome<input type="text" id="cln" required></label><label class="f">Atende<select id="cle"><option value="">Geral (todas as equipes)</option>${optEq}</select></label><label class="f">Rótulo (opcional)<input type="text" id="clr" placeholder="ex.: Geral · Novatos"></label><label class="f">Ramal<input type="text" id="clra" inputmode="numeric"></label></div><div class="foot"><button class="btn s">Adicionar</button></div></form></div>`;
}

const linkDe = (tk) => `${location.origin}${location.pathname}#/primeiro-acesso?t=${tk}`;
function mostrarLink(titulo, tk, quem) {
  const url = linkDe(tk);
  modal(`<h2>${esc(titulo)}</h2><p class="sm">Link exclusivo para <b>${quem}</b>. Envie só para a pessoa. Vale uma vez, por 24 horas, e não aparece de novo depois que você fechar esta janela.</p>
  <div class="note" style="word-break:break-all;font-family:ui-monospace,monospace;color:var(--ink)">${esc(url)}</div>
  <div class="foot"><button class="btn" data-close>Fechar</button><button class="btn p" id="cplink">Copiar link</button></div>`);
  $('#cplink').onclick = () => navigator.clipboard?.writeText(url).then(() => toast('Link copiado.'), () => toast('Selecione e copie o link manualmente.'));
}

function formLink() {
  modal(`<h2>Gerar link de acesso</h2><p class="sm">O perfil fica gravado no link. Quem receber não consegue escolher outro.</p>
  <form class="form" id="fnl"><label class="f">Perfil<select id="nlp" required><option value="">Selecione</option>${Object.entries(PERFIS).map(([k, v]) => `<option value="${k}">${v.nome}</option>`).join('')}</select></label>
  <label class="f" id="nlLw" hidden>Head<select id="nll"><option value="">Selecione</option>${D.liderancas.filter((l) => l.ativo).map((l) => `<option value="${l.id}">${esc(l.nome)} · ${esc(EQ(l.equipe_id)?.nome || '')}</option>`).join('')}</select></label>
  <label class="f" id="nlCw" hidden>Closer<select id="nlc"><option value="">Selecione</option>${D.closers.filter((c) => c.ativo).map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select></label>
  <label class="f" id="nlAw" hidden>Agente<select id="nla"><option value="">Selecione</option>${D.agentes.filter((a) => a.ativo).map((a) => `<option value="${a.id}" ${D.perfis.some((p) => p.agente_id === a.id && p.perfil === 'agente') ? 'disabled' : ''}>${esc(a.nome)} · ${esc(EQ(a.equipe_id)?.nome || '')}${D.perfis.some((p) => p.agente_id === a.id && p.perfil === 'agente') ? ' (já tem conta)' : ''}</option>`).join('')}</select></label>
  <label id="nlRw" hidden style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="nlr"> Conta reserva</label>
  <div class="err" id="nlerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Gerar link</button></div></form>`);
  $('#nlp').onchange = (e) => {
    const v = e.target.value;
    $('#nlLw').hidden = v !== 'lider'; $('#nlCw').hidden = v !== 'closer'; $('#nlAw').hidden = v !== 'agente'; $('#nlRw').hidden = v !== 'admin';
  };
}

/* regra do closer: agentes que contam na meta de contas e faturamento pelos auxílios */
function formRegraCloser(id, render) {
  const c = D.closers.find((x) => x.id === id); if (!c) return;
  const ags = D.agentes.filter((a) => a.ativo || c.meta_agentes?.includes(a.id));
  modal(`<h2>Regras · ${esc(c.nome)}</h2><form class="form" id="fclr">
    <div class="f"><span>Agentes da meta de contas</span><span class="sm mut">Contam na meta só as contas desses agentes em que ${esc(c.nome)} entrou como auxílio. Sem ninguém marcado, contam todas as contas do escopo.</span>
      <div class="chips" style="margin-top:6px">${ags.map((a) => `<label class="chip nb" style="cursor:pointer"><input type="checkbox" name="clra" value="${a.id}" ${c.meta_agentes?.includes(a.id) ? 'checked' : ''} style="margin:0 6px 0 0">${esc(a.nome)} <span class="mut">· ${esc(EQ(a.equipe_id)?.nome || '')}</span></label>`).join('')}</div></div>
    <label class="row" style="gap:8px;align-items:flex-start"><input type="checkbox" id="clfa" ${c.fat_auxilios ? 'checked' : ''} style="width:auto;margin-top:3px"><span><b>Faturamento pelos auxílios</b><br><span class="sm mut">A comissão (e a meta em R$) usa só o faturamento das contas em que ${esc(c.nome)} entrou como auxílio, de qualquer agente.</span></span></label>
    <div class="err" id="clrerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#fclr').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const lista = [...document.querySelectorAll('[name=clra]:checked')].map((x) => x.value);
    const { error } = await sb.from('agentes').update({ meta_agentes: lista.length ? lista : null, fat_auxilios: $('#clfa').checked }).eq('id', id);
    if (error) return ($('#clrerr').textContent = error.message);
    closeM(); toast('Regras salvas.'); render();
  });
}

export async function acoesAcessos(e, ctx, render) {
  if (ctx.rota !== 'configuracoes' || ctx.perfil?.perfil !== 'admin') return;
  const t = e.type === 'submit' ? e.target : e.target.closest('button');
  if (!t) return;
  if (e.type === 'click' && t.dataset.clregra) return formRegraCloser(t.dataset.clregra, render);

  if (e.type === 'submit') {
    if (t.id === 'fnl') {
      e.preventDefault();
      const perfil = $('#nlp').value, lid = $('#nll').value || null, ag = (perfil === 'agente' ? $('#nla').value : $('#nlc').value) || null, res = $('#nlr').checked;
      if (perfil === 'lider' && !lid) return ($('#nlerr').textContent = 'Selecione o head.');
      if (perfil === 'closer' && !ag) return ($('#nlerr').textContent = 'Selecione o closer.');
      if (perfil === 'agente' && !ag) return ($('#nlerr').textContent = 'Selecione o agente.');
      const { data: tk, error } = await sb.rpc('criar_convite', { p_perfil: perfil, p_lideranca: perfil === 'lider' ? lid : null, p_agente: perfil === 'closer' || perfil === 'agente' ? ag : null, p_reserva: perfil === 'admin' && res });
      if (error) return ($('#nlerr').textContent = error.message);
      const quem = PERFIS[perfil].nome + (perfil === 'lider' ? ' · ' + esc(LD(lid)?.nome || '') : perfil === 'closer' ? ' · ' + esc(CL(ag)?.nome || '') : perfil === 'agente' ? ' · ' + esc(D.agentes.find((a) => a.id === ag)?.nome || '') : res ? ' (reserva)' : '');
      await render();
      mostrarLink('Link de primeiro acesso', tk, quem);
      return;
    }
    if (t.id === 'feq') {
      e.preventDefault();
      const nome = $('#eqn').value.trim(); if (!nome) return;
      const { error } = await sb.from('equipes').insert({ id: slug(nome) || String(Date.now()), nome: nome.toUpperCase(), ordem: D.equipes.length + 1 });
      if (error) return toast(error.code === '23505' ? 'Já existe uma equipe com esse nome.' : error.message);
      toast('Equipe adicionada.'); render(); return;
    }
    if (t.id === 'fld') {
      e.preventDefault();
      const { error } = await sb.from('liderancas').insert({ nome: $('#ldn').value.trim(), equipe_id: $('#lde').value });
      if (error) return toast(error.message);
      toast('Head adicionada.'); render(); return;
    }
    if (t.id === 'fcl') {
      e.preventDefault();
      const { data, error } = await sb.from('agentes').insert({ nome: $('#cln').value.trim(), papel: 'closer', escopo_equipe_id: $('#cle').value || null, rotulo: $('#clr').value.trim() || null }).select('id').single();
      if (error) return toast(error.message);
      const ramal = $('#clra').value.replace(/\D/g, '');
      if (ramal) await sb.from('agente_ramais').insert({ agente_id: data.id, ramal, desde: new Date().toISOString().slice(0, 10) });
      toast('Closer adicionado.'); render(); return;
    }
    return;
  }

  if (t.id === 'novolink') { formLink(); return; }
  if (t.id === 'chplan') {
    const { data: tk, error } = await sb.rpc('gerar_chave_planilha');
    if (error) return toast(error.message);
    const txt = `${SUPABASE_URL}|${SUPABASE_KEY}|${tk}`;
    await render();
    modal(`<h2>Chave de conexão da planilha</h2><p class="sm">Cole no Apps Script da planilha, em <b>Configurações do projeto → Propriedades do script</b>, com o nome <b>STO_CONEXAO</b>. A chave aparece só agora; se perder, gere outra (a anterior para de funcionar).</p>
    <div class="note" style="word-break:break-all;font-family:ui-monospace,monospace;color:var(--ink)">${esc(txt)}</div>
    <div class="foot"><button class="btn" data-close>Fechar</button><button class="btn p" id="cpch">Copiar</button></div>`);
    $('#cpch').onclick = () => navigator.clipboard?.writeText(txt).then(() => toast('Copiado.'), () => toast('Selecione e copie manualmente.'));
    return;
  }
  if (t.dataset.redef) {
    const p = D.perfis.find((x) => x.id === t.dataset.redef);
    const { data: tk, error } = await sb.rpc('criar_redefinicao', { p_usuario: p.id });
    if (error) return toast(error.message);
    await render();
    mostrarLink('Link de nova senha · ' + p.nome, tk, esc(p.nome));
    return;
  }
  if (t.dataset.ativo) {
    const p = D.perfis.find((x) => x.id === t.dataset.ativo);
    modal(`<h2>${p.ativo ? 'Desativar' : 'Reativar'} a conta de ${esc(p.nome)}?</h2><p>${p.ativo ? 'A pessoa deixa de acessar o sistema na hora. O histórico continua.' : 'A pessoa volta a acessar com a mesma senha.'}</p><div class="foot"><button class="btn" data-close>Voltar</button><button class="btn p" id="okat">${p.ativo ? 'Desativar' : 'Reativar'}</button></div>`);
    $('#okat').onclick = async () => {
      const { error } = await sb.from('perfis').update({ ativo: !p.ativo }).eq('id', p.id);
      closeM(); if (error) return toast(error.message);
      toast(p.ativo ? 'Conta desativada.' : 'Conta reativada.'); render();
    };
    return;
  }
  if (t.dataset.cvdel) {
    const { error } = await sb.from('convites').delete().eq('id', t.dataset.cvdel);
    if (error) return toast(error.message);
    toast('Link cancelado.'); render();
  }
}
