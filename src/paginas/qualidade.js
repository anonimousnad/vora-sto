/* Qualidade e auditorias: ocorrências por equipe/agente, catálogo de erros e matriz de recorrência */
import { sb } from '../sb.js';
import { $, esc, fdy, ini, today, MES, ic, toast, modal, closeM, lembrar } from '../ui.js';

const UI = lembrar('qualidade', { tab: 'oc', team: null, open: {} }, ['tab', 'team']);
let D = null;
const MATRIZ = { LEVE: { v: 30, passos: ['Advertência verbal', 'Advertência escrita', 'Advertência escrita', 'Multa'] }, GRAVE: { v: 30, passos: ['Advertência escrita', 'Multa', 'Perda da conta'] }, 'MUITO GRAVE': { v: 60, passos: ['Multa e/ou perda da conta'] } };
const PROV = ['Advertência verbal', 'Advertência escrita', 'Multa', 'Perda da conta', 'Multa e/ou perda da conta', 'Suspensão', 'Demissão', 'Sem providência'];
const MOTIVOS = ['Atraso', 'Falta não justificada', 'Saída antecipada', 'Pausa ou intervalo excedido', 'Conduta ou postura', 'Uso indevido do celular', 'Descumprimento de regra interna', 'Desrespeito a colega ou gestor', 'Outro'];
const adm = (o) => o?.tipo === 'administrativa';
const fdt = (iso) => iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
const gtag = (g) => `<span class="tag ${g === 'LEVE' ? '' : g === 'GRAVE' ? 'co' : 'dk'}">${g === 'MUITO GRAVE' ? 'Muito grave' : g[0] + g.slice(1).toLowerCase()}</span>`;
const cap = (s) => s ? s[0] + s.slice(1).toLowerCase() : '';
const ehDemissao = (er) => /nome real|localiza/i.test(er?.texto || '') || /nome ou localiza/i.test(er?.curto || '');
const sugerir = (er, n) => { if (!er) return '—'; if (ehDemissao(er)) return 'Demissão'; const p = MATRIZ[er.gravidade]?.passos || []; return p[Math.min(n, p.length) - 1] || '—'; };
const ocSt = (o) => !o.providencia ? 'Aguardando decisão' : o.providencia === 'Sem providência' ? 'Sem providência' : o.aplicada_em ? 'Aplicada' : 'Aguardando aplicação';
const octag = (s) => `<span class="tag ${s === 'Aplicada' ? 'ok' : s === 'Sem providência' ? '' : 'co'}">${s}</span>`;

async function carregar() {
  const [eq, ag, ld, er, oc] = await Promise.all([
    sb.from('equipes').select('*').eq('ativo', true).order('ordem'),
    sb.from('agentes').select('id, nome, papel, equipe_id, escopo_equipe_id, rotulo, ativo, ordem').in('papel', ['agente', 'closer']).order('ordem'),
    sb.from('liderancas').select('*').order('nome'),
    sb.from('erros_catalogo').select('*').order('id'),
    sb.from('ocorrencias').select('*').order('data_auditoria', { ascending: false }),
  ]);
  for (const r of [eq, ag, ld, er, oc]) if (r.error) throw r.error;
  // closer entra na equipe que atende; closer geral fica no grupo "Closers gerais"
  const agentes = ag.data.map((a) => ({ ...a, eq: a.equipe_id || a.escopo_equipe_id || (a.papel === 'closer' ? 'geral' : null) }));
  const equipes = [...eq.data, ...(agentes.some((a) => a.eq === 'geral') ? [{ id: 'geral', nome: 'Closers gerais' }] : [])];
  D = { equipes, agentes, liderancas: ld.data, erros: er.data, ocorr: oc.data };
}
const AG = (id) => D.agentes.find((a) => a.id === id);
const ER = (id) => D.erros.find((e) => e.id === id);
const titulo = (o) => adm(o) ? (o.motivo || 'Ocorrência administrativa') : (ER(o.erro_id)?.curto || 'Erro');
const EQ = (id) => D.equipes.find((e) => e.id === id);
const quem = (x) => !x || x === 'sto' ? 'STO' : x === 'ti' ? 'T.I.' : x === 'suporte' ? 'Suporte' : D.liderancas.find((l) => l.id === x)?.nome || 'Head';
// recorrência: posição da ocorrência no mês do agente (qualquer erro)
const nMes = (o) => { const mes = o.data_auditoria.slice(0, 7); return D.ocorr.filter((x) => x.agente_id === o.agente_id && x.data_auditoria.slice(0, 7) === mes && (x.data_auditoria < o.data_auditoria || (x.data_auditoria === o.data_auditoria && x.criado_em <= o.criado_em))).length; };
const CRIA = ['admin', 'suporte', 'diretoria', 'lider'];
const podeEditar = (ctx, o) => ['admin', 'suporte', 'diretoria'].includes(ctx.perfil.perfil) || (ctx.perfil.perfil === 'lider' && o.criado_por === ctx.perfil.id);
const brl0 = (v) => 'R$ ' + (+v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
// atraso (origem ponto): suporte aplica; head aplica a advertência da equipe dele
const podeConfirmar = (ctx, o) => ctx.perfil.perfil === 'admin' || (ctx.perfil.perfil === 'lider' && o.aplicacao_responsavel === ctx.perfil.lideranca_id) || (ctx.perfil.perfil === 'suporte' && o.origem === 'ponto');

export async function paginaQualidade(ctx) {
  try { await carregar(); } catch (e) { return `<div class="card">Não foi possível carregar a qualidade: ${esc(e.message)}</div>`; }
  const admin = ctx.perfil.perfil === 'admin';
  const meuEq = ctx.perfil.perfil === 'lider' ? D.liderancas.find((l) => l.id === ctx.perfil.lideranca_id)?.equipe_id : null;
  if (meuEq) UI.team = meuEq;
  const mes = today().slice(0, 7);
  let body = '';
  if (UI.tab === 'oc') {
    const pri = (o) => ({ 'Aguardando decisão': 0, 'Aguardando aplicação': 1 }[ocSt(o)] ?? 2);
    if (!UI.team) {
      body = `<div class="grid g2">${D.equipes.map((e) => {
        const os = D.ocorr.filter((o) => AG(o.agente_id)?.eq === e.id), om = os.filter((o) => o.data_auditoria.slice(0, 7) === mes);
        const dec = os.filter((o) => ocSt(o) === 'Aguardando decisão').length, ap = os.filter((o) => ocSt(o) === 'Aguardando aplicação').length;
        const adv = om.filter((o) => /Advertência/.test(o.providencia || '')).length;
        return `<button class="tp ${dec || ap ? 'al' : ''}" data-qteam="${e.id}"><div class="tph"><b>${esc(e.nome)}</b><span>${esc(MES[+mes.slice(5) - 1])}</span></div><div class="tpn"><div class="${dec ? 'r' : ''}"><b>${dec}</b><span>aguardando decisão</span></div><div class="${ap ? 'y' : ''}"><b>${ap}</b><span>aguardando aplicação</span></div><div><b>${om.length}</b><span>ocorrências no mês</span></div></div><div class="tpf">${adv} advertência${adv !== 1 ? 's' : ''} no mês<span>Abrir painel</span></div></button>`;
      }).join('')}</div>`;
    } else {
      const os = D.ocorr.filter((o) => AG(o.agente_id)?.eq === UI.team); const g = {}; os.forEach((o) => (g[o.agente_id] ??= []).push(o));
      const blocks = Object.entries(g).map(([ag, l]) => ({ ag, l: l.sort((a, b) => pri(a) - pri(b) || b.data_auditoria.localeCompare(a.data_auditoria)), d: l.filter((o) => ocSt(o) === 'Aguardando decisão').length, p: l.filter((o) => ocSt(o) === 'Aguardando aplicação').length }))
        .sort((a, b) => b.d - a.d || b.p - a.p || b.l[0].data_auditoria.localeCompare(a.l[0].data_auditoria));
      const card = (o) => {
        const er = ER(o.erro_id), n = nMes(o), st = ocSt(o);
        return `<div class="fbc ${st === 'Aguardando decisão' ? 'venc' : st === 'Aguardando aplicação' ? 'pend' : ''}" style="cursor:default"><div class="fbh"><div><b>${esc(titulo(o))}</b><small>${adm(o) ? `Administrativa · ${fdy(o.data_auditoria)}` : `${esc(cap(er?.categoria))} · auditoria ${fdy(o.data_auditoria)}${o.cliente ? ' · cliente ' + esc(o.cliente) : ''}`}</small></div>${adm(o) ? '<span class="tag ln">Administrativa</span>' : er ? gtag(er.gravidade) : ''}</div>
        <div class="fs"><div class="lbl">Providência</div><p class="c2">${o.origem === 'ponto' && /^(\d+)º atraso/.test(o.descricao || '') ? `${o.descricao.match(/^(\d+)º/)[1]}º atraso no mês (justificados não contam)` : `${n}ª ocorrência do mês`}${adm(o) ? '' : ` · sugestão: ${esc(sugerir(er, n))}`}${o.providencia ? ` · decidida: <b>${esc(o.providencia)}</b>` : ''}${+o.desconto ? ` · multa de ${brl0(o.desconto)}` : ''}</p></div>
        <div class="fbf"><span>${octag(st)}</span><span style="display:flex;gap:6px">${st === 'Aguardando aplicação' && podeConfirmar(ctx, o) ? `<button class="btn s p" data-oca="${o.id}">Confirmar aplicação</button>` : ''}<button class="btn s" data-oc="${o.id}">Abrir</button></span></div></div>`;
      };
      body = `${meuEq ? '' : `<div style="margin-bottom:14px"><button class="btn s" data-qteam="">${ic('chev', 16)} Todas as equipes</button></div>`}<h2>${esc(EQ(UI.team)?.nome || '')}</h2>${blocks.map((b) => { const a = AG(b.ag); return `<details class="agb ${b.d ? 'venc' : b.p ? 'pend' : ''}" data-qab="${b.ag}" ${UI.open[b.ag] ? 'open' : ''}><summary><span class="av">${esc(ini(a?.nome || '?'))}</span><b>${esc(a?.nome || '')}</b>${a?.papel === 'closer' ? ' <span class="tag ln">closer</span>' : ''}<span class="agc">${b.d ? `<span class="tag co">${b.d} a decidir</span>` : ''}${b.p ? `<span class="tag ln">${b.p} a aplicar</span>` : ''}<span class="tag">${b.l.length} ocorrência${b.l.length > 1 ? 's' : ''}</span></span><span class="sp"></span><span class="sm mut">última em ${fdy(b.l.map((o) => o.data_auditoria).sort().pop())}</span></summary><div class="fbg">${b.l.map(card).join('')}</div></details>`; }).join('') || '<div class="card"><div class="empty">Nenhuma ocorrência nesta equipe.</div></div>'}`;
    }
  } else if (UI.tab === 'cat') {
    body = `<div class="card"><div class="scroll"><table class="t stack"><thead><tr><th>#</th><th>Categoria</th><th>Erro</th><th>Gravidade</th></tr></thead><tbody>${D.erros.map((e) => `<tr><td>${e.id}</td><td>${esc(cap(e.categoria))}</td><td><b>${esc(e.curto)}</b><div class="sm mut">${esc(e.texto)}</div></td><td>${gtag(e.gravidade)}</td></tr>`).join('') || '<tr><td colspan="4" class="sr">Catálogo vazio.</td></tr>'}</tbody></table></div></div>`;
  } else {
    body = `<div class="card"><p class="sm">A recorrência é contada por agente, somando <b>qualquer erro</b> no mês. No mês seguinte o contador volta a zero. A sugestão usa a coluna da gravidade do erro atual, na posição do contador. A providência só vale depois de decidida e da aplicação confirmada.</p>
    <div class="scroll"><table class="t"><thead><tr><th>Gravidade</th><th>1ª</th><th>2ª</th><th>3ª</th><th>4ª</th><th class="n">Valor da multa</th></tr></thead><tbody>${Object.entries(MATRIZ).map(([g, m]) => `<tr><td>${gtag(g)}</td>${[0, 1, 2, 3].map((i) => `<td class="sm">${m.passos[i] ? esc(m.passos[i]) : '<span class="mut">' + esc(m.passos[m.passos.length - 1]) + '</span>'}</td>`).join('')}<td class="n">R$ ${m.v}</td></tr>`).join('')}</tbody></table></div>
    <p class="sm mut" style="margin-top:10px">* Demissão: somente para o erro "Nome ou localização real".</p></div>`;
  }
  return `<div class="top"><div><h1>Qualidade e auditorias</h1><div class="sub">Ocorrências técnicas (erros nas ligações, com sugestão da matriz) e administrativas (atraso, falta, conduta e outros motivos). Multas viram desconto no salário do mês.</div></div><div class="ctrls">${CRIA.includes(ctx.perfil.perfil) ? '<button class="btn p" id="novaoc">Nova ocorrência</button>' : ''}</div></div>
  <div class="tabs" id="tq">${[['oc', 'Ocorrências'], ['cat', 'Catálogo de erros'], ['mat', 'Matriz de recorrência']].map(([k, n]) => `<button data-v="${k}" class="${UI.tab === k ? 'on' : ''}">${n}</button>`).join('')}</div>${body}`;
}

const arquivosDe = (o) => [...new Set([o.audio_path, ...(o.audios || [])].filter(Boolean))];
const nomeArq = (p) => String(p).split('/').pop().replace(/^oc-[0-9a-f-]{36}-(\d+-)?/, '');

async function ver(ctx, o) {
  const er = ER(o.erro_id);
  // ligações e evidências: a antiga (audio_path) e as da lista (audios)
  let audio = '';
  const arqs = arquivosDe(o);
  if (arqs.length) {
    const { data } = await sb.storage.from('audios').createSignedUrls(arqs, 3600);
    audio = (data || []).filter((x) => x.signedUrl).map((x, i) => `<div class="ocarq"><small class="mut">${arqs.length > 1 ? `Ligação ${i + 1} · ` : ''}${esc(nomeArq(x.path))}</small>${/\.(wav|mp3|mp2|ogg|m4a|webm|aac|opus)$/i.test(x.path) ? `<audio controls preload="none" src="${x.signedUrl}" style="width:100%"></audio>` : `<a href="${x.signedUrl}" target="_blank" rel="noopener">Abrir evidência</a>`}</div>`).join('');
  }
  modal(`<h2>${esc(AG(o.agente_id)?.nome || '')} · ${esc(titulo(o))}</h2><dl class="meta"><dt>Tipo</dt><dd>${adm(o) ? 'Administrativa' : 'Erro técnico na ligação'}</dd>${adm(o) ? `<dt>Data do ocorrido</dt><dd>${fdy(o.data_auditoria)}</dd>` : `<dt>Gravidade</dt><dd>${er ? gtag(er.gravidade) : '—'}</dd><dt>Ligação</dt><dd>${o.data_ligacao ? fdy(o.data_ligacao) : '—'}</dd><dt>Auditoria</dt><dd>${fdy(o.data_auditoria)}</dd>`}${o.cliente ? `<dt>Cliente</dt><dd>${esc(o.cliente)}</dd>` : ''}<dt>Providência</dt><dd>${esc(o.providencia || 'A decidir')}${+o.desconto ? ` · multa de ${brl0(o.desconto)} descontada no salário` : ''}</dd><dt>Aplicação</dt><dd>${esc(quem(o.aplicacao_responsavel))}${o.aplicada_em ? ' · confirmada em ' + fdt(o.aplicada_em) : ''}</dd></dl>${o.descricao ? `<div class="quote" style="white-space:pre-line;margin-top:14px">${esc(o.descricao)}</div>` : ''}${o.observacao ? `<p class="sm" style="margin-top:10px">${esc(o.observacao)}</p>` : ''}${audio}
  <div class="foot">${podeEditar(ctx, o) ? `<button class="btn" data-ocdel="${o.id}" style="margin-right:auto;color:#C8381C">Excluir</button><button class="btn" data-ocedit="${o.id}">Editar</button>` : ''}<button class="btn" data-close>Fechar</button></div>`, true);
}

function form(ctx, render, o, tipoIni) {
  const v = o || { tipo: tipoIni || 'tecnica', agente_id: '', cliente: '', data_ligacao: '', data_auditoria: today(), erro_id: '', motivo: '', descricao: '', observacao: '', providencia: '', aplicacao_responsavel: 'sto' };
  const cats = [...new Set(D.erros.map((e) => e.categoria))], outro = v.motivo && !MOTIVOS.includes(v.motivo);
  modal(`<h2>${o ? 'Ocorrência' : 'Nova ocorrência'}</h2><form class="form" id="foc">
  <div class="otp" id="otipo" role="radiogroup" aria-label="Tipo de ocorrência">${[['tecnica', 'Erro técnico na ligação', 'Auditoria de ligação, com o catálogo de erros e a matriz'], ['administrativa', 'Administrativa ou disciplinar', 'Atraso, falta, conduta, regra interna e outros motivos']].map(([k, n, d]) => `<button type="button" role="radio" data-ot="${k}" aria-checked="${(v.tipo || 'tecnica') === k}" class="${(v.tipo || 'tecnica') === k ? 'on' : ''}"><b>${n}</b><span>${d}</span></button>`).join('')}</div>
  <div class="fr"><label class="f">Agente ou closer<select id="oag" required><option value="">Escolher</option>${[['agente', 'Agentes'], ['closer', 'Closers']].map(([pp, rot]) => { const l = D.agentes.filter((a) => a.papel === pp && (a.ativo || a.id === v.agente_id) && (ctx.perfil.perfil !== 'lider' || a.eq === D.liderancas.find((x) => x.id === ctx.perfil.lideranca_id)?.equipe_id)); return l.length ? `<optgroup label="${rot}">${l.map((a) => `<option value="${a.id}" ${v.agente_id === a.id ? 'selected' : ''}>${esc(a.nome)} · ${esc(EQ(a.eq)?.nome || a.rotulo || '')}</option>`).join('')}</optgroup>` : ''; }).join('')}</select></label>
  <label class="f"><span id="oaudl">Data da auditoria</span><input type="date" id="oaud" value="${v.data_auditoria}" required></label></div>
  <div class="ot-tec"><div class="fr"><label class="f">Data da ligação<input type="date" id="olig" value="${v.data_ligacao || ''}"></label><label class="f">Cliente (se houver)<input type="text" id="ocli" value="${esc(v.cliente || '')}"></label></div>
  <label class="f">Erro<select id="oerr"><option value="">Escolher no catálogo</option>${cats.map((c) => `<optgroup label="${esc(c)}">${D.erros.filter((e) => e.categoria === c).map((e) => `<option value="${e.id}" ${+v.erro_id === e.id ? 'selected' : ''}>${esc(e.curto)} · ${e.gravidade}</option>`).join('')}</optgroup>`).join('')}</select></label></div>
  <div class="ot-adm"><div class="fr"><label class="f">Motivo<select id="omot"><option value="">Escolher</option>${MOTIVOS.map((m) => `<option ${v.motivo === m || (m === 'Outro' && outro) ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
  <label class="f" id="omotow">Qual motivo<input id="omoto" maxlength="80" value="${outro ? esc(v.motivo) : ''}" placeholder="Descreva em poucas palavras"></label></div></div>
  <div id="osug" class="note"></div>
  <label class="f"><span id="odescl">Descrição / trecho da ligação</span><textarea id="odesc" rows="5">${esc(v.descricao || '')}</textarea></label>
  <label class="f">Observações<textarea id="oobs" rows="2">${esc(v.observacao || '')}</textarea></label>
  <div class="fr"><label class="f">Providência decidida<select id="oprov"><option value="">Ainda não decidida</option>${PROV.map((p) => `<option ${v.providencia === p ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
  <label class="f">Quem aplica e confirma<select id="oatr"><option value="sto">STO</option>${D.liderancas.filter((l) => l.ativo).map((l) => `<option value="${l.id}" ${v.aplicacao_responsavel === l.id ? 'selected' : ''}>${esc(l.nome)}</option>`).join('')}</select></label></div>
  <label class="f" id="odw">Valor da multa (R$)<input id="odes" inputmode="decimal" value="${v.desconto != null ? String(v.desconto).replace('.', ',') : ''}" placeholder="0,00"><small class="mut">É descontado do salário do mês da ocorrência e sai na folha.</small></label>
  ${ctx.perfil.perfil === 'admin' ? `<div class="f fcol"><span>Ligações ou evidências</span>
    ${o && arquivosDe(o).length ? `<div id="ojaarq">${arquivosDe(o).map((pth) => `<div class="ocfi" data-ocja="${esc(pth)}"><span>${esc(nomeArq(pth))}</span><button type="button" class="clx" data-octira title="Tirar este arquivo">×</button></div>`).join('')}</div>` : ''}
    <div id="onovos"></div>
    <label class="btn s" style="align-self:flex-start;cursor:pointer">+ Adicionar ligação<input type="file" id="oevi" multiple hidden></label>
    <small class="mut">Pode escolher vários arquivos de uma vez ou adicionar um de cada vez.</small></div>` : ''}
  <div class="err" id="oerr2"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`, true);
  let tipo = v.tipo || 'tecnica';
  const temMulta = () => /multa/i.test($('#oprov').value);
  const sug = () => {
    const ag = $('#oag').value, aud = $('#oaud').value, a = adm({ tipo });
    if (ag && !o && !$('#oatr').dataset.touched) { const l = D.liderancas.find((x) => x.equipe_id === AG(ag)?.eq); if (l) $('#oatr').value = l.id; }
    $('#odw').style.display = temMulta() || $('#odes').dataset.touched || +String($('#odes').value).replace(',', '.') ? '' : 'none';
    $('#omotow').style.display = $('#omot').value === 'Outro' ? '' : 'none';
    const cnt = ag ? D.ocorr.filter((x) => x.agente_id === ag && x.data_auditoria.slice(0, 7) === aud.slice(0, 7) && x.id !== o?.id && x.data_auditoria <= aud).length + 1 : 0;
    if (a) { $('#osug').innerHTML = ag ? `Esta é a ${cnt}ª ocorrência de ${esc(AG(ag).nome)} no mês (somando técnicas e administrativas).${temMulta() ? ' Informe o valor da multa: ele entra como desconto no salário.' : ''}` : 'Escolha o agente e o motivo.'; return; }
    const er = ER(+$('#oerr').value);
    if (!ag || !er) { $('#osug').innerHTML = 'Escolha agente e erro para ver a gravidade e a sugestão da matriz.'; return; }
    if (temMulta() && !$('#odes').value && !$('#odes').dataset.touched && MATRIZ[er.gravidade]) $('#odes').value = MATRIZ[er.gravidade].v;   // só sugere enquanto ninguém mexeu no valor
    $('#osug').innerHTML = `<b>${esc(cap(er.categoria))} · ${er.gravidade}</b>. Esta é a ${cnt}ª ocorrência de ${esc(AG(ag).nome)} no mês. Sugestão da matriz: <b>${esc(sugerir(er, cnt))}</b>. Decida abaixo.`;
  };
  const ajTipo = () => {
    const a = tipo === 'administrativa';
    document.querySelectorAll('#otipo [data-ot]').forEach((b) => { const on = b.dataset.ot === tipo; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    document.querySelector('.ot-tec').style.display = a ? 'none' : ''; document.querySelector('.ot-adm').style.display = a ? '' : 'none';
    $('#oerr').required = !a; $('#omot').required = a;
    $('#oaudl').textContent = a ? 'Data do ocorrido' : 'Data da auditoria';
    $('#odescl').textContent = a ? 'O que aconteceu' : 'Descrição / trecho da ligação';
    sug();
  };
  document.querySelectorAll('#otipo [data-ot]').forEach((b) => b.addEventListener('click', () => { tipo = b.dataset.ot; ajTipo(); }));
  ['#oag', '#oerr', '#oaud', '#oprov', '#omot', '#odes'].forEach((s2) => $(s2).addEventListener('change', sug)); $('#oatr').addEventListener('change', (e) => (e.target.dataset.touched = 1)); ['input', 'focus', 'keydown'].forEach((ev) => $('#odes').addEventListener(ev, (e) => (e.target.dataset.touched = 1)));   // mexeu no valor: o sistema não preenche mais sozinho ajTipo();
  // arquivos: novos (antes de salvar) e os já salvos que a pessoa tirou
  const NOVOS = [], TIRAR = new Set();
  const desenharNovos = () => { const box = $('#onovos'); if (box) box.innerHTML = NOVOS.map((f, i) => `<div class="ocfi novo"><span>${esc(f.name)}</span><small class="mut">novo</small><button type="button" class="clx" data-ocnovo="${i}" title="Tirar">×</button></div>`).join(''); };
  $('#oevi')?.addEventListener('change', (e) => { NOVOS.push(...e.target.files); e.target.value = ''; desenharNovos(); });
  $('#foc').addEventListener('click', (e) => {
    const n = e.target.closest('[data-ocnovo]'); if (n) { NOVOS.splice(+n.dataset.ocnovo, 1); return desenharNovos(); }
    const j = e.target.closest('[data-octira]'); if (j) { const row = j.closest('[data-ocja]'); TIRAR.add(row.dataset.ocja); row.remove(); }
  });
  $('#foc').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const a = tipo === 'administrativa', mot = $('#omot').value === 'Outro' ? ($('#omoto').value.trim() || 'Outro') : $('#omot').value;
    const desconto = (() => { const t = $('#odes').value.trim(); if (!t) return null; const n = +t.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'); return isNaN(n) || n <= 0 ? null : Math.round(n * 100) / 100; })();
    if (temMulta() && !desconto) return ($('#oerr2').textContent = 'Informe o valor da multa.');
    const bt = ev.submitter || $('#foc .foot .btn.p'); if (bt.disabled) return; bt.disabled = true; bt.textContent = NOVOS.length ? `Enviando ${NOVOS.length === 1 ? 'a ligação' : NOVOS.length + ' ligações'}…` : 'Salvando…';
    const solta = () => { bt.disabled = false; bt.textContent = 'Salvar'; };
    const x = { tipo, agente_id: $('#oag').value, data_auditoria: $('#oaud').value, descricao: $('#odesc').value, observacao: $('#oobs').value, providencia: $('#oprov').value || null, aplicacao_responsavel: $('#oatr').value, desconto,
      cliente: a ? null : $('#ocli').value.trim() || null, data_ligacao: a ? null : $('#olig').value || null, erro_id: a ? null : +$('#oerr').value, motivo: a ? mot : null };
    if (o && o.providencia !== x.providencia) { x.aplicada_em = null; x.aplicada_por = null; }
    const r = o ? await sb.from('ocorrencias').update(x).eq('id', o.id).select('id').single() : await sb.from('ocorrencias').insert({ ...x, criado_por: ctx.perfil.id }).select('id').single();
    if (r.error) { solta(); return ($('#oerr2').textContent = r.error.message); }
    // arquivos: mantém os que ficaram, sobe os novos e apaga os que foram tirados
    if (NOVOS.length || TIRAR.size) {
      const ficam = o ? arquivosDe(o).filter((pth) => !TIRAR.has(pth)) : [], falhas = [];
      const base = Date.now();
      for (const [i, fa] of NOVOS.entries()) {
        const path = `${x.agente_id}/oc-${r.data.id}-${base + i}-${fa.name.replace(/[^\w.\-]+/g, '_')}`;
        const up = await sb.storage.from('audios').upload(path, fa, { upsert: true });
        if (up.error) falhas.push(fa.name); else ficam.push(path);
      }
      await sb.from('ocorrencias').update({ audios: ficam, audio_path: null }).eq('id', r.data.id);
      if (TIRAR.size) await sb.storage.from('audios').remove([...TIRAR]);
      if (falhas.length) toast(`Ocorrência salva, mas ${falhas.length === 1 ? 'este arquivo não subiu' : 'estes arquivos não subiram'}: ${falhas.join(', ')}. Abra a ocorrência e adicione de novo.`);
      var anexos = NOVOS.length - falhas.length;
    }
    closeM(); UI.open[x.agente_id] = true; if (ctx.rota === 'qualidade') UI.team = AG(x.agente_id)?.eq || UI.team; await render(); if (!(typeof anexos === 'number' && NOVOS.length > anexos)) toast(typeof anexos === 'number' && anexos ? `Ocorrência salva com ${anexos === 1 ? '1 ligação nova' : anexos + ' ligações novas'}.` : 'Ocorrência salva.');
  });
}

function excluirOc(ctx, render, o) {
  if (!o) return;
  modal(`<h2>Excluir ocorrência?</h2><p>A ocorrência de <b>${esc(AG(o.agente_id)?.nome || '')}</b> (${esc(titulo(o))}) será excluída. Se gerou multa, o desconto sai da folha. Não dá para desfazer.</p><div class="foot"><button class="btn" data-close>Cancelar</button><button class="btn d" id="okocdel">Excluir</button></div>`);
  $('#okocdel').onclick = async () => {
    const { error } = await sb.from('ocorrencias').delete().eq('id', o.id); closeM();
    if (error) return toast(error.message);
    if (arquivosDe(o).length) sb.storage.from('audios').remove(arquivosDe(o));
    toast('Ocorrência excluída.'); render();
  };
}

export async function acoesQualidade(e, ctx, render) {
  if (ctx.rota !== 'qualidade' || !D) return;
  const t = e.target;
  const sm = t.closest('summary'); if (sm) { const d = sm.closest('details'); setTimeout(() => { if (d.dataset.qab) UI.open[d.dataset.qab] = d.open; }, 0); return; }
  const b = t.closest('button'); if (!b) return;
  if (b.closest('#tq') && b.dataset.v) { UI.tab = b.dataset.v; return render(); }
  if (b.matches('[data-qteam]')) { UI.team = b.dataset.qteam || null; return render(); }
  if (b.id === 'novaoc') return form(ctx, render, null);
  if (b.dataset.oc) return ver(ctx, D.ocorr.find((x) => x.id === b.dataset.oc));
  if (b.dataset.ocdel) return excluirOc(ctx, render, D.ocorr.find((x) => x.id === b.dataset.ocdel));
  if (b.dataset.ocedit) { closeM(); return form(ctx, render, D.ocorr.find((x) => x.id === b.dataset.ocedit)); }
  if (b.dataset.oca) {
    const o = D.ocorr.find((x) => x.id === b.dataset.oca);
    modal(`<h2>Confirmar aplicação</h2><p>Confirmar a aplicação de <b>${esc(o.providencia)}</b> de ${esc(AG(o.agente_id)?.nome || '')}.</p><div class="foot"><button class="btn" data-close>Cancelar</button><button class="btn p" id="okoa">Confirmar</button></div>`);
    $('#okoa').onclick = async () => { const { error } = await sb.from('ocorrencias').update({ aplicada_em: new Date().toISOString(), aplicada_por: ctx.perfil.id }).eq('id', o.id); closeM(); if (error) return toast(error.message); render(); toast('Aplicação confirmada.'); };
  }
}

/* usado pela ficha do agente */
export async function novaOcorrenciaDe(ctx, render, agenteId) {
  await carregar();
  form(ctx, render, null);
  $('#oag').value = agenteId; $('#oag').dispatchEvent(new Event('change'));
}
export async function verOcorrencia(ctx, render, id) {
  await carregar();
  const o = D.ocorr.find((x) => x.id === id); if (!o) return;
  await ver(ctx, o);
  document.querySelector('[data-ocedit]')?.addEventListener('click', (ev) => { ev.stopPropagation(); closeM(); form(ctx, render, o); });
  document.querySelector('[data-ocdel]')?.addEventListener('click', (ev) => { ev.stopPropagation(); excluirOc(ctx, render, o); });
}
