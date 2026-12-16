/* Funcionários: cadastro, formulário de admissão por link, setores, salário inicial, férias e o resumo do suporte
   (aniversariantes, tempo de casa, férias e calendário).
   Suporte vê e edita tudo; diretoria vê todos; head vê a própria equipe. Head e diretoria editam o salário inicial. */
import { curta, lerData, mascaraData } from '../datas.js';
import { sb } from '../sb.js';
import { verConexao } from './conexao.js';
import { $, esc, fdy, today, toast, modal, closeM, ini, MES, pl, LOGO, lembrar, addD, dow } from '../ui.js';
import { regrasRemuneracao } from './financeiro.js';
import { resumoPontoSuporte } from './ponto.js';

const UI = lembrar('funcionarios', { aba: 'ativos', setor: '', busca: '', cal: null, fmes: null, grupo: '', fvis: 'cal' }, ['aba', 'setor', 'fmes', 'grupo', 'fvis']);
let F = [], FER = [], SET = [], EQS = [], AGS = [], CTS = [], LNK = [], GER = false, SAL = true, PF = '', MEQ = null;
/* o STO gerencia as fichas, mas não vê salário: a consulta dele nem traz a coluna */
const COLS_SEM_SALARIO = 'id, nome, nascimento, cpf, telefone, email, cep, logradouro, numero, complemento, bairro, cidade, uf, avatar, emergencia_nome, emergencia_telefone, emergencia_parentesco, setor_id, equipe_id, admissao, desligamento, status, origem, consentimento_em, obs, criado_em, atualizado_em, agente_id, codigo, cargo, perfil_id';

/* ---------- utilidades ---------- */
const so = (v) => String(v ?? '').replace(/\D/g, '');
export const fmtCpf = (v) => { const d = so(v); return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : (v || ''); };
/* datas em texto dd/mm/aa: aceitam colar em qualquer formato comum e digitar sem barras */
const DTA = 'inputmode="numeric" data-mask="data" placeholder="dd/mm/aa" maxlength="10" autocomplete="off"';
const fmtCep = (v) => { const d = so(v); return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : (v || ''); };
const fmtTel = (v) => { const d = so(v).slice(0, 11); if (d.length < 3) return d; if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`; if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`; return `(${d.slice(0, 2)}) ${d.slice(2, 3)} ${d.slice(3, 7)}-${d.slice(7)}`; };
/* CPF: só o formato (11 números); os dígitos verificadores não são conferidos */
export function cpfOk(v) { return so(v).length === 11; }
const CARGOS = ['Agente', 'Closer', 'Head', 'Suporte', 'STO', 'TI', 'Diretoria', 'Financeiro', 'Segurança', 'Outro'];
/* sugestão para fichas antigas sem cargo: ligado a agente → papel do agente */
const cargoPadrao = (f) => (f?.agente_id ? (AGS.find((a) => a.id === f.agente_id)?.papel === 'closer' ? 'Closer' : 'Agente') : '');
const anosEntre = (de, ate) => { const [y1, m1, d1] = de.split('-').map(Number), [y2, m2, d2] = ate.split('-').map(Number); return y2 - y1 - (m2 < m1 || (m2 === m1 && d2 < d1) ? 1 : 0); };
const addAnos = (iso, n) => { const [y, m, d] = iso.split('-'); return `${+y + n}-${m}-${m === '02' && d === '29' ? '28' : d}`; };
const diasEntre = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
const tempoCasa = (adm, hoje = today()) => {
  if (!adm) return '—'; const a = anosEntre(adm, hoje);
  const m = (() => { const [y1, m1, d1] = adm.split('-').map(Number), [y2, m2, d2] = hoje.split('-').map(Number); return ((y2 - y1) * 12 + m2 - m1 - (d2 < d1 ? 1 : 0)) % 12; })();
  return a < 0 ? 'a começar' : a ? `${pl(a, 'ano', 'anos')}${m ? ` e ${pl(m, 'mês', 'meses')}` : ''}` : m ? pl(m, 'mês', 'meses') : 'menos de 1 mês';
};
// lista: setor e equipe abreviados (Operacional · CLÃ MANDACARU → OP · CLÃ) e nome curto (dois primeiros nomes)
const SIGLA_SETOR = { OPERACIONAL: 'OP', OPERACAO: 'OP', SUPORTE: 'SUP', FINANCEIRO: 'FIN', DIRETORIA: 'DIR', ADMINISTRATIVO: 'ADM', RECRUTAMENTO: 'RH', 'RECURSOS HUMANOS': 'RH', TI: 'TI', 'T.I.': 'TI', STO: 'STO' };
const semAc = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
const siglaSetor = (id) => { const n = SET.find((s) => s.id === id)?.nome; return n ? SIGLA_SETOR[semAc(n)] || semAc(n).slice(0, 3) : '—'; };
const setorCurto = (id, eq) => siglaSetor(id) + (eq ? ' · ' + String(EQS.find((e) => e.id === eq)?.nome || '').trim().split(/\s+/)[0].toUpperCase() : '');
const nomeCurto = (n) => { const p = String(n || '').trim().split(/\s+/), out = [p[0]]; for (const w of p.slice(1)) { if (out.length === 2) break; if (!/^(da|de|do|das|dos|e)$/i.test(w)) out.push(w); } return out.filter(Boolean).join(' '); };
const nomeSetor = (id, eq) => (SET.find((s) => s.id === id)?.nome || 'Sem setor') + (eq ? ' · ' + (EQS.find((e) => e.id === eq)?.nome || '') : '');
const brl = (v) => v == null ? '—' : 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* férias pela CLT: 30 dias a cada 12 meses completos; o período vence 12 meses depois de completado */
export function calcFerias(f, L, hoje = today()) {
  if (!f.admissao || f.admissao > hoje) return null;
  const per = Math.max(0, anosEntre(f.admissao, hoje)), gozo = L.filter((x) => x.tipo === 'gozo');
  const aj = L.filter((x) => x.tipo === 'ajuste').reduce((s, x) => s + x.dias, 0), usados = gozo.reduce((s, x) => s + x.dias, 0);
  const saldo = per * 30 + aj - usados, prox = addAnos(f.admissao, per + 1);
  // proporcional do período em formação: 1/12 (2,5 dias) por mês desde o último aniversário de admissão; fração de 15 dias ou mais conta como mês (CLT)
  const ini = addAnos(f.admissao, per), [yi, mi, di] = ini.split('-').map(Number), [yh, mh, dh] = hoje.split('-').map(Number);
  let meses = (yh - yi) * 12 + (mh - mi), resto = dh - di; if (resto < 0) { meses--; resto += new Date(yh, mh - 1, 0).getDate(); }
  const avos = Math.min(12, Math.max(0, meses + (resto >= 15 ? 1 : 0))), prop = avos * 2.5;
  const agora = gozo.find((x) => x.inicio <= hoje && x.fim >= hoje);
  const proxGozo = gozo.filter((x) => x.inicio > hoje).sort((a, b) => (a.inicio < b.inicio ? -1 : 1))[0];
  let venc = null;
  if (saldo > 30) venc = { tipo: 'vencida', dias: saldo - 30 };
  else if (saldo > 0 && per >= 1 && diasEntre(hoje, prox) <= 60 && !(proxGozo && proxGozo.inicio < prox && proxGozo.dias >= saldo)) venc = { tipo: 'vence', dias: saldo, em: prox };
  return { per, saldo, prox, avos, prop, agora, proxGozo, venc };
}

/* ---------- campos pessoais (formulário de admissão e cadastro pelo suporte) ---------- */
const CAMPOS = ['nome', 'nascimento', 'cpf', 'telefone', 'email', 'cep', 'numero', 'logradouro', 'complemento', 'bairro', 'cidade', 'uf', 'avatar', 'emergencia_nome', 'emergencia_parentesco', 'emergencia_telefone'];
const cp = (id, rot, v, extra = '') => `<label class="f">${rot}<input name="${id}" value="${esc(v ?? '')}" ${extra}></label>`;
export function camposPessoais(f = {}, pub = false) {
  const r = pub ? 'required' : '';
  return `<fieldset class="fus"><legend>Dados pessoais</legend>
    ${cp('nome', 'Nome completo', f.nome, 'required maxlength="120" autocomplete="name"')}
    <div class="fr">${cp('nascimento', 'Nascimento', curta(f.nascimento), `${DTA} ${r}`)}${cp('cpf', 'CPF', fmtCpf(f.cpf), `inputmode="numeric" data-mask="cpf" placeholder="000.000.000-00" ${r}`)}</div>
    <div class="fr">${cp('telefone', 'Telefone', fmtTel(f.telefone), `type="tel" data-mask="tel" placeholder="(00) 0 0000-0000" autocomplete="tel" ${r}`)}${cp('email', 'E-mail', f.email, `type="email" autocomplete="email" maxlength="120" ${r}`)}</div></fieldset>
  <fieldset class="fus"><legend>Endereço</legend>
    <div class="fr">${cp('cep', 'CEP', fmtCep(f.cep), `inputmode="numeric" data-mask="cep" placeholder="00000-000" autocomplete="postal-code" ${r}`)}${cp('numero', 'Número', f.numero, `maxlength="20" ${r}`)}</div>
    ${cp('logradouro', 'Rua', f.logradouro, `maxlength="160" autocomplete="address-line1" ${r}`)}
    <div class="fr">${cp('complemento', 'Complemento', f.complemento, 'maxlength="80"')}${cp('bairro', 'Bairro', f.bairro, `maxlength="80" ${r}`)}</div>
    <div class="fr">${cp('cidade', 'Cidade', f.cidade, `maxlength="80" ${r}`)}${cp('uf', 'UF', f.uf, `maxlength="2" style="text-transform:uppercase" ${r}`)}</div></fieldset>
  <fieldset class="fus"><legend>No sistema</legend>${cp('avatar', 'Nome do avatar', f.avatar, 'maxlength="60" placeholder="Nome que aparece no discador"')}</fieldset>
  <fieldset class="fus"><legend>Contato de emergência</legend>
    <div class="fr">${cp('emergencia_nome', 'Nome', f.emergencia_nome, `maxlength="120" ${r}`)}${cp('emergencia_parentesco', 'Parentesco', f.emergencia_parentesco, 'maxlength="40" placeholder="Mãe, cônjuge…"')}</div>
    ${cp('emergencia_telefone', 'Telefone', fmtTel(f.emergencia_telefone), `type="tel" data-mask="tel" placeholder="(00) 0 0000-0000" ${r}`)}</fieldset>`;
}
export function lerCampos(form) {
  const o = Object.fromEntries(CAMPOS.map((k) => [k, form.querySelector(`[name=${k}]`)?.value.trim() || null]));
  o.nascimento = lerData(o.nascimento); o.cpf = so(o.cpf) || null; o.cep = so(o.cep) || null; o.telefone = so(o.telefone) || null; o.emergencia_telefone = so(o.emergencia_telefone) || null; o.uf = o.uf ? o.uf.toUpperCase() : null;
  return o;
}
export function checarCampos(o) {
  if (!o.nome || o.nome.length < 2) return 'Informe o nome completo.';
  if (o.nascimento === undefined) return 'Confira a data de nascimento (dd/mm/aa).';
  if (o.cpf && !cpfOk(o.cpf)) return 'CPF incompleto: precisa ter 11 números.';
  if (o.nascimento && (o.nascimento > today() || o.nascimento < '1930-01-01')) return 'Confira a data de nascimento.';
  if (o.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(o.email)) return 'Confira o e-mail.';
  return '';
}
/* máscaras e busca do endereço pelo CEP (ViaCEP) */
export function ativarMascaras() {
  if (window.__mascaras) return; window.__mascaras = true;
  // colar: datas em qualquer formato comum viram dd/mm/aa; CPF, telefone e CEP colados com ou sem pontuação
  document.addEventListener('paste', (e) => {
    const i = e.target, m = i?.dataset?.mask; if (!m) return;
    const t = (e.clipboardData || window.clipboardData)?.getData('text') || ''; if (!t.trim()) return;
    e.preventDefault();
    i.value = m === 'data' ? (lerData(t) ? curta(lerData(t)) : t.trim()) : t.trim();
    i.dispatchEvent(new Event('input', { bubbles: true }));
  });
  document.addEventListener('input', async (e) => {
    const i = e.target; const m = i?.dataset?.mask; if (!m) return;
    if (m === 'cpf') { const d = so(i.value).slice(0, 11); i.value = d.length > 9 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : d.length > 6 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}` : d.length > 3 ? `${d.slice(0, 3)}.${d.slice(3)}` : d; i.setCustomValidity(d.length === 11 && !cpfOk(d) ? 'CPF inválido' : ''); }
    if (m === 'tel') i.value = fmtTel(i.value);
    if (m === 'data') {
      if (/^\d{4}-/.test(i.value) && lerData(i.value)) i.value = curta(lerData(i.value)); else i.value = mascaraData(i.value);
      i.setCustomValidity((i.value.length === 8 || i.value.length === 10) && !lerData(i.value) ? 'Data inválida' : '');
    }
    if (m === 'cep') {
      const d = so(i.value).slice(0, 8); i.value = d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
      if (d.length !== 8) return;
      try {
        const r = await (await fetch(`https://viacep.com.br/ws/${d}/json/`)).json(); if (r.erro) return;
        const fm = i.form, put = (k, v) => { const x = fm?.querySelector(`[name=${k}]`); if (x && v) x.value = v; };
        put('logradouro', r.logradouro); put('bairro', r.bairro); put('cidade', r.localidade); put('uf', r.uf);
        fm?.querySelector('[name=numero]')?.focus();
      } catch { /* sem internet ou CEP fora da base: preenche à mão */ }
    }
  });
}

/* ---------- formulário público de admissão (#admissao?t=…) ---------- */
const casca = (h) => `<div class="auth adm"><div class="ah">${LOGO(22, '')}<span>Admissão</span></div><div class="am">${h}</div><div class="af"><span>VORA Group · seus dados ficam visíveis só para o suporte e a gestão da sua área</span></div></div>`;
export async function telaAdmissao(token) {
  document.title = 'VORA · Admissão';
  const { data, error } = await sb.rpc('ver_admissao', { p_token: token });
  const l = data?.[0];
  if (error || !l) return casca('<div><h2>Link inválido</h2><p class="lead">Confira se copiou o link completo ou peça um novo ao suporte.</p></div>');
  if (!l.valido) return casca('<div><h2>Link expirado ou já usado</h2><p class="lead">Cada link vale uma vez, por 7 dias. Peça um novo ao suporte.</p></div>');
  return casca(`<form id="fadm" class="form"><div><h2>Formulário de admissão</h2><p class="lead">Preencha com seus dados. Leva uns 3 minutos.</p></div>
    ${camposPessoais({ nome: l.nome_previsto || '' }, true)}
    <label class="ckl"><input type="checkbox" id="admok" required> Autorizo a VORA Group a usar estes dados para a minha admissão e o meu cadastro de funcionário.</label>
    <div class="err" id="admerr"></div><button class="btn p">Enviar</button></form>`);
}
export function ligarAdmissao(token) {
  const fm = $('#fadm'); if (!fm) return;
  fm.addEventListener('submit', async (ev) => {
    ev.preventDefault(); const o = lerCampos(fm), err = checarCampos(o) || (!o.cpf ? 'Informe o CPF.' : '');
    if (err) return ($('#admerr').textContent = err);
    const bt = fm.querySelector('button.p'); bt.disabled = true; bt.textContent = 'Enviando…';
    const { error } = await sb.rpc('enviar_admissao', { p_token: token, p: { ...o, consentimento: $('#admok').checked } });
    if (error) { bt.disabled = false; bt.textContent = 'Enviar'; return ($('#admerr').textContent = error.message); }
    document.querySelector('.auth .am').innerHTML = `<div><h2>Recebido, ${esc(o.nome.split(' ')[0])}!</h2><p class="lead">Seus dados foram enviados ao suporte.${(await sb.auth.getSession()).data?.session ? '</p><p><a class="btn p" href="#">Continuar</a>' : ' Pode fechar esta página.'}</p></div>`;
  });
}

/* ---------- carregamento ---------- */
async function carregar(ctx) {
  if (ctx) { PF = ctx.perfil.perfil; GER = ['suporte', 'admin', 'financeiro'].includes(PF); SAL = true; MEQ = PF === 'lider' ? ctx.equipeLider || null : null; }
  const [f, fe, s, eq, ag, ct] = await Promise.all([
    sb.from('funcionarios').select(SAL ? '*' : COLS_SEM_SALARIO).order('nome'),
    sb.from('ferias').select('*').order('inicio', { ascending: false }),
    sb.from('setores').select('*').order('ordem').order('nome'),
    sb.from('equipes').select('id, nome').eq('ativo', true).order('ordem'),
    sb.from('agentes').select('id, nome, papel').eq('ativo', true).order('nome'),
    sb.rpc('contas_para_ficha'),
  ]);
  for (const r of [f, fe, s]) if (r.error) throw r.error;
  F = f.data; FER = fe.data; SET = s.data; EQS = eq.data || []; AGS = ag.data || []; CTS = ct.error ? [] : ct.data || [];
}
const lancDe = (id) => FER.filter((x) => x.funcionario_id === id);

/* ---------- página Funcionários ---------- */
export async function paginaFuncionarios(ctx) {
  try { await carregar(ctx); } catch (e) { return `<div class="card">Não foi possível carregar: ${esc(e.message)}</div>`; }
  const n = (st) => F.filter((f) => f.status === st).length;
  const q = UI.busca.toLowerCase();
  const lista = F.filter((f) => f.status === { ativos: 'ativo', pendentes: 'pendente', desligados: 'desligado' }[UI.aba])
    .filter((f) => !UI.setor || f.setor_id === UI.setor).filter((f) => !q || f.nome.toLowerCase().includes(q) || (f.avatar || '').toLowerCase().includes(q) || so(f.cpf).includes(so(q) || '§'));
  const hoje = today();
  const linha = (f) => {
    const fr = calcFerias(f, lancDe(f.id), hoje);
    const ferTxt = !fr ? '<span class="mut">—</span>' : fr.agora ? '<span class="tag co">de férias</span>' : `${fr.saldo} dias <span class="mut sm">+ ${String(fr.prop).replace('.', ',')} acumulando</span>${fr.venc ? ` <span class="tag ${fr.venc.tipo === 'vencida' ? 'co' : 'yl'}">${fr.venc.tipo === 'vencida' ? 'vencida' : 'vence ' + fdy(fr.venc.em).slice(0, 5)}</span>` : ''}`;
    return `<tr data-fu="${f.id}" class="clk"><td><div class="row" style="gap:10px"><span class="av sm">${esc(ini(f.nome))}</span><div><b title="${esc(f.nome)}">${esc(nomeCurto(f.nome))}</b>${f.codigo || f.avatar ? `<div class="sm mut">${[f.codigo, f.avatar].filter(Boolean).map(esc).join(' · ')}</div>` : ''}</div></div></td>
      <td title="${esc(nomeSetor(f.setor_id, f.equipe_id))}">${esc(setorCurto(f.setor_id, f.equipe_id))}</td><td>${f.admissao ? fdy(f.admissao) : '<span class="mut">a definir</span>'}</td>
      <td>${f.status === 'desligado' ? (f.desligamento ? 'saiu ' + fdy(f.desligamento) : '—') : tempoCasa(f.admissao, hoje)}</td>
      <td>${f.status === 'ativo' ? ferTxt : '<span class="mut">—</span>'}</td><td>${f.nascimento ? fdy(f.nascimento).slice(0, 5) : '—'}</td></tr>`;
  };
  return `<div class="top"><div><h1>Funcionários</h1><div class="sub">${GER ? (SAL ? 'Cadastro, admissão, setores, salário inicial e férias.' : 'Cadastro, admissão, setores e férias.') : PF === 'lider' ? 'Fichas de admissão da sua equipe.' : 'Todos os funcionários por setor.'}</div></div>
    ${GER ? '<div class="ctrls">' + (PF === 'suporte' ? '<button class="btn" id="furegras">Regras de remuneração</button>' : '') + '<button class="btn" id="fusetores">Setores</button><button class="btn" id="fulink">Link de admissão</button><button class="btn p" id="funovo">Cadastrar</button></div>' : ''}</div>
    <div class="tabs">${[['ativos', 'Ativos', n('ativo')], ['pendentes', 'Aguardando conferência', n('pendente')], ['desligados', 'Desligados', n('desligado')], ['ferias', 'Férias', 0]].map(([k, nm, c]) => `<button data-fua="${k}" class="${UI.aba === k ? 'on' : ''}">${nm}${c ? ` <span class="${k === 'pendentes' ? 'bd' : 'mut'}">${c}</span>` : ''}</button>`).join('')}</div>
    ${UI.aba === 'ferias' ? abaFerias() : `<div class="row mb" style="gap:8px;flex-wrap:wrap"><input id="fubusca" type="search" placeholder="Buscar por nome, avatar ou CPF" value="${esc(UI.busca)}" style="max-width:300px">
      <select id="fusetor" aria-label="Setor"><option value="">Todos os setores</option>${SET.map((s) => `<option value="${s.id}" ${UI.setor === s.id ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select></div>
    <div class="card" style="padding:0;overflow-x:auto">${lista.length ? `<table class="t fut"><thead><tr><th>Nome</th><th>Setor</th><th>Admissão</th><th>Tempo de casa</th><th>Férias</th><th>Aniversário</th></tr></thead><tbody>${lista.map(linha).join('')}</tbody></table>`
      : `<div class="empty" style="padding:28px">${UI.aba === 'pendentes' ? 'Nenhum formulário de admissão esperando conferência.' : F.length ? 'Ninguém aqui com esse filtro.' : 'Nenhum funcionário ainda. Cadastre direto em "Cadastrar" ou envie um "Link de admissão" para a pessoa preencher.'}</div>`}</div>`}`;
}

/* ---------- ficha ---------- */
/* ---------- mudança de setor com data ---------- */
const PERFIL_DO_CARGO = { Agente: 'agente', Closer: 'closer', Head: 'lider', Suporte: 'suporte', TI: 'ti', Financeiro: 'financeiro', Diretoria: 'diretoria', STO: 'admin' };
const NOME_PERFIL = { agente: 'Agente', closer: 'Closer', lider: 'Head', suporte: 'Suporte', ti: 'T.I.', financeiro: 'Financeiro', diretoria: 'Diretoria', admin: 'STO' };
async function movimentosDaFicha(f, render) {
  const box = document.getElementById('fumov'); if (!box) return;
  const { data } = await sb.from('funcionario_movimentos').select('*').eq('funcionario_id', f.id).neq('status', 'cancelada').order('data', { ascending: false });
  if (!data?.length || !document.getElementById('fumov')) return;
  box.innerHTML = `<div class="lsec" style="margin-top:12px">Mudanças de setor</div><div class="list">${data.map((m) => `<div class="li"><div class="tx sm"><b>${fdy(m.data)}</b> · ${esc(nomeSetor(m.setor_de, m.equipe_de))} → <b>${esc(nomeSetor(m.setor_para, m.equipe_para))}</b>${m.cargo_para ? ' · ' + esc(m.cargo_para) : ''}${m.perfil_para ? ' · acesso ' + esc(NOME_PERFIL[m.perfil_para] || m.perfil_para) : ''}${m.obs ? `<div class="mut">${esc(m.obs)}</div>` : ''}</div>
    ${m.status === 'agendada' ? `<span class="tag yl">agendada</span>${GER ? `<button class="btn s" data-mvcan="${m.id}">Cancelar</button>` : ''}` : '<span class="tag ok">aplicada</span>'}</div>`).join('')}</div>`;
  box.querySelectorAll('[data-mvcan]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Cancelar esta mudança de setor agendada?')) return;
    const { error } = await sb.from('funcionario_movimentos').update({ status: 'cancelada' }).eq('id', b.dataset.mvcan); if (error) return toast(error.message);
    toast('Mudança cancelada.'); movimentosDaFicha(f, render);
  }));
}
function formMudanca(f, render) {
  const ativos = SET.filter((s) => s.ativo), ag = AGS.find((a) => a.id === f.agente_id);
  modal(`<h2>Mudar de setor · ${esc(f.nome)}</h2><p class="sm mut" style="margin-top:0">Hoje: ${esc(nomeSetor(f.setor_id, f.equipe_id))}${f.cargo ? ' · ' + esc(f.cargo) : ''}. Até a véspera da data, tudo segue como está. No dia, a ficha muda de setor${ag ? ', a pessoa sai da produtividade e do ranking da equipe (as contas já fechadas continuam na equipe e a meta não muda)' : ''} e o acesso passa para o perfil novo.</p>
    <form class="form" id="fmud"><div class="fr"><label class="f">Vale a partir de<input id="fmd" required value="${curta(addD(today(), 1))}" ${DTA}></label>
    <label class="f">Novo setor<select id="fms" required><option value="">Escolha</option>${ativos.filter((x) => x.id !== f.setor_id || x.por_equipe).map((x) => `<option value="${x.id}">${esc(x.nome)}</option>`).join('')}</select></label></div>
    <div class="fr"><label class="f" id="fmew" style="display:none">Equipe<select id="fme"><option value="">Escolha</option>${EQS.map((e) => `<option value="${e.id}">${esc(e.nome)}</option>`).join('')}</select></label>
    <label class="f">Novo cargo<select id="fmc" required><option value="">Escolha</option>${CARGOS.map((c) => `<option>${c}</option>`).join('')}</select></label></div>
    <label class="f">Acesso ao sistema a partir da data<select id="fmp"><option value="">Automático pelo cargo</option>${Object.entries(NOME_PERFIL).filter(([k]) => k !== 'admin').map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select><span class="sm mut">O login continua o mesmo; muda só o que a pessoa vê. Vale também para quem entra com o login de agente.</span></label>
    <label class="f">Observação (opcional)<input id="fmo" maxlength="200"></label>
    <div class="err" id="fmerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Agendar mudança</button></div></form>`);
  const ajusta = () => { const st = SET.find((x) => x.id === $('#fms').value); $('#fmew').style.display = st?.por_equipe ? '' : 'none'; $('#fme').required = !!st?.por_equipe; };
  $('#fms').addEventListener('change', ajusta);
  $('#fmc').addEventListener('change', () => { const p = PERFIL_DO_CARGO[$('#fmc').value]; if (p && p !== 'admin') $('#fmp').value = p; });
  $('#fmud').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const err = $('#fmerr');
    const d = lerData($('#fmd').value); if (!d) return (err.textContent = 'Confira a data (dd/mm/aa).');
    const st = SET.find((x) => x.id === $('#fms').value);
    const reg = { funcionario_id: f.id, data: d, setor_de: f.setor_id, equipe_de: f.equipe_id, setor_para: $('#fms').value, equipe_para: st?.por_equipe ? $('#fme').value || null : null,
      cargo_para: $('#fmc').value || null, perfil_para: $('#fmp').value || null, obs: $('#fmo').value.trim() || null };
    const { error } = await sb.from('funcionario_movimentos').insert(reg); if (error) return (err.textContent = error.message);
    if (d <= today()) await sb.rpc('aplicar_movimentos');
    closeM(); toast(d <= today() ? 'Mudança de setor aplicada.' : `Mudança agendada para ${fdy(d)}.`); render();
  });
}

function verFicha(f, render) {
  const fr = f.status === 'ativo' ? calcFerias(f, lancDe(f.id)) : null, L = lancDe(f.id);
  const end = [f.logradouro && `${f.logradouro}${f.numero ? ', ' + f.numero : ''}`, f.complemento, f.bairro, f.cidade && `${f.cidade}${f.uf ? '/' + f.uf : ''}`, f.cep && 'CEP ' + fmtCep(f.cep)].filter(Boolean).join(' · ');
  const it = (r, v) => `<div><span class="sm mut">${r}</span><div>${v ? esc(v) : '<span class="mut">—</span>'}</div></div>`;
  const st = { ativo: ['Ativo', 'ok'], pendente: ['Aguardando conferência', 'yl'], desligado: ['Desligado', 'ln'] }[f.status];
  const ferias = !fr ? '' : `<div class="fuf"><div class="row" style="gap:10px;align-items:flex-end"><div><span class="sm mut">Saldo de férias</span><div class="fub">${fr.saldo} <small>dias</small></div></div><span class="sp"></span>
      ${GER ? '<button class="btn s" id="fufer">Registrar férias</button><button class="btn s" id="fuaj">Ajustar saldo</button>' : ''}</div>
    <div class="sm">Acumulando no período atual: <b>${String(fr.prop).replace('.', ',')} de 30 dias</b> (${fr.avos}/12 avos) · completa em ${fdy(fr.prox)}</div>
    <div class="fubar" title="${fr.avos}/12 avos"><i style="width:${Math.round(fr.avos / 12 * 100)}%"></i></div>
    <div class="sm mut">${pl(fr.per, 'período completo', 'períodos completos')}: o saldo acima é o que já pode tirar; o acumulado vira saldo ao completar 12 meses.</div>
    ${fr.agora ? `<div class="sm"><span class="tag co">de férias</span> até ${fdy(fr.agora.fim)}</div>` : fr.proxGozo ? `<div class="sm">Próximas férias: ${fdy(fr.proxGozo.inicio)} a ${fdy(fr.proxGozo.fim)}</div>` : ''}
    ${fr.venc ? `<div class="sm fuv">${fr.venc.tipo === 'vencida' ? `${pl(fr.venc.dias, 'dia', 'dias')} além de um período: confira se há férias vencidas (pagamento em dobro).` : `${pl(fr.venc.dias, 'dia vence', 'dias vencem')} em ${fdy(fr.venc.em)}. Agende antes para não pagar em dobro.`}</div>` : ''}
    ${L.length ? `<div class="list" style="margin-top:6px">${L.map((x) => `<div class="li"><div class="tx sm">${x.tipo === 'gozo' ? `<b>Férias</b> ${fdy(x.inicio)} a ${fdy(x.fim)} · ${x.dias} dias${x.status === 'programada' ? ' <span class="tag yl">programada</span>' : ''}` : `<b>Ajuste</b> ${x.dias > 0 ? '+' : ''}${x.dias} dias`}${x.obs ? ` · <span class="mut">${esc(x.obs)}</span>` : ''}</div>${GER ? `<button class="chx" data-fudel="${x.id}" title="Apagar lançamento" aria-label="Apagar lançamento">×</button>` : ''}</div>`).join('')}</div>` : ''}
    <div class="sm mut">Estimativa pela CLT: 2,5 dias por mês de casa (30 a cada 12 meses), menos os dias registrados. Faltas sem justificativa podem reduzir o direito. Use "Ajustar saldo" para saldo anterior ao sistema ou abono.</div></div>`;
  modal(`<div class="row" style="gap:12px"><span class="av">${esc(ini(f.nome))}</span><div><h2 style="margin:0">${esc(f.nome)}</h2><div class="sm mut">${esc(nomeSetor(f.setor_id, f.equipe_id))}${f.admissao ? ' · desde ' + fdy(f.admissao) + ' · ' + tempoCasa(f.admissao) : ''}</div></div><span class="sp"></span><span class="tag ${st[1]}">${st[0]}</span></div>
    ${SAL ? `<div class="fusal"><div><span class="sm mut">Salário inicial</span><div class="fub">${f.salario == null ? '<span class="mut" style="font-size:16px">não definido</span>' : brl(f.salario)}</div></div><span class="sp"></span><button class="btn s" id="fusalb">${f.salario == null ? 'Definir' : 'Editar'}</button></div>` : ''}
    ${f.status === 'pendente' && GER ? `<div class="fupend">Enviado pelo formulário em ${fdy(f.criado_em)}. Confira os dados, defina o setor e a data de admissão para ativar.<button class="btn p s" id="fuativar">Conferir e ativar</button></div>` : ''}
    <div class="fug">${it('Nascimento', f.nascimento && `${fdy(f.nascimento)} (${anosEntre(f.nascimento, today())} anos)`)}${it('CPF', f.cpf && fmtCpf(f.cpf))}${it('Telefone', f.telefone && fmtTel(f.telefone))}${it('E-mail', f.email)}${it('Cargo', f.cargo)}${it('Conta no sistema', f.perfil_id ? CTS.find((c) => c.id === f.perfil_id)?.nome || 'ligada' : '')}${it('Código', f.codigo)}${it('Avatar', f.avatar)}${it('Agente no sistema', AGS.find((a) => a.id === f.agente_id)?.nome)}
      ${it('Contato de emergência', [f.emergencia_nome, f.emergencia_parentesco && `(${f.emergencia_parentesco})`, f.emergencia_telefone && fmtTel(f.emergencia_telefone)].filter(Boolean).join(' '))}</div>
    <div class="fug1">${it('Endereço', end)}${f.obs ? it('Observações', f.obs) : ''}</div>
    ${ferias}
    ${['admin', 'diretoria', 'suporte'].includes(PF) ? '<div class="row" style="margin:10px 0"><button class="btn s" id="fucx">Ver forms de conexão</button></div>' : ''}
    <div id="fumov"></div>
    ${!GER && PF === 'lider' && f.status === 'ativo' && f.equipe_id && f.equipe_id === MEQ ? '<div class="foot"><button class="btn" id="fudesl">Registrar desligamento</button></div>' : ''}
    ${!GER ? '' : `<div class="foot">${f.status === 'ativo' ? '<button class="btn" id="fumud">Mudar de setor</button><button class="btn" id="fudesl">Registrar desligamento</button>' : f.status === 'desligado' ? '<button class="btn" id="fureat">Reativar</button>' : ''}<button class="btn dng" id="fuexc" title="Para cadastro feito por engano (duplicado). Quem saiu da empresa: use o desligamento.">Excluir cadastro</button><span class="sp"></span><button class="btn p" id="fuedt">Editar</button></div>`}`, true);
  $('#fuedt')?.addEventListener('click', () => formFuncionario(render, f));
  $('#fumud')?.addEventListener('click', () => formMudanca(f, render));
  $('#fucx')?.addEventListener('click', () => verConexao(f));
  movimentosDaFicha(f, render);
  $('#fusalb').onclick = () => formSalario(f, render);
  $('#fuativar')?.addEventListener('click', () => formFuncionario(render, f, true));
  $('#fufer')?.addEventListener('click', () => formFerias(f, render, fr));
  $('#fuaj')?.addEventListener('click', () => formAjuste(f, render));
  $('#fuexc')?.addEventListener('click', async () => { if (!confirm(`Excluir o cadastro de ${f.nome}?\nUse só para cadastro feito por engano (ex.: duplicado). As férias lançadas nesta ficha também saem. Não dá para desfazer.`)) return; await sb.from('admissao_links').update({ funcionario_id: null }).eq('funcionario_id', f.id); const { error } = await sb.from('funcionarios').delete().eq('id', f.id); if (error) return toast(error.message); closeM(); toast('Cadastro excluído.'); render(); });
  $('#fureat')?.addEventListener('click', async () => { const { error } = await sb.from('funcionarios').update({ status: 'ativo', desligamento: null }).eq('id', f.id); if (error) return toast(error.message); closeM(); toast(`${f.nome} reativado${f.agente_id ? ' (o agente também voltou a ficar ativo)' : ''}.`); render(); });
  $('#fudesl')?.addEventListener('click', () => {
    modal(`<h2>Desligamento de ${esc(f.nome)}</h2><form class="form" id="fdesl"><label class="f">Data do desligamento<input id="fdd" required value="${curta(today())}" ${DTA}></label>
      <label class="f">Observação<input id="fdo" maxlength="200" placeholder="Opcional"></label>${f.agente_id ? `<div class="note sm">O agente ${esc(AGS.find((x) => x.id === f.agente_id)?.nome || '')} também é inativado no cadastro, com os ramais encerrados nessa data.</div>` : ''}<div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Confirmar</button></div></form>`);
    $('#fdesl').addEventListener('submit', async (ev) => { ev.preventDefault();
      const obs = [f.obs, $('#fdo').value.trim() && `Desligamento: ${$('#fdo').value.trim()}`].filter(Boolean).join('\n') || null;
      const dd = lerData($('#fdd').value); if (!dd) return toast('Confira a data do desligamento (dd/mm/aa).');
      const { error } = GER ? await sb.from('funcionarios').update({ status: 'desligado', desligamento: dd, obs }).eq('id', f.id)
        : await sb.rpc('desligar_funcionario', { p_id: f.id, p_data: dd, p_obs: $('#fdo').value.trim() || null });
      if (error) return toast(error.message);
      closeM(); toast('Desligamento registrado.'); render(); });
  });
  document.querySelectorAll('[data-fudel]').forEach((b) => b.addEventListener('click', async () => { if (!confirm('Apagar este lançamento de férias?')) return; const { error } = await sb.from('ferias').delete().eq('id', b.dataset.fudel); if (error) return toast(error.message); FER = FER.filter((x) => x.id !== b.dataset.fudel); verFicha(f, render); render(); }));
}

function formFuncionario(render, f, ativar) {
  const ativos = SET.filter((s) => s.ativo || s.id === f?.setor_id);
  modal(`<h2>${!f ? 'Cadastrar funcionário' : ativar ? 'Conferir e ativar' : 'Editar cadastro'}</h2><form class="form" id="ffu">
    <fieldset class="fus"><legend>Vínculo</legend><div class="fr"><label class="f">Setor<select name="setor_id" required><option value="">Escolha</option>${ativos.map((s) => `<option value="${s.id}" ${f?.setor_id === s.id ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select></label>
      <label class="f" id="fueqw">Equipe<select name="equipe_id"><option value="">Escolha</option>${EQS.map((e) => `<option value="${e.id}" ${f?.equipe_id === e.id ? 'selected' : ''}>${esc(e.nome)}</option>`).join('')}</select></label>
      <label class="f">Cargo<select name="cargo" required><option value="">Escolha</option>${CARGOS.map((c) => `<option ${(f?.cargo || cargoPadrao(f)) === c ? 'selected' : ''}>${c}</option>`).join('')}</select><span class="sm mut">Define a sigla do código (AG, CLO, HD, SUP…)</span></label></div>
      <div class="fr"><label class="f">Data de admissão<input name="admissao" required value="${curta(f?.admissao)}" ${DTA}></label>
      ${SAL ? `<label class="f">Salário inicial (R$)<input type="number" name="salario" min="0" step="0.01" inputmode="decimal" value="${f?.salario ?? ''}" placeholder="0,00"></label>` : ''}</div>
      <label class="f">Agente no sistema<select name="agente_id"><option value="">Não é agente / não ligado</option>${AGS.filter((a) => a.id === f?.agente_id || !F.some((x) => x.agente_id === a.id)).map((a) => `<option value="${a.id}" ${f?.agente_id === a.id ? 'selected' : ''}>${esc(a.nome)}${a.papel === 'closer' ? ' (closer)' : ''}</option>`).join('')}</select><span class="sm mut">O sistema liga sozinho pelo nome ou avatar; escolha aqui só se não ligou ou ligou errado.</span></label>
      <label class="f" id="fuctw">Conta no sistema<select name="perfil_id"><option value="">Não tem conta / não ligada</option>${CTS.filter((c) => c.id === f?.perfil_id || !c.ligada_a || c.ligada_a === f?.id).map((c) => `<option value="${c.id}" ${f?.perfil_id === c.id ? 'selected' : ''}>${esc(c.nome)} (${esc(c.funcao)})</option>`).join('')}</select><span class="sm mut">Para quem já usa o sistema (STO, diretoria, financeiro, suporte, heads): liga a ficha à conta, e a pessoa aparece uma vez só, com o nome do sistema e o mesmo código.</span></label>
      <label class="f">Observações<textarea name="obs" rows="2" maxlength="600">${esc(f?.obs || '')}</textarea></label></fieldset>
    ${camposPessoais(f || {})}
    <div class="err" id="fferr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">${ativar ? 'Ativar' : 'Salvar'}</button></div></form>`, true);
  const porEq = () => !!SET.find((s) => s.id === $('#ffu').setor_id.value)?.por_equipe;
  const eqv = () => { $('#fueqw').style.display = porEq() ? '' : 'none'; $('#ffu').equipe_id.required = porEq(); }; eqv(); $('#ffu').setor_id.onchange = eqv;
  $('#ffu').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const fm = ev.target, o = lerCampos(fm), err = checarCampos(o); if (err) return ($('#fferr').textContent = err);
    o.equipe_id = porEq() ? fm.equipe_id.value || null : null; o.agente_id = fm.agente_id.value || null; o.perfil_id = o.agente_id ? null : fm.perfil_id.value || null; if (SAL) o.salario = fm.salario.value === '' ? null : +fm.salario.value;
    o.setor_id = fm.setor_id.value || null; o.cargo = fm.cargo.value || null; o.admissao = lerData(fm.admissao.value) ?? null;
    if (lerData(fm.admissao.value) === undefined) return ($('#fferr').textContent = 'Confira a data de admissão (dd/mm/aa).'); o.obs = fm.obs.value.trim() || null;
    if (!f || ativar) o.status = 'ativo';
    // cadastro novo parecido com um que já existe (mesmo nome, mesmo nome no sistema ou mesma data de nascimento com o mesmo primeiro nome)
    if (!f) {
      const N = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
      const igual = F.find((x) => (N(o.nome) && N(x.nome) === N(o.nome)) || (N(o.avatar) && N(x.avatar) === N(o.avatar))
        || (o.nascimento && x.nascimento === o.nascimento && N(x.nome).split(' ')[0] === N(o.nome).split(' ')[0]));
      if (igual && !confirm(`Funcionário já tem cadastro: ${igual.nome}${igual.avatar ? ' (' + igual.avatar + ')' : ''}${igual.status === 'desligado' ? ', desligado' : ''}.\nCadastrar novamente?`)) return;
    }
    const r = f ? await sb.from('funcionarios').update(o).eq('id', f.id) : await sb.from('funcionarios').insert({ ...o, origem: 'suporte' });
    if (r.error) return ($('#fferr').textContent = /duplicate|unique/i.test(r.error.message) ? 'Já existe um funcionário com este CPF.' : r.error.message);
    closeM(); toast(!f ? 'Funcionário cadastrado.' : ativar ? `${o.nome} ativado.` : 'Cadastro atualizado.'); if (ativar) UI.aba = 'ativos'; render();
  });
}

function formSalario(f, render) {
  modal(`<h2>Salário inicial · ${esc(f.nome)}</h2><form class="form" id="fsal"><label class="f">Valor (R$)<input type="number" id="fsalv" min="0" step="0.01" inputmode="decimal" value="${f.salario ?? ''}" placeholder="0,00"></label>
    <div class="err" id="fsalerr"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#fsal').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const v = $('#fsalv').value === '' ? null : +$('#fsalv').value;
    const { error } = await sb.rpc('definir_salario', { p_id: f.id, p_valor: v }); if (error) return ($('#fsalerr').textContent = error.message);
    closeM(); toast('Salário atualizado.'); render();
  });
}

function formFerias(f, render, fr) {
  modal(`<h2>Registrar férias · ${esc(f.nome)}</h2><form class="form" id="ffe"><div class="fr"><label class="f">Início<input id="ffi" required ${DTA}></label><label class="f">Fim<input id="fff" required ${DTA}></label></div>
    <div class="sm" id="ffn">Saldo atual: ${fr.saldo} dias.</div><label class="f">Observação<input id="ffo" maxlength="200" placeholder="Opcional"></label>
    <div class="sm mut">Pela CLT, as férias podem ser divididas em até 3 períodos: um de pelo menos 14 dias e os outros de pelo menos 5.</div>
    <div class="err" id="fferr2"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Registrar</button></div></form>`);
  const fi = () => lerData($('#ffi').value), ff = () => lerData($('#fff').value);
  const dias = () => (fi() && ff() ? diasEntre(fi(), ff()) + 1 : 0);
  const atual = () => { const d = dias(); $('#ffn').textContent = d > 0 ? `${d} dias corridos · saldo fica em ${fr.saldo - d} dias.` : `Saldo atual: ${fr.saldo} dias.`; };
  $('#ffi').oninput = atual; $('#fff').oninput = atual;
  $('#ffe').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const d = dias(); if (!fi() || !ff()) return ($('#fferr2').textContent = 'Confira as datas (dd/mm/aa).');
    if (d <= 0) return ($('#fferr2').textContent = 'O fim precisa ser depois do início.');
    if (d < 5) return ($('#fferr2').textContent = 'Pela CLT, nenhum período de férias pode ter menos de 5 dias.');
    if (d > fr.saldo && !confirm(`São ${d} dias e o saldo é ${fr.saldo}. Registrar mesmo assim?`)) return;
    if (!confirmaRepetida(f, fi(), ff())) return;
    const { error } = await sb.from('ferias').insert({ funcionario_id: f.id, tipo: 'gozo', inicio: fi(), fim: ff(), dias: d, obs: $('#ffo').value.trim() || null });
    if (error) return ($('#fferr2').textContent = error.message);
    closeM(); toast('Férias registradas.'); render();
  });
}
function formAjuste(f, render) {
  modal(`<h2>Ajustar saldo · ${esc(f.nome)}</h2><form class="form" id="ffa"><label class="f">Dias<input type="number" id="ffad" required step="1" placeholder="Ex.: 12 para somar, -10 para tirar"></label>
    <label class="f">Motivo<input id="ffam" required maxlength="200" placeholder="Saldo anterior ao sistema, abono de 10 dias…"></label>
    <div class="err" id="fferr3"></div><div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">Salvar</button></div></form>`);
  $('#ffa').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const d = parseInt($('#ffad').value, 10); if (!d) return ($('#fferr3').textContent = 'Informe os dias (diferente de zero).');
    const { error } = await sb.from('ferias').insert({ funcionario_id: f.id, tipo: 'ajuste', dias: d, obs: $('#ffam').value.trim() });
    if (error) return ($('#fferr3').textContent = error.message);
    closeM(); toast('Saldo ajustado.'); render();
  });
}

/* ---------- links de admissão ---------- */
async function verLinks(render, novo) {
  const { data } = await sb.from('admissao_links').select('*').order('criado_em', { ascending: false }).limit(15); LNK = data || [];
  const agora = new Date().toISOString(), url = novo ? `${location.origin}${location.pathname}#admissao?t=${novo}` : '';
  const st = (l) => l.usado_em ? '<span class="tag ok">preenchido</span>' : l.expira_em < agora ? '<span class="tag ln">expirado</span>' : `<span class="tag yl">aberto até ${fdy(l.expira_em).slice(0, 5)}</span>`;
  modal(`<h2>Link de admissão</h2><p class="sm mut" style="margin-top:0">A pessoa abre o link, preenche os dados pessoais e envia. O cadastro chega em "Aguardando conferência" para você definir setor e data de admissão. Cada link vale uma vez, por 7 dias.</p>
    ${url ? `<div class="fulk"><input readonly id="fulkv" value="${esc(url)}"><button class="btn p s" id="fulkc">Copiar</button></div>
      <div class="sm mut">O link aparece só agora. Se perder, gere outro.</div>`
      : `<form class="row" id="fulg" style="gap:8px"><input id="fuln" maxlength="120" placeholder="Nome da pessoa (opcional)" style="flex:1"><button class="btn p">Gerar link</button></form>`}
    ${LNK.length ? `<h3 style="margin:18px 0 6px">Últimos links</h3><div class="list">${LNK.map((l) => `<div class="li"><div class="tx sm"><b>${esc(l.nome_previsto || 'Sem nome')}</b> · gerado ${fdy(l.criado_em)}</div>${st(l)}${!l.usado_em ? `<button class="chx" data-fulx="${l.id}" title="Cancelar link" aria-label="Cancelar link">×</button>` : ''}</div>`).join('')}</div>` : ''}
    <div class="foot"><button class="btn" data-close>Fechar</button></div>`);
  $('#fulg')?.addEventListener('submit', async (ev) => { ev.preventDefault(); const { data: tk, error } = await sb.rpc('criar_link_admissao', { p_nome: $('#fuln').value.trim() || null }); if (error) return toast(error.message); verLinks(render, tk); });
  $('#fulkc')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(url); toast('Link copiado.'); } catch { $('#fulkv').select(); } });
  document.querySelectorAll('[data-fulx]').forEach((b) => b.addEventListener('click', async () => { const { error } = await sb.from('admissao_links').delete().eq('id', b.dataset.fulx); if (error) return toast(error.message); verLinks(render, novo); }));
}

/* link de admissão a partir do candidato contratado (Recrutamento): já vai com o nome e a equipe da turma */
export async function linkParaCandidato(c) {
  const { data: tk, error } = await sb.rpc('criar_link_admissao', { p_nome: c.nome, p_candidato: c.id });
  if (error) return toast(error.message);
  const url = `${location.origin}${location.pathname}#admissao?t=${tk}`;
  modal(`<h2>Link de admissão · ${esc(c.nome)}</h2><p class="sm mut" style="margin-top:0">Envie para a pessoa preencher os dados pessoais. O cadastro chega em Funcionários, em "Aguardando conferência", já com a equipe da turma. O link vale uma vez, por 7 dias.</p>
    <div class="fulk"><input readonly id="fulkv" value="${esc(url)}"><button class="btn p s" id="fulkc">Copiar</button></div>
    <div class="sm mut">O link aparece só agora. Se perder, gere outro.</div><div class="foot"><button class="btn" data-close>Fechar</button></div>`);
  $('#fulkc').addEventListener('click', async () => { try { await navigator.clipboard.writeText(url); toast('Link copiado.'); } catch { $('#fulkv').select(); } });
}

/* ---------- setores ---------- */
function verSetores(render) {
  modal(`<h2>Setores</h2><div class="list" id="fusl">${SET.map((s) => `<div class="li"><input value="${esc(s.nome)}" data-fusn="${s.id}" maxlength="60" style="flex:1"><label class="ckl sm"><input type="checkbox" data-fuse="${s.id}" ${s.por_equipe ? 'checked' : ''}> por equipe</label><label class="ckl sm"><input type="checkbox" data-fusa="${s.id}" ${s.ativo ? 'checked' : ''}> ativo</label></div>`).join('')}</div>
    <form class="row" id="fusnovo" style="gap:8px;margin-top:10px"><input id="fusnn" maxlength="60" placeholder="Novo setor" style="flex:1"><button class="btn">Adicionar</button></form>
    <div class="sm mut" style="margin-top:8px">"Por equipe" pede a equipe (Clã, Titanium) no cadastro, e o head da equipe vê a ficha. Setor inativo some das opções do cadastro, mas continua em quem já está nele.</div><div class="foot"><button class="btn p" data-close>Pronto</button></div>`);
  document.querySelectorAll('[data-fusn]').forEach((i) => i.addEventListener('change', async () => { const v = i.value.trim(); if (!v) return; const { error } = await sb.from('setores').update({ nome: v }).eq('id', i.dataset.fusn); if (error) return toast(error.message); toast('Setor renomeado.'); await carregar(); render(); }));
  document.querySelectorAll('[data-fuse]').forEach((i) => i.addEventListener('change', async () => { const { error } = await sb.from('setores').update({ por_equipe: i.checked }).eq('id', i.dataset.fuse); if (error) return toast(error.message); await carregar(); }));
  document.querySelectorAll('[data-fusa]').forEach((i) => i.addEventListener('change', async () => { const { error } = await sb.from('setores').update({ ativo: i.checked }).eq('id', i.dataset.fusa); if (error) return toast(error.message); await carregar(); render(); }));
  $('#fusnovo').addEventListener('submit', async (ev) => { ev.preventDefault(); const v = $('#fusnn').value.trim(); if (!v) return;
    const { error } = await sb.from('setores').insert({ nome: v, ordem: SET.length + 1 }); if (error) return toast(/unique|duplicate/i.test(error.message) ? 'Esse setor já existe.' : error.message);
    await carregar(); verSetores(render); render(); });
}

export async function acoesFuncionarios(e, ctx, render) {
  if (ctx.rota === 'painel' && e.type === 'click') { const b = e.target.closest('[data-cal]'); if (b) { UI.cal = b.dataset.cal; return render(); } const p = e.target.closest('[data-fupv]'); if (p) { UI.aba = 'pendentes'; location.hash = 'funcionarios'; return; } }
  if (ctx.rota !== 'funcionarios') return;
  if (e.type === 'change' && e.target.id === 'fusetor') { UI.setor = e.target.value; return render(); }
  if (e.type === 'change' && e.target.id === 'fugrp') { UI.grupo = e.target.value; return render(); }
  if (e.type === 'change' && e.target.id === 'fubusca') { UI.busca = e.target.value.trim(); return render(); }
  if (e.type !== 'click') return;
  const b = e.target.closest('button, tr[data-fu]'); if (!b) return;
  if (b.dataset.fua) { UI.aba = b.dataset.fua; return render(); }
  if (b.dataset.fcm != null) { const [y, m] = (UI.fmes || today().slice(0, 7)).split('-').map(Number), k = +b.dataset.fcm, d = new Date(y, m - 1 + k, 1); UI.fmes = k === 0 ? null : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; return render(); }
  if (b.dataset.fvis) { UI.fvis = b.dataset.fvis; if (b.dataset.fvis === 'ano') UI.fano = +(UI.fmes || today()).slice(0, 4); await render(); if (UI.fvis === 'ano') document.getElementById('fmatual')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
  if (b.dataset.fca) { UI.fano = (UI.fano || +today().slice(0, 4)) + +b.dataset.fca; return render(); }
  if (b.dataset.fmes) { UI.fmes = b.dataset.fmes; UI.fvis = 'cal'; return render(); }
  if (b.id === 'fuprog' && GER) return formProgramar(render);
  if (b.dataset.fprog && GER) return formProgramar(render, b.dataset.fprog);
  if (b.dataset.fper) return verPeriodo(b.dataset.fper, render);
  if (b.id === 'funovo' && GER) return formFuncionario(render);
  if (b.id === 'fulink' && GER) return verLinks(render);
  if (b.id === 'fusetores' && GER) return verSetores(render);
  if (b.id === 'furegras' && PF === 'suporte') return regrasRemuneracao(render);
  if (b.dataset.fu) { const f = F.find((x) => x.id === b.dataset.fu); if (f) return verFicha(f, render); }
}

/* ---------- resumo do suporte: aniversários, tempo de casa, férias e calendário ---------- */
/* fora de Colaboradores o nome real não aparece: usa o nome do sistema (agente, conta ou avatar) */
function nomeSis(f, ouNada = false) {
  const n = AGS.find((a) => a.id === f.agente_id)?.nome || CTS.find((c) => c.id === f.perfil_id)?.nome || (f.avatar || '').trim();
  return n || (ouNada ? '' : 'Ficha sem nome no sistema');
}
export async function paginaResumoSuporte(ctx) {
  try { await carregar(ctx); } catch (e) { return `<div class="card">Não foi possível carregar o resumo: ${esc(e.message)}</div>`; }
  const hoje = today(), mesH = hoje.slice(0, 7), mmH = hoje.slice(5, 7);
  const at = F.filter((f) => f.status === 'ativo'), pend = F.filter((f) => f.status === 'pendente');
  const diaDe = (iso) => +iso.slice(8, 10);
  const nivers = at.filter((f) => f.nascimento?.slice(5, 7) === mmH).sort((a, b) => diaDe(a.nascimento) - diaDe(b.nascimento));
  const casa = at.filter((f) => f.admissao?.slice(5, 7) === mmH && anosEntre(f.admissao, `${mesH}-28`) >= 1).sort((a, b) => diaDe(a.admissao) - diaDe(b.admissao));
  const fr = at.map((f) => ({ f, x: calcFerias(f, lancDe(f.id), hoje) })).filter((r) => r.x);
  const deFerias = fr.filter((r) => r.x.agora), comecam = fr.filter((r) => r.x.proxGozo && diasEntre(hoje, r.x.proxGozo.inicio) <= 30), venc = fr.filter((r) => r.x.venc).sort((a, b) => (a.x.venc.tipo === 'vencida' ? -1 : 1));
  const quando = (iso) => { const d = diaDe(iso), dh = diaDe(hoje); return d === dh ? '<span class="tag co">hoje</span>' : d > dh && d - dh <= 7 ? '<span class="tag yl">esta semana</span>' : d < dh ? '<span class="mut sm">já foi</span>' : ''; };
  const li = (dia, txt, tag = '') => `<div class="li${tag.includes('>hoje<') ? ' fuhj' : ''}"><span class="fudia">${dia}</span><div class="tx sm">${txt}</div>${tag}</div>`;
  const vazio = (t) => `<div class="empty sm">${t}</div>`;

  const cNiver = `<div class="card funi"><div class="row"><h2 style="margin:0">Aniversariantes de ${MES[+mmH - 1]}</h2><span class="sp"></span><span class="bd2">${nivers.length}</span></div><div class="list">${nivers.length ? nivers.map((f) => li(fdy(f.nascimento).slice(0, 5), `<b>${esc(nomeSis(f))}</b> · ${esc(nomeSetor(f.setor_id, f.equipe_id))} · faz ${anosEntre(f.nascimento, `${hoje.slice(0, 4)}-12-31`)} anos`, quando(f.nascimento))).join('') : vazio('Ninguém faz aniversário este mês.')}</div></div>`;
  const cCasa = `<div class="card"><div class="row"><h2 style="margin:0">Tempo de casa em ${MES[+mmH - 1]}</h2><span class="sp"></span><span class="bd2">${casa.length}</span></div><div class="list">${casa.length ? casa.map((f) => { const n = anosEntre(f.admissao, `${mesH}-28`); return li(fdy(f.admissao).slice(0, 5), `<b>${esc(nomeSis(f))}</b> completa <b>${pl(n, 'ano', 'anos')}</b> de casa · ${esc(nomeSetor(f.setor_id, f.equipe_id))}`, quando(f.admissao)); }).join('') : vazio('Ninguém completa ano de casa este mês.')}</div></div>`;
  const fItens = [
    ...venc.map((r) => li('', r.x.venc.tipo === 'vencida' ? `<b>${esc(nomeSis(r.f))}</b>: ${r.x.saldo} dias de saldo, acima de um período. Confira se há férias vencidas.` : `<b>${esc(nomeSis(r.f))}</b>: ${pl(r.x.venc.dias, 'dia vence', 'dias vencem')} em ${fdy(r.x.venc.em)}. Agende antes para não pagar em dobro.`, `<span class="tag ${r.x.venc.tipo === 'vencida' ? 'co' : 'yl'}">${r.x.venc.tipo === 'vencida' ? 'vencida' : 'vencendo'}</span>`)),
    ...deFerias.map((r) => li('', `<b>${esc(nomeSis(r.f))}</b> está de férias até ${fdy(r.x.agora.fim)}.`, '<span class="tag co">de férias</span>')),
    ...comecam.map((r) => li('', `<b>${esc(nomeSis(r.f))}</b> sai de férias em ${fdy(r.x.proxGozo.inicio)} (${r.x.proxGozo.dias} dias).`, '<span class="tag ln">agendada</span>')),
  ];
  const cFer = `<div class="card"><div class="row"><h2 style="margin:0">Férias</h2><span class="sp"></span><span class="bd2">${fItens.length}</span></div><div class="list">${fItens.length ? fItens.join('') : vazio('Nenhuma férias vencendo, em andamento ou nos próximos 30 dias.')}</div></div>`;

  const cPonto = await resumoPontoSuporte();
  return `<div class="top"><div><h1>Resumo</h1><div class="sub">Pessoas: ponto, aniversários, tempo de casa e férias.</div></div></div>
    ${cPonto}
    ${pend.length ? `<button class="card mb fupb" data-fupv><b>${pl(pend.length, 'formulário de admissão aguardando', 'formulários de admissão aguardando')} conferência</b><span class="sm mut">${pend.some((f) => nomeSis(f, true)) ? pend.map((f) => nomeSis(f, true)).filter(Boolean).map(esc).join(', ') : 'abra para ver os dados'}</span><span class="sp"></span><span>Conferir ›</span></button>` : ''}
    <div class="grid g3 mb fur">${cNiver}${cCasa}${cFer}</div>
    ${calendario(UI.cal || mesH)}`;
}

function calendario(mes) {
  const [y, m] = mes.split('-').map(Number), ult = new Date(y, m, 0).getDate(), ini0 = new Date(y, m - 1, 1).getDay(), hoje = today();
  const mm = String(m).padStart(2, '0'), ev = {};
  const add = (d, cls, txt) => (ev[d] ??= []).push([cls, txt]);
  for (const f of F.filter((x) => x.status === 'ativo')) {
    if (f.nascimento?.slice(5, 7) === mm) add(diaDe2(f.nascimento, y, m), 'ni', `Aniversário de ${nomeSis(f)}`);
    if (f.admissao?.slice(5, 7) === mm && +f.admissao.slice(0, 4) < y) add(diaDe2(f.admissao, y, m), 'ca', `${nomeSis(f)}: ${pl(y - +f.admissao.slice(0, 4), 'ano', 'anos')} de casa`);
    for (const x of lancDe(f.id).filter((l) => l.tipo === 'gozo' && l.inicio.slice(0, 7) <= mes && l.fim.slice(0, 7) >= mes)) {
      for (let d = 1; d <= ult; d++) { const iso = `${mes}-${String(d).padStart(2, '0')}`; if (iso >= x.inicio && iso <= x.fim) add(d, 'fe', `${nomeSis(f)} de férias`); }
    }
  }
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`, next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  const cel = [];
  for (let i = 0; i < ini0; i++) cel.push('<div class="cd vz"></div>');
  for (let d = 1; d <= ult; d++) {
    const iso = `${mes}-${String(d).padStart(2, '0')}`, e = ev[d] || [], fer = e.filter((x) => x[0] === 'fe'), out = e.filter((x) => x[0] !== 'fe');
    cel.push(`<div class="cd${iso === hoje ? ' hj' : ''}${fer.length ? ' cfe' : ''}${out.some((x) => x[0] === 'ni') ? ' cni' : ''}"${e.length ? ` data-tip="${esc(e.map((x) => x[1]).join(' · '))}"` : ''}><span class="cn">${d}</span>
      ${out.slice(0, 2).map(([c, t]) => `<span class="ce ${c}">${esc(t.replace(/^Aniversário de /, '').split(':')[0].split(' ')[0])}</span>`).join('')}${out.length > 2 ? `<span class="ce mais">+${out.length - 2}</span>` : ''}${fer.length ? `<span class="ce fe">${fer.length === 1 ? esc(fer[0][1].split(' ')[0]) : fer.length + ' de férias'}</span>` : ''}</div>`);
  }
  return `<div class="card"><div class="row" style="gap:8px"><h2 style="margin:0">Calendário</h2><span class="sp"></span>
      <div class="lgd sm"><span><i class="ni"></i>aniversário</span><span><i class="ca"></i>tempo de casa</span><span><i class="fe"></i>férias</span></div>
      <button class="btn s" data-cal="${prev}" aria-label="Mês anterior">‹</button><b style="min-width:130px;text-align:center">${MES[m - 1]} ${y}</b><button class="btn s" data-cal="${next}" aria-label="Próximo mês">›</button></div>
    <div class="calp"><div class="cw">dom</div><div class="cw">seg</div><div class="cw">ter</div><div class="cw">qua</div><div class="cw">qui</div><div class="cw">sex</div><div class="cw">sáb</div>${cel.join('')}</div></div>`;
}
/* férias já lançadas para a mesma pessoa no mesmo período: avisa antes de lançar de novo */
function confirmaRepetida(f, ini, fim, exceto) {
  const r = FER.filter((x) => x.tipo === 'gozo' && x.funcionario_id === f.id && x.id !== exceto && x.inicio <= fim && x.fim >= ini);
  if (!r.length) return true;
  return confirm(`Já existe férias lançada para ${nomeSis(f, true) || f.nome} nesse período: ${r.map((x) => `${fdy(x.inicio)} a ${fdy(x.fim)} (${x.dias} dias${x.status ? ', ' + x.status : ''})`).join('; ')}.\nLançar de novo? Se for corrigir as datas, edite o lançamento que já existe.`);
}
const diaDe2 = (iso, y, m) => Math.min(+iso.slice(8, 10), new Date(y, m, 0).getDate());   // 29/02 cai no 28 em ano comum

/* ---------- aba Férias: calendário do mês para programar sem choque de datas ----------
   Cada dia mostra quem está de férias; o dia fica vermelho quando duas pessoas do mesmo grupo (equipe ou setor)
   estão fora juntas. Ao lado, quem está de férias no mês e quantos dias; abaixo, quem precisa programar. */
const grupoDe = (f) => (f.equipe_id ? `eq:${f.equipe_id}` : `st:${f.setor_id || ''}`);
const nomeGrupo = (g) => (g.startsWith('eq:') ? EQS.find((e) => `eq:${e.id}` === g)?.nome : SET.find((s) => `st:${s.id}` === g)?.nome) || 'Sem setor';
const nomeF = (f) => nomeSis(f, true) || f.nome;
const CORES = ['#1D9E75', '#7F77DD', '#D4537E', '#378ADD', '#BA7517', '#D85A30', '#639922', '#888780'];
const fimDe = (ini, dias) => addD(ini, dias - 1);

/* visão do ano: mês a mês, quem sai de férias (Janeiro: fulano, ciclano…) */
function feriasAno(y, grupos) {
  const at = F.filter((f) => f.status === 'ativo' && (!UI.grupo || grupoDe(f) === UI.grupo));
  const meses = MES.map((nome, i) => {
    const mm = `${y}-${String(i + 1).padStart(2, '0')}`, ini = `${mm}-01`, fim = `${mm}-${String(new Date(y, i + 1, 0).getDate()).padStart(2, '0')}`;
    const L = FER.filter((x) => x.tipo === 'gozo' && x.inicio <= fim && x.fim >= ini).map((x) => ({ x, f: at.find((f) => f.id === x.funcionario_id) })).filter((r) => r.f)
      .map((r) => { const a = r.x.inicio > ini ? r.x.inicio : ini, b = r.x.fim < fim ? r.x.fim : fim; return { ...r, nm: diasEntre(a, b) + 1 }; }).sort((a, b) => (a.x.inicio < b.x.inicio ? -1 : 1));
    return { nome, mm, L };
  });
  return `<div class="row mb" style="gap:8px;flex-wrap:wrap"><button class="btn s" data-fca="-1" aria-label="Ano anterior">‹</button><h2 style="margin:0;min-width:5em;text-align:center">${y}</h2><button class="btn s" data-fca="1" aria-label="Próximo ano">›</button>
      <div class="segm"><button data-fvis="cal">Calendário</button><button data-fvis="ano" class="on">Ano</button></div><span class="sp"></span>
      <select id="fugrp" aria-label="Equipe ou setor"><option value="">Todas as equipes e setores</option>${grupos.map((g) => `<option value="${g}" ${UI.grupo === g ? 'selected' : ''}>${esc(nomeGrupo(g))}</option>`).join('')}</select>
      ${GER ? '<button class="btn p" id="fuprog">Programar férias</button>' : ''}</div>
    ${(() => {
      const card = (o) => `<div class="card${o.mm === today().slice(0, 7) ? ' fmatual' : ''}" ${o.mm === today().slice(0, 7) ? 'id="fmatual"' : ''}><div class="row" style="margin-bottom:6px"><button class="lnk" data-fmes="${o.mm}" style="font-weight:600;font-size:16px;text-decoration:none;color:inherit">${o.nome[0].toUpperCase() + o.nome.slice(1)}</button>${o.mm === today().slice(0, 7) ? ' <span class="tag co">mês atual</span>' : ''}<span class="sp"></span><span class="bd2">${new Set(o.L.map((r) => r.f.id)).size}</span></div>
      ${o.L.length ? `<div class="list">${o.L.map((r) => `<button class="li fcli" data-fper="${r.x.id}"><div class="tx"><b class="sm">${esc(nomeF(r.f))}</b><div class="sm mut">${fdy(r.x.inicio).slice(0, 5)} a ${fdy(r.x.fim).slice(0, 5)} · ${r.nm} ${r.nm === 1 ? 'dia' : 'dias'} no mês${r.x.status === 'programada' ? ' · programada' : ''}</div></div></button>`).join('')}</div>` : '<div class="sm mut">Ninguém de férias.</div>'}</div>`;
      const atual = today().slice(0, 7), k = meses.findIndex((o) => o.mm === atual);
      if (k < 0) return `<div class="grid g3" style="align-items:start">${meses.map(card).join('')}</div>`;
      // ano corrente: começa pelo mês atual; os que já passaram ficam no fim
      return `<div class="grid g3" style="align-items:start">${meses.slice(k).map(card).join('')}</div>${k ? `<h3 class="sm mut" style="margin:18px 0 8px">Meses que já passaram</h3><div class="grid g3" style="align-items:start">${meses.slice(0, k).map(card).join('')}</div>` : ''}`;
    })()}`;
}

function abaFerias() {
  if (UI.fvis === 'ano') return feriasAno(UI.fano || +today().slice(0, 4), [...new Set(F.filter((f) => f.status === 'ativo').map(grupoDe))]);
  const mes = UI.fmes || today().slice(0, 7), [y, m] = mes.split('-').map(Number), ult = new Date(y, m, 0).getDate();
  const ini = `${mes}-01`, fim = `${mes}-${String(ult).padStart(2, '0')}`;
  const at = F.filter((f) => f.status === 'ativo' && (!UI.grupo || grupoDe(f) === UI.grupo));
  const per = FER.filter((x) => x.tipo === 'gozo' && x.inicio <= fim && x.fim >= ini).map((x) => ({ x, f: at.find((f) => f.id === x.funcionario_id) })).filter((r) => r.f);
  const cor = {}; per.forEach((r, i) => (cor[r.f.id] ??= CORES[Object.keys(cor).length % CORES.length]));
  const choques = [];
  const dias = [...Array(ult)].map((_, i) => {
    const d = `${mes}-${String(i + 1).padStart(2, '0')}`, nela = per.filter((r) => r.x.inicio <= d && r.x.fim >= d);
    const porG = {}; nela.forEach((r) => (porG[grupoDe(r.f)] ??= []).push(r));
    const ch = Object.entries(porG).filter(([, l]) => l.length > 1);
    if (ch.length) choques.push({ d, ch });
    return { d, nela, ch: ch.length > 0 };
  });
  const prim = new Date(y, m - 1, 1).getDay(), hoje = today();
  const cel = (x) => `<div class="fcd${dow(x.d) === 0 ? ' dom' : ''}${x.ch ? ' ch' : ''}${x.d === hoje ? ' hj' : ''}"><div class="fcn"><span>${+x.d.slice(8)}</span>${x.nela.length ? `<span class="fcc">${x.nela.length}</span>` : ''}</div>
    ${x.nela.map((r) => `<button class="fcp${r.x.status === 'programada' ? ' pr' : ''}" data-fper="${r.x.id}" style="--c:${cor[r.f.id]}" title="${esc(nomeF(r.f))} · ${fdy(r.x.inicio)} a ${fdy(r.x.fim)}${r.x.status === 'programada' ? ' · programada' : ''}">${esc(nomeF(r.f).split(' ')[0])}</button>`).join('')}</div>`;
  // resumo do mês: dias de férias de cada pessoa dentro do mês
  const doMes = per.map((r) => { const a = r.x.inicio > ini ? r.x.inicio : ini, b = r.x.fim < fim ? r.x.fim : fim; return { ...r, nm: diasEntre(a, b) + 1 }; }).sort((a, b) => (a.x.inicio < b.x.inicio ? -1 : 1));
  // trechos seguidos de choque, para o aviso
  const avisos = []; choques.forEach((c) => c.ch.forEach(([g, l]) => { const k = g + l.map((r) => r.f.id).sort().join(); const ul = avisos[avisos.length - 1];
    if (ul && ul.k === k && addD(ul.ate, 1) === c.d) ul.ate = c.d; else avisos.push({ k, g, l, de: c.d, ate: c.d }); }));
  // quem precisa programar: saldo de férias, vencidas primeiro
  const fila = F.filter((f) => f.status === 'ativo' && (!UI.grupo || grupoDe(f) === UI.grupo)).map((f) => ({ f, r: calcFerias(f, lancDe(f.id), hoje) }))
    .filter((o) => o.r && o.r.saldo > 0).sort((a, b) => (a.r.venc?.tipo === 'vencida' ? -1 : 0) - (b.r.venc?.tipo === 'vencida' ? -1 : 0) || (a.r.prox < b.r.prox ? -1 : 1)).slice(0, 12);
  const grupos = [...new Set(F.filter((f) => f.status === 'ativo').map(grupoDe))];
  return `<div class="row mb" style="gap:8px;flex-wrap:wrap"><button class="btn s" data-fcm="-1" aria-label="Mês anterior">‹</button><h2 style="margin:0;min-width:11em;text-align:center">${MES[m - 1]} de ${y}</h2><button class="btn s" data-fcm="1" aria-label="Próximo mês">›</button>
      ${mes !== today().slice(0, 7) ? '<button class="btn s" data-fcm="0">Hoje</button>' : ''}<div class="segm"><button data-fvis="cal" class="on">Calendário</button><button data-fvis="ano">Ano</button></div><span class="sp"></span>
      <select id="fugrp" aria-label="Equipe ou setor"><option value="">Todas as equipes e setores</option>${grupos.map((g) => `<option value="${g}" ${UI.grupo === g ? 'selected' : ''}>${esc(nomeGrupo(g))}</option>`).join('')}</select>
      ${GER ? '<button class="btn p" id="fuprog">Programar férias</button>' : ''}</div>
    <div class="fcw"><div><div class="fcal">${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].map((d) => `<div class="fcwd">${d}</div>`).join('')}${'<div></div>'.repeat(prim)}${dias.map(cel).join('')}</div>
      <div class="sm mut" style="margin-top:6px"><span class="fcp" style="--c:#1D9E75">nome</span> confirmada · <span class="fcp pr" style="--c:#1D9E75">nome</span> programada · dia em vermelho: duas pessoas da mesma equipe ou setor fora juntas</div></div>
      <div class="fcs">${avisos.map((a) => `<div class="mcfg" style="margin:0 0 8px"><div><span class="dot"></span><span><b>${fdy(a.de).slice(0, 5)}${a.ate !== a.de ? ' a ' + fdy(a.ate).slice(0, 5) : ''}</b>: ${a.l.map((r) => esc(nomeF(r.f))).join(' e ')} (${esc(nomeGrupo(a.g))}) fora ao mesmo tempo.</span></div></div>`).join('')}
        <div class="card mb"><h2 style="margin-bottom:2px">Neste mês</h2><div class="sm mut">${pl(new Set(doMes.map((r) => r.f.id)).size, 'pessoa', 'pessoas')} · ${doMes.reduce((s, r) => s + r.nm, 0)} dias de férias</div>
          <div class="list">${doMes.map((r) => `<button class="li fcli" data-fper="${r.x.id}"><span class="fdot" style="background:${cor[r.f.id]}"></span><div class="tx"><b class="sm">${esc(nomeF(r.f))}</b><div class="sm mut">${fdy(r.x.inicio).slice(0, 5)} a ${fdy(r.x.fim).slice(0, 5)} · ${r.nm} ${r.nm === 1 ? 'dia' : 'dias'} no mês${r.x.status === 'programada' ? ' · programada' : ''}</div></div></button>`).join('') || '<div class="empty sm">Ninguém de férias neste mês.</div>'}</div></div>
        <div class="card"><h2 style="margin-bottom:2px">Precisam programar</h2><div class="sm mut">Com saldo, pelo prazo</div>
          <div class="list">${fila.map((o) => `<button class="li fcli" data-fprog="${o.f.id}" ${GER ? '' : 'disabled'}><div class="tx"><b class="sm">${esc(nomeF(o.f))}</b><div class="sm mut">${o.r.saldo} dias de saldo</div></div>${o.r.venc?.tipo === 'vencida' ? '<span class="tag co">vencida</span>' : o.r.venc ? `<span class="tag yl">vence ${fdy(o.r.venc.em).slice(0, 5)}</span>` : `<span class="tag ln">até ${fdy(o.r.prox).slice(0, 5)}</span>`}</button>`).join('') || '<div class="empty sm">Ninguém com saldo para programar.</div>'}</div></div></div></div>`;
}

/* programar ou remarcar: pessoa, início e dias; mostra a volta, o saldo e o choque antes de salvar */
function formProgramar(render, fid = '', per = null) {
  const at = F.filter((f) => f.status === 'ativo' && f.admissao);
  modal(`<h2>${per ? 'Remarcar férias' : 'Programar férias'}</h2><form class="form" id="fpf">
    <label class="f">Pessoa<select id="fpp" required ${per ? 'disabled' : ''}><option value="">Escolha</option>${at.sort((a, b) => nomeF(a).localeCompare(nomeF(b))).map((f) => `<option value="${f.id}" ${(per?.funcionario_id || fid) === f.id ? 'selected' : ''}>${esc(nomeF(f))}</option>`).join('')}</select></label>
    <div class="fr"><label class="f">Início<input type="date" id="fpi" required value="${per?.inicio || ''}"></label><label class="f">Dias<input type="number" id="fpd" required min="5" max="30" step="1" value="${per?.dias || 30}"></label></div>
    <label class="f">Situação<select id="fps"><option value="programada" ${per?.status !== 'confirmada' ? 'selected' : ''}>Programada (ainda pode mudar)</option><option value="confirmada" ${per?.status === 'confirmada' ? 'selected' : ''}>Confirmada (entra no ponto)</option></select></label>
    <div id="fpinfo" class="sm"></div><div class="err" id="fperr"></div>
    <div class="foot"><button type="button" class="btn" data-close>Cancelar</button><button class="btn p">${per ? 'Salvar' : 'Programar'}</button></div></form>`);
  const ler = () => { const f = F.find((x) => x.id === ($('#fpp').value || per?.funcionario_id)), i = $('#fpi').value, d = +$('#fpd').value; return { f, i, d, fim: i && d > 0 ? fimDe(i, d) : null }; };
  const conflitos = ({ f, i, fim }) => FER.filter((x) => x.tipo === 'gozo' && x.id !== per?.id && x.funcionario_id !== f.id && x.inicio <= fim && x.fim >= i)
    .map((x) => F.find((o) => o.id === x.funcionario_id && o.status === 'ativo' && grupoDe(o) === grupoDe(f)) && { x, o: F.find((o) => o.id === x.funcionario_id) }).filter(Boolean);
  const info = () => {
    const v = ler(); if (!v.f || !v.fim) return ($('#fpinfo').innerHTML = '');
    const r = calcFerias(v.f, lancDe(v.f.id).filter((x) => x.id !== per?.id)), c = conflitos(v);
    $('#fpinfo').innerHTML = `Volta em <b>${fdy(addD(v.fim, 1))}</b> · férias até ${fdy(v.fim)}.${r ? ` Saldo: ${r.saldo} → <b>${r.saldo - v.d}</b> dias.` : ''}
      ${c.length ? `<div class="mcfg" style="margin:8px 0 0"><div><span class="dot"></span><span>Choca com ${c.map((k) => `<b>${esc(nomeF(k.o))}</b> (${fdy(k.x.inicio).slice(0, 5)} a ${fdy(k.x.fim).slice(0, 5)})`).join(', ')}, de ${esc(nomeGrupo(grupoDe(v.f)))}.</span></div></div>` : ''}`;
  };
  ['fpp', 'fpi', 'fpd'].forEach((id) => { $('#' + id).addEventListener('input', info); $('#' + id).addEventListener('change', info); }); info();
  $('#fpf').onsubmit = async (ev) => {
    ev.preventDefault(); const v = ler();
    if (!v.f) return ($('#fperr').textContent = 'Escolha a pessoa.');
    if (!v.i) return ($('#fperr').textContent = 'Informe o início (dd/mm/aa).');
    if (!(v.d >= 5 && v.d <= 30)) return ($('#fperr').textContent = 'Pela CLT, cada período tem de 5 a 30 dias.');
    const r = calcFerias(v.f, lancDe(v.f.id).filter((x) => x.id !== per?.id));
    if (r && v.d > r.saldo && !confirm(`São ${v.d} dias e o saldo é ${r.saldo}. Programar mesmo assim?`)) return;
    if (!confirmaRepetida(v.f, v.i, v.fim, per?.id)) return;
    if (conflitos(v).length && !confirm('Essas férias chocam com outra pessoa da mesma equipe ou setor. Programar mesmo assim?')) return;
    const o = { inicio: v.i, fim: v.fim, dias: v.d, status: $('#fps').value };
    const q = per ? await sb.from('ferias').update(o).eq('id', per.id) : await sb.from('ferias').insert({ ...o, funcionario_id: v.f.id, tipo: 'gozo' });
    if (q.error) return ($('#fperr').textContent = q.error.message);
    closeM(); toast(per ? 'Férias remarcadas.' : o.status === 'confirmada' ? 'Férias confirmadas.' : 'Férias programadas.'); render();
  };
}

function verPeriodo(id, render) {
  const x = FER.find((p) => p.id === id); if (!x) return; const f = F.find((o) => o.id === x.funcionario_id);
  modal(`<h2>Férias · ${esc(nomeF(f))}</h2><p>${fdy(x.inicio)} a ${fdy(x.fim)} · ${x.dias} dias · volta em ${fdy(addD(x.fim, 1))}</p>
    <p><span class="tag ${x.status === 'programada' ? 'yl' : 'ok'}">${x.status}</span>${x.obs ? ` <span class="sm mut">${esc(x.obs)}</span>` : ''}</p>
    ${x.status === 'confirmada' ? '<p class="sm mut">Confirmada: está no ponto como férias e a pessoa fica fora do ritmo e dos alertas de resultado.</p>' : ''}
    <div class="foot">${GER ? `<button class="btn" id="fpx">Excluir</button><button class="btn" id="fpe">Remarcar</button>${x.status === 'programada' ? '<button class="btn p" id="fpc">Confirmar</button>' : ''}` : ''}<button class="btn" data-close>Fechar</button></div>`);
  $('#fpe')?.addEventListener('click', () => formProgramar(render, '', x));
  $('#fpc')?.addEventListener('click', async () => { const { error } = await sb.from('ferias').update({ status: 'confirmada' }).eq('id', x.id); closeM(); if (error) return toast(error.message); toast('Férias confirmadas.'); render(); });
  $('#fpx')?.addEventListener('click', async () => { if (!confirm('Excluir estas férias? O saldo volta para a pessoa.')) return; const { error } = await sb.from('ferias').delete().eq('id', x.id); closeM(); if (error) return toast(error.message); toast('Férias excluídas.'); render(); });
}
