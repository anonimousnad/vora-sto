/* VORA STO · entrada do sistema: login, primeiro acesso, menu por perfil e rotas */
import { paginaDocumentos, acoesDocumentos } from './paginas/documentos.js';
import { paginaTreinamento, acoesTreinamento, telaApresentacao } from './paginas/treinamento.js';
import { paginaPedirAcesso, paginaAcessosDir, acoesAcessosDir, rotasEfetivas, carregarAjustes, esquecerAjustes, areaDaRota, pedirArea, CONTROLADOS } from './paginas/acessos_dir.js';
import { carregarTitulos } from './titulo.js';
import './styles.css';
import { sb, configurado, loginDe, emailDe, REGRAS, PERFIS } from './sb.js';
import { $, esc, ic, LOGO, fixLogos, ini, toast, modal, closeM, esquecerTelas } from './ui.js';
import { conferirAvisos, avisoPote, vigiarChamados } from './avisos.js';
import { pendenciasDeEntrada, telaBoasVindas, ligarBoasVindas } from './paginas/conexao.js';

/* senha própria (quem entrou no treinamento com a senha gerada e virou agente) */
function telaNovaSenha(ctx) {
  const nome = String(ctx.perfil.avatar || ctx.perfil.nome || '').trim().split(/\s+/)[0];
  return `<div class="bv"><div class="card"><h1 style="margin:0 0 4px">Crie a sua senha</h1>
    <p class="mut" style="margin-top:0">${esc(nome)}, agora você faz parte da operação. Troque a senha do treinamento por uma só sua.</p>
    <form class="form" id="fns"><label class="f">Nova senha<input type="password" id="ns1" required autocomplete="new-password"></label>
    <label class="f">Repita a senha<input type="password" id="ns2" required autocomplete="new-password"></label>
    <ul class="sm mut" style="margin:0;padding-left:18px">${REGRAS.map(([, t]) => `<li>${t}</li>`).join('')}<li>Pelo menos 8 caracteres</li></ul>
    <div class="err" id="nserr"></div><div class="foot"><button type="button" class="btn" id="sair">Sair</button><button class="btn p">Salvar senha</button></div></form></div></div>`;
}
function ligarNovaSenha(ctx) {
  $('#fns')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const s1 = $('#ns1').value, s2 = $('#ns2').value, falta = REGRAS.find(([, , ok]) => !ok(s1));
    if (s1.length < 8) return ($('#nserr').textContent = 'Use pelo menos 8 caracteres.');
    if (falta) return ($('#nserr').textContent = falta[1] + '.');
    if (s1 !== s2) return ($('#nserr').textContent = 'As senhas não são iguais.');
    if (await senhaVazada(s1)) return ($('#nserr').textContent = AVISO_VAZADA);
    const { error } = await sb.auth.updateUser({ password: s1 });
    if (error) return ($('#nserr').textContent = /same|different/i.test(error.message) ? 'Escolha uma senha diferente da senha do treinamento.' : error.message);
    await sb.rpc('senha_trocada'); ctx.perfil.trocar_senha = false; toast('Senha criada.'); render();
  });
}
import { iniciarTour, tourPendente } from './tour.js';
import { senhaVazada, AVISO_VAZADA } from './senha.js';
import { iniciarRelampago } from './relampago.js';
import { pendenciasMes, faixaPendencias, avisarPendencias, formDiasUteis } from './mesconfig.js';
import { paginaQualidade, acoesQualidade } from './paginas/qualidade.js';
import { paginaHabilidades, acoesHabilidades } from './paginas/habilidades.js';
import { paginaAgente, acoesAgente } from './paginas/agente.js';
import { acoesEquipes } from './paginas/equipes.js';
import { paginaLigacoes, acoesLigacoes, contarNaoOuvidas } from './paginas/ligacoes.js';
import { paginaEu, acoesEu, paginaMinhaEquipe } from './paginas/eu.js';
import { paginaFinanceiro, acoesFinanceiro } from './paginas/financeiro.js';
import { paginaPote, acoesPote } from './paginas/pote.js';
import { conferirAniversario, conferirLider, conferirPote } from './festa.js';

// o sistema não abre dentro de outro site (evita que alguém o coloque escondido numa página para enganar cliques)
if (window.top !== window.self) { try { window.top.location.replace(window.location.href); } catch { document.documentElement.innerHTML = ''; throw new Error('VORA STO não abre dentro de outra página.'); } }
import { acoesEvolucao } from './evolucao.js';
import { datasBR } from './datas.js';
import { paginaMeuPonto, acoesMeuPonto, paginaPonto, acoesPonto, proximaBatida, faixaPonto, faixaDeveAparecer, BATEM, pontoAtivo } from './paginas/ponto.js';
import { setDonoNotif, lerNotif, limparNotif, marcarLidas } from './avisos.js';
import { demoAtivo, entrarDemo, sairDemo, PERFIS_DEMO } from './demo.js';

/* telas carregadas sob demanda: o navegador só baixa o código de uma tela quando ela é aberta */
const LAZY = {
  acessos: () => import('./paginas/acessos.js'),
  boletos: () => import('./paginas/boletos.js'),
  cadastro: () => import('./paginas/cadastro.js'),
  chamados: () => import('./paginas/chamados.js'),
  feed: () => import('./paginas/feed.js'),
  pesquisas: () => import('./paginas/pesquisas.js'),
  folhaequipe: () => import('./paginas/folhaequipe.js'),
  feedbacks: () => import('./paginas/feedbacks.js'),
  folha: () => import('./paginas/folha.js'),
  head: () => import('./paginas/head.js'),
  inventario: () => import('./paginas/inventario.js'),
  meus: () => import('./paginas/meus.js'),
  minhaprod: () => import('./paginas/minhaprod.js'),
  ocorrencias_ti: () => import('./paginas/ocorrencias_ti.js'),
  promocoes: () => import('./paginas/promocoes.js'),
  ranking: () => import('./paginas/ranking.js'),
  recrutamento: () => import('./paginas/recrutamento.js'),
  relatorios: () => import('./paginas/relatorios.js'),
  resultados: () => import('./paginas/resultados.js'),
  resumo: () => import('./paginas/resumo.js'),
  sac: () => import('./paginas/sac.js'),
  seguranca: () => import('./paginas/seguranca.js'),
  tarefas: () => import('./paginas/tarefas.js'),
  vora_class: () => import('./paginas/vora_class.js'),
};
const MOD = {};
// ao carregar pela 1ª vez: o que a tela liga uma vez só (arrastar cartões)
const AO_CARREGAR = { tarefas: (m) => m.ativarArrasto(() => render()), recrutamento: (m) => m.ativarArrastoRs(() => render()) };
// depois de uma publicação nova, a aba aberta pode pedir um arquivo antigo que não existe mais: recarrega a página uma vez
const recarregarNovaVersao = () => { try { const t = +sessionStorage.getItem('sto.recarga') || 0; if (Date.now() - t > 60e3) { sessionStorage.setItem('sto.recarga', Date.now()); location.reload(); return true; } } catch { /* segue */ } return false; };
window.addEventListener('vite:preloadError', (ev) => { if (recarregarNovaVersao()) ev.preventDefault(); });
const carregarMod = async (k) => {
  if (!MOD[k]) {
    let m; try { m = await LAZY[k](); } catch (e) { if (recarregarNovaVersao()) await new Promise(() => {}); throw e; }
    if (!MOD[k]) { MOD[k] = m; AO_CARREGAR[k]?.(m); }
  }
  return MOD[k];
};
const lz = (k, fn) => (...a) => MOD[k]?.[fn]?.(...a);   // ações e ajustes pós-tela: só existem depois que a tela abriu
const lzp = (k, fn) => async (...a) => (await carregarMod(k))[fn](...a);
const paginaAcessos = lzp('acessos', 'paginaAcessos');
const acoesAcessos = lz('acessos', 'acoesAcessos');
const paginaBoletos = lzp('boletos', 'paginaBoletos');
const acoesBoletos = lz('boletos', 'acoesBoletos');
const paginaCadastro = lzp('cadastro', 'paginaCadastro');
const acoesCadastro = lz('cadastro', 'acoesCadastro');
const paginaChamados = lzp('chamados', 'paginaChamados');
const paginaTiAcessos = lzp('chamados', 'paginaTiAcessos');
const acoesChamados = lz('chamados', 'acoesChamados');
const paginaFeed = lzp('feed', 'paginaFeed');
const paginaPesquisas = lzp('pesquisas', 'paginaPesquisas');
const acoesPesquisas = lz('pesquisas', 'acoesPesquisas');
const paginaFolhaEquipe = lzp('folhaequipe', 'paginaFolhaEquipe');
const acoesFolhaEquipe = lz('folhaequipe', 'acoesFolhaEquipe');
const acoesFeed = lz('feed', 'acoesFeed');
const paginaFeedbacks = lzp('feedbacks', 'paginaFeedbacks');
const acoesFeedbacks = lz('feedbacks', 'acoesFeedbacks');
const paginaFolha = lzp('folha', 'paginaFolha');
const acoesFolha = lz('folha', 'acoesFolha');
const paginaHead = lzp('head', 'paginaHead');
const acoesHead = lz('head', 'acoesHead');
const paginaInventario = lzp('inventario', 'paginaInventario');
const acoesInventario = lz('inventario', 'acoesInventario');
const posInventario = lz('inventario', 'posInventario');
const paginaMeusFeedbacks = lzp('meus', 'paginaMeusFeedbacks');
const paginaMinhasOcorrencias = lzp('meus', 'paginaMinhasOcorrencias');
const acoesMeus = lz('meus', 'acoesMeus');
const paginaMinhaProd = lzp('minhaprod', 'paginaMinhaProd');
const acoesMinhaProd = lz('minhaprod', 'acoesMinhaProd');
const paginaOcorrenciasTi = lzp('ocorrencias_ti', 'paginaOcorrenciasTi');
const acoesOcorrenciasTi = lz('ocorrencias_ti', 'acoesOcorrenciasTi');
const paginaPromocoes = lzp('promocoes', 'paginaPromocoes');
const acoesPromocoes = lz('promocoes', 'acoesPromocoes');
const paginaRanking = lzp('ranking', 'paginaRanking');
const acoesRanking = lz('ranking', 'acoesRanking');
const paginaRecrutamento = lzp('recrutamento', 'paginaRecrutamento');
const acoesRecrutamento = lz('recrutamento', 'acoesRecrutamento');
const ativarArrastoRs = lz('recrutamento', 'ativarArrastoRs');
const paginaRelatorios = lzp('relatorios', 'paginaRelatorios');
const acoesRelatorios = lz('relatorios', 'acoesRelatorios');
const paginaResultados = lzp('resultados', 'paginaResultados');
const acoesResultados = lz('resultados', 'acoesResultados');
const desenharPotencial = lz('resultados', 'desenharPotencial');
const paginaResumo = lzp('resumo', 'paginaResumo');
const acoesResumo = lz('resumo', 'acoesResumo');
const desenharHoras = lz('resumo', 'desenharHoras');
const paginaSac = lzp('sac', 'paginaSac');
const acoesSac = lz('sac', 'acoesSac');
const paginaSeguranca = lzp('seguranca', 'paginaSeguranca');
const acoesSeguranca = lz('seguranca', 'acoesSeguranca');
const paginaTarefas = lzp('tarefas', 'paginaTarefas');
const acoesTarefas = lz('tarefas', 'acoesTarefas');
const ativarArrasto = lz('tarefas', 'ativarArrasto');
const paginaClass = lzp('vora_class', 'paginaClass');
const acoesClass = lz('vora_class', 'acoesClass');
const posClass = lz('vora_class', 'posClass');
import { paginaFuncionarios, acoesFuncionarios, paginaResumoSuporte, telaAdmissao, ligarAdmissao, ativarMascaras } from './paginas/funcionarios.js';
import { paginaCaixa, acoesCaixa } from './paginas/caixa.js';
import { acoesPagamento, contarPagamentos } from './paginas/pagamento.js';
import { paginaProdutividade, paginaImportacoes, paginaPendencias, acoesProdutividade, ligarArrastar } from './paginas/produtividade.js';

const ROTAS = [
  ['eu', 'Meu perfil', 'lid'], ['minhaequipe', 'Equipe', 'lid'], ['minhaprod', 'Minha produtividade', 'prod'], ['resultados', 'Dashboard', 'star'], ['financeiro', 'Financeiro', 'rel'], ['head', 'Meu perfil', 'lid'], ['caixa', 'Caixa', 'rel'], ['folha', 'Folha', 'check'], ['confirmacao', 'Confirmação salarial', 'check'], ['promocoes', 'Promoções', 'star'], ['pote', 'Pote de ouro', 'star'], ['painel', 'Resumo', 'painel'], ['produtividade', 'Produtividade', 'prod'],
  ['importacoes', 'Importações', 'imp'], ['feedbacks', 'Feedbacks', 'fb'], ['habilidades', 'Habilidades', 'hab'],
  ['ligacoes', 'Ligações', 'audio'], ['tarefas', 'Tarefas', 'check'], ['meusfeedbacks', 'Feedbacks', 'fb'], ['minhasocorrencias', 'Ocorrências', 'qual'], ['qualidade', 'Qualidade e auditorias', 'qual'], ['recrutamento', 'Recrutamento e treinamento', 'lid'], ['treinamento', 'Treinamento', 'hab'], ['class', 'Vora Class', 'hab'], ['documentos', 'Documentos', 'rel'], ['funcionarios', 'Funcionários', 'lid'], ['agente', 'Agentes', 'lid'], ['inventario', 'Inventário', 'box'], ['ponto', 'Meu ponto', 'clock'], ['pontogestao', 'Ponto', 'clock'],
  ['relatorios', 'Relatórios', 'rel'], ['configuracoes', 'Configurações', 'cfg'], ['chamados', 'Chamados', 'cfg'], ['tiacessos', 'Acessos e contas', 'lid'], ['seguranca', 'Segurança', 'cfg'], ['acessosdir', 'Acessos', 'lid'], ['feed', 'Feed', 'fb'], ['pesquisas', 'Pesquisas', 'check'], ['folhaequipe', 'Folha da equipe', 'rel'], ['ranking', 'Ranking de contas', 'star'], ['pediracesso', 'Pedir acesso', 'lid'], ['ocorti', 'Ocorrências', 'qual'], ['sac', 'SAC', 'fb'], ['boletos', 'Boletos e negados', 'check'],
];
const GRUPOS = [
  ['Ponto', ['ponto', 'pontogestao']],
  ['Resultado', ['feed', 'eu', 'minhaequipe', 'minhaprod', 'boletos', 'sac', 'resultados', 'ranking', 'pote', 'head', 'painel', 'produtividade']],
  ['Financeiro', ['folhaequipe', 'financeiro', 'caixa', 'folha', 'confirmacao']],
  ['Pessoas', ['feedbacks', 'eu', 'agente', 'tarefas', 'meusfeedbacks', 'minhasocorrencias', 'ligacoes', 'habilidades', 'qualidade', 'recrutamento', 'treinamento', 'class', 'funcionarios']],
  ['Gestão', ['promocoes', 'documentos', 'inventario', 'importacoes', 'relatorios', 'configuracoes', 'tiacessos', 'chamados', 'seguranca', 'pediracesso']],
];
// setor financeiro: Promoções fica no bloco Financeiro
const GRUPOS_FIN = GRUPOS.map(([g, l]) => [g, g === 'Financeiro' ? [...l, 'promocoes'] : l.filter((h) => h !== 'promocoes')]);
// T.I.: Ponto e logo depois os Chamados (a tela principal)
const GRUPOS_TI = [['Suporte técnico', ['chamados', 'tiacessos', 'inventario']], ['Pessoas', ['feed', 'ocorti', 'tarefas']], ['Gestão', ['documentos']]];

// heads, diretoria e STO: grupos por assunto, que abrem e fecham (o estado fica guardado)
const GRUPOS_GESTAO = [
  ['Ponto', ['ponto']],
  ['Visão geral', ['feed', 'painel', 'resultados', 'ranking', 'head', 'pote', 'documentos']],
  ['Operação', ['produtividade', 'boletos', 'sac', 'pontogestao', 'ligacoes', 'relatorios', 'importacoes']],
  ['Desenvolvimento', ['feedbacks', 'qualidade', 'habilidades', 'class']],
  ['Pessoas', ['eu', 'agente', 'funcionarios', 'recrutamento']],
  ['Financeiro', ['folhaequipe', 'financeiro', 'caixa', 'folha', 'confirmacao', 'promocoes']],
  ['Organização', ['tarefas', 'inventario', 'chamados', 'configuracoes', 'tiacessos', 'seguranca', 'acessosdir', 'pediracesso']],
];
// telas que viraram abas de outra: some do menu quando a principal está liberada e ganha a faixa de abas no topo
const FAMILIAS = [
  ['produtividade', [['produtividade', 'Produtividade'], ['importacoes', 'Importações'], ['alertas', 'Pendências']]],
  ['folha', [['folha', 'Folha'], ['confirmacao', 'Confirmação salarial']]],
  ['painel', [['painel', 'Resumo'], ['pote', 'Pote de ouro']]],
];
const familiaDe = (r) => FAMILIAS.find(([, l]) => l.some(([h]) => h === r));
const pai = (r) => { const f = familiaDe(r); return f && f[0] !== r && pode(f[0]) ? f[0] : null; };
function abasFamilia(r) {
  const f = familiaDe(r); if (!f || !pode(f[0])) return '';
  const l = f[1].filter(([h]) => pode(h)); if (l.length < 2) return '';
  return `<div class="itabs">${l.map(([h, n]) => `<a href="#${h}" class="${r === h ? 'on' : ''}">${n}${h === 'alertas' && ctx.pendencias ? ` · ${ctx.pendencias}` : ''}</a>`).join('')}</div>`;
}
const menuAgrupado = (p) => ['admin', 'lider', 'diretoria'].includes(p.perfil);
const grupoFechado = (g) => { try { return localStorage.getItem('sto.menu.' + g) === '0'; } catch { return false; } };

const AUTO = { tela: Date.now(), rodando: false };   // atualização automática (fim do arquivo)
export const ctx = { sessao: null, perfil: null, escopo: null, rota: 'login', col: localStorage.getItem('sto.col') === '1' };
// rotas do perfil, com os ajustes da diretoria (áreas liberadas ou retiradas)
const pode = (r) => !!ctx.perfil && rotasEfetivas(ctx.perfil.perfil, ctx.ajustes).includes(r);

/* ---------------- telas de acesso ---------------- */
const authWrap = (f) => `<div class="auth"><div class="ah">${LOGO(22)}<span>Acesso restrito</span></div><div class="am">${f}</div><div class="af"><span>VORA Group · uso interno</span></div></div>`;
const regrasHTML = (id) => `<ul class="pwr" id="${id}">${REGRAS.map(([k, t]) => `<li data-r="${k}">${t}</li>`).join('')}<li data-r="eq">As duas senhas iguais</li></ul>`;
const atualizaRegras = (ul, p, p2) => {
  if (!ul) return;
  REGRAS.forEach(([k, , f]) => ul.querySelector(`[data-r=${k}]`).classList.toggle('ok', f(p)));
  ul.querySelector('[data-r=eq]').classList.toggle('ok', !!p && p === p2);
};
const senhaValida = (p) => REGRAS.every(([, , f]) => f(p));

const telaNaoConfigurado = () => authWrap(`<div><h2>Sistema em configuração</h2><p class="lead">A conexão com o banco de dados ainda não foi ativada nesta publicação.</p></div>`);

/* campo de senha com o "olhinho" para mostrar ou esconder o que foi digitado */
const OLHO = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const OLHO_X = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7a10.4 10.4 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
const campoSenha = (id, auto) => `<span class="pwdw"><input type="password" id="${id}" autocomplete="${auto}" required><button type="button" class="olho" data-olho="${id}" aria-label="Mostrar senha" title="Mostrar senha">${OLHO}</button></span>`;
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-olho]'); if (!b) return;
  const i = document.getElementById(b.dataset.olho); if (!i) return;
  const ver = i.type === 'password'; i.type = ver ? 'text' : 'password';
  b.innerHTML = ver ? OLHO_X : OLHO; b.setAttribute('aria-label', ver ? 'Esconder senha' : 'Mostrar senha'); b.title = b.getAttribute('aria-label'); i.focus();
});

const telaLogin = () => authWrap(`<form id="flogin" autocomplete="on"><div><h2>Entrar</h2><p class="lead">Use o nome e a senha da sua conta.</p></div>
<label class="f">Nome<input type="text" id="lnome" autocomplete="username" required></label>
<label class="f">Senha${campoSenha('lsenha', 'current-password')}</label>
<div class="err" id="lerr"></div><button class="btn p" type="submit">Entrar</button>
<p class="hint">Esqueceu a senha? Peça um link de redefinição à administradora do STO.</p></form>`);

async function telaPrimeiroAcesso(token) {
  const { data, error } = await sb.rpc('ver_convite', { p_token: token });
  const cv = data?.[0];
  if (error || !cv) return authWrap(`<div><h2>Link inválido</h2><p class="lead">Confira se copiou o link completo ou peça um novo à administradora do STO.</p></div>`);
  if (!cv.valido) return authWrap(`<div><h2>Link expirado ou já usado</h2><p class="lead">Cada link vale uma vez, por 24 horas. Peça um novo à administradora do STO.</p></div>`);
  const redef = cv.tipo === 'redefinicao';
  const rot = PERFIS[cv.perfil].nome + (cv.equipe ? ' · ' + esc(cv.equipe) : '') + (cv.reserva ? ' (reserva)' : '');
  return authWrap(`<form id="fpa" data-token="${esc(token)}" data-redef="${redef ? 1 : ''}"><div><h2>${redef ? 'Nova senha' : 'Criar sua conta'}</h2><p class="lead">Link de uso único, válido por 24 horas.</p></div>
${redef ? '' : `<div class="pacc"><span>Este link cria uma conta de</span><b>${rot}</b></div>
<label class="f">Nome<input type="text" id="pnome" autocomplete="username" required></label>`}
<label class="f">Senha${campoSenha('ps1', 'new-password')}</label>
<label class="f">Confirmar senha${campoSenha('ps2', 'new-password')}</label>
${regrasHTML('pwr1')}
<div class="err" id="perr"></div><button class="btn p" type="submit">${redef ? 'Salvar nova senha' : 'Criar minha conta'}</button>
${redef ? '' : '<p class="hint">O nome informado é o que você usará para entrar.</p>'}</form>`);
}

/* ---------------- estrutura com menu ---------------- */
function shell(corpo) {
  const p = ctx.perfil;
  const ITEM = ([h, n0, i]) => { const n = h === 'eu' && p.perfil !== 'agente' ? 'Perfil do agente' : h === 'qualidade' && p.perfil === 'suporte' ? 'Ocorrências' : n0; return `<a href="#${h}" title="${n}" class="${ctx.rota === h || pai(ctx.rota) === h ? 'on' : ''}">${ic(i)}<span>${n}</span>${h === 'ligacoes' && ctx.naoOuvidas ? `<span class="bd">${ctx.naoOuvidas}</span>` : ''}${h === 'funcionarios' && ctx.admPend ? `<span class="bd">${ctx.admPend}</span>` : ''}${h === 'produtividade' && ctx.pendencias ? `<span class="bd">${ctx.pendencias}</span>` : ''}${((h === 'head' && ctx.perfil.perfil !== 'agente') || (h === 'eu' && ctx.perfil.perfil === 'agente')) && ctx.pagamentos ? `<span class="bd">${ctx.pagamentos}</span>` : ''}</a>`; };
  return `<div class="mbar"><button id="mopen" aria-label="Abrir menu">${ic('menu')}</button>${LOGO(20)}<span class="sp"></span><button class="sino" data-sino aria-label="Notificações de hoje" title="Notificações de hoje"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 20a1.9 1.9 0 0 0 3.4 0"/></svg><span class="sinobd" hidden></span></button></div>
 <div class="shell ${ctx.col ? 'col' : ''}"><aside class="side" id="side"><div class="brand"><span class="bfull">${LOGO(26)}</span><span class="bmini" aria-label="VORA STO"><svg viewBox="0 0 36 36" width="30" height="30" aria-hidden="true"><path d="M24.6 6.6A13.2 13.2 0 1 1 11.4 6.6" fill="none" stroke="#FF5A3C" stroke-width="5" stroke-linecap="round"/><circle cx="18" cy="4.6" r="2.8" fill="#F4F1EC"/></svg></span><button class="sino" data-sino aria-label="Notificações de hoje" title="Notificações de hoje"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 20a1.9 1.9 0 0 0 3.4 0"/></svg><span class="sinobd" hidden></span></button><button class="colb" id="colbtn" aria-label="${ctx.col ? 'Expandir menu' : 'Recolher menu'}" title="${ctx.col ? 'Expandir menu' : 'Recolher menu'}">${ic('chev', 18)}</button></div>
 <nav class="nav ${menuAgrupado(p) ? 'agr' : ''}">${(menuAgrupado(p) ? GRUPOS_GESTAO : p.perfil === 'ti' ? GRUPOS_TI : p.perfil === 'financeiro' ? GRUPOS_FIN : GRUPOS).map(([gn, hs]) => {
    const it = (menuAgrupado(p) || p.perfil === 'ti' ? hs.map((h) => ROTAS.find((r) => r[0] === h)).filter(Boolean) : ROTAS.filter(([h]) => hs.includes(h))).filter(([h]) => pode(h) && !pai(h) && (ctx.pontoAtivo || !(h === 'ponto' || (h === 'pontogestao' && p.perfil !== 'admin'))) && !(h === 'eu' && (gn === 'Resultado') !== (p.perfil === 'agente')) && !(h === 'agente' && !['financeiro', 'suporte'].includes(p.perfil)));
    if (!it.length) return '';
    if (menuAgrupado(p)) {
      const ativo = it.some(([h]) => ctx.rota === h || pai(ctx.rota) === h), fech = !ativo && grupoFechado(gn);
      const bd = it.some(([h]) => (h === 'ligacoes' && ctx.naoOuvidas) || (h === 'funcionarios' && ctx.admPend) || (h === 'produtividade' && ctx.pendencias) || (h === 'head' && ctx.pagamentos));
      return `<div class="ngw ${fech ? 'fech' : ''}"><button class="ngb" data-ngrupo="${esc(gn)}" aria-expanded="${!fech}"><span>${gn}</span>${fech && bd ? '<i class="ngdot" aria-label="tem pendência"></i>' : ''}<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button><div class="ngi">` + it.map(ITEM).join('') + '</div></div>';
    }
    return `<div class="ng">${gn}</div>` + it.map(ITEM).join('');
  }).join('')}</nav>
 <div class="me"><span class="av">${esc(ini(p.nome))}</span><div><b>${esc(p.nome)}</b><span>${PERFIS[p.perfil].nome}${p.reserva ? ' · reserva' : ''}</span></div>${p.perfil === 'admin' && !demoAtivo() ? '<button id="verComo" title="Ver as telas de outro perfil com dados fictícios">Ver como</button>' : ''}<button id="vertour" title="Ver o tour do sistema">Tour</button><button id="sair">Sair</button></div></aside>
 <main class="main">${corpo}</main></div>`;
}

const emConstrucao = (nome) => `<div class="top"><div><h1>${esc(nome)}</h1></div></div>
<div class="card"><p>Este módulo está sendo migrado da prévia para o sistema com dados reais e entra nas próximas etapas.</p></div>`;

async function pagina(r) {
  if (ctx.perfil) iniciarRelampago(ctx);   // cronômetro: contagem para todos; relógio para soltar no STO e no suporte
  // o chat foi retirado do sistema (dez/2026): nada de janela flutuante nem conexão em tempo real
  if (r === 'configuracoes') {
    const tab = ctx.tabCfg || 'cad';
    const tabs = `<div class="tabs" id="tcfg">${[['cad', 'Agentes, ramais e nomes'], ['ac', 'Acessos e planilha']].map(([k, n]) => `<button data-v="${k}" class="${tab === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    return `<div class="top"><div><h1>Configurações</h1></div></div>${tabs}${tab === 'cad' ? await paginaCadastro() : await paginaAcessos(ctx)}`;
  }
  if (r === 'resultados') return paginaResultados(ctx);
  if (r === 'painel') return ctx.perfil.perfil === 'suporte' ? paginaResumoSuporte(ctx) : paginaResumo(ctx);
  if (r === 'funcionarios') return paginaFuncionarios(ctx);
  if (r === 'minhaequipe') return paginaMinhaEquipe(ctx);
  if (r === 'minhaprod') return paginaMinhaProd(ctx);
  if (r === 'inventario') return paginaInventario(ctx);
  if (r === 'ponto') return paginaMeuPonto(ctx);
  if (r === 'pontogestao') return paginaPonto(ctx);
  if (r === 'treinamento') return paginaTreinamento(ctx);
  if (r === 'class') return paginaClass(ctx);
  if (r === 'chamados') return paginaChamados(ctx);
  if (r === 'boletos') return paginaBoletos(ctx);
  if (r === 'sac') return paginaSac(ctx);
  if (r === 'tiacessos') return paginaTiAcessos(ctx);
  if (r === 'seguranca') return paginaSeguranca(ctx);
  if (r === 'feed') return paginaFeed(ctx);
  if (r === 'pesquisas') return paginaPesquisas(ctx);
  if (r === 'folhaequipe') return paginaFolhaEquipe(ctx);
  if (r === 'ranking') return paginaRanking(ctx);
  if (r === 'pediracesso') return paginaPedirAcesso(ctx);
  if (r === 'acessosdir') return paginaAcessosDir(ctx);
  if (r === 'ocorti') return paginaOcorrenciasTi(ctx);
  if (r === 'documentos') return paginaDocumentos(ctx);
  if (r === 'meusfeedbacks') return paginaMeusFeedbacks(ctx);
  if (r === 'minhasocorrencias') return paginaMinhasOcorrencias(ctx);
  if (r === 'feedbacks') return paginaFeedbacks(ctx);
  if (r === 'qualidade') return paginaQualidade(ctx);
  if (r === 'habilidades') return paginaHabilidades(ctx);
  if (r === 'agente') return paginaAgente(ctx);
  if (r === 'relatorios') return paginaRelatorios(ctx);
  if (r === 'ligacoes') return paginaLigacoes(ctx);
  if (r === 'head') return paginaHead(ctx);
  if (r === 'eu') {
    // veio do treinamento e foi contratado: ficha de admissão para preencher no topo do Meu perfil
    const adm = ctx.perfil.perfil === 'agente' && ctx.perfil.candidato_id ? (await sb.rpc('admissao_pendente').then((x) => x.data, () => false)) : false;
    const faixa = adm ? `<div class="card mb" style="border:2px solid var(--co)"><div class="row" style="gap:12px;flex-wrap:wrap"><div style="flex:1;min-width:220px"><h2 style="margin:0">Parabéns, você foi aprovado(a)!</h2><div class="sm mut">Preencha a sua ficha de contratação para concluir a admissão.</div></div><button class="btn p" id="minhaadm">Preencher ficha de contratação</button></div></div>` : '';
    return faixa + await paginaEu(ctx);
  }
  if (r === 'tarefas') return paginaTarefas(ctx);
  if (r === 'financeiro') return paginaFinanceiro(ctx);
  if (r === 'promocoes') return paginaPromocoes(ctx);
  if (r === 'pote') return paginaPote(ctx);
  if (r === 'recrutamento') return paginaRecrutamento(ctx);
  if (r === 'folha') return paginaFolha(ctx);
  if (r === 'confirmacao') return paginaFolha(ctx, 'confirmacao');
  if (r === 'caixa') return paginaCaixa(ctx);
  if (r === 'produtividade') return paginaProdutividade(ctx);
  if (r === 'importacoes' || r === 'alertas') {
    const abas = abasFamilia(r) || `<div class="itabs"><a href="#importacoes" class="${r === 'importacoes' ? 'on' : ''}">Importações</a><a href="#alertas" class="${r === 'alertas' ? 'on' : ''}">Pendências${ctx.pendencias ? ` · ${ctx.pendencias}` : ''}</a></div>`;
    const corpo = await (r === 'importacoes' ? paginaImportacoes(ctx) : paginaPendencias(ctx));
    return corpo.includes('<!--abas-->') ? corpo.replace('<!--abas-->', abas) : abas + corpo;
  }
  return emConstrucao(ROTAS.find(([h]) => h === r)?.[1] || 'STO');
}

/* ---------------- roteamento ---------------- */
function lerHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [rota, qs] = h.split('?');
  return { rota: rota || '', params: new URLSearchParams(qs || '') };
}

async function carregarPerfil() {
  const { data: { session } } = await sb.auth.getSession();
  ctx.sessao = session;
  ctx.perfil = null;
  if (!session) return;
  // mudanças de setor com data de hoje (ex.: agente que passa para o T.I.) entram antes de ler o perfil
  if (!demoAtivo() && Date.now() - (+sessionStorage.getItem('sto.mov') || 0) > 600e3) { sessionStorage.setItem('sto.mov', Date.now()); await sb.rpc('aplicar_movimentos').then(() => {}, () => {}); }
  const { data } = await sb.from('perfis').select('*').eq('id', session.user.id).maybeSingle();
  if (data && data.ativo) ctx.perfil = data;
  ctx.escopo = null; ctx.equipeLider = null;
  if (ctx.perfil?.perfil === 'lider' && ctx.perfil.lideranca_id) {
    const { data: l } = await sb.from('liderancas').select('equipe_id').eq('id', ctx.perfil.lideranca_id).maybeSingle();
    ctx.equipeLider = l?.equipe_id || null;
  }
  if (ctx.perfil?.perfil === 'closer' && ctx.perfil.agente_id) {
    const { data: ag } = await sb.from('agentes').select('escopo_equipe_id').eq('id', ctx.perfil.agente_id).maybeSingle();
    ctx.escopo = ag?.escopo_equipe_id || null;
  }
}

export async function render() {
  const app = $('#app');
  if (!configurado) { app.innerHTML = telaNaoConfigurado(); fixLogos(); return; }
  const { rota, params } = lerHash();
  if (rota === 'admissao') { ctx.rota = rota; const tk = params.get('t') || ''; app.innerHTML = await telaAdmissao(tk); fixLogos(); ativarMascaras(); ligarAdmissao(tk); return; }
  if (rota === 'primeiro-acesso') { ctx.rota = rota; app.innerHTML = await telaPrimeiroAcesso(params.get('t') || ''); fixLogos(); return; }
  if (rota === 'apresentacao' && ctx.perfil) {
    ctx.rota = rota; const v = await telaApresentacao(params.get('m') || '', ctx); app.innerHTML = v.html; v.ligar?.();
    // aberta numa aba nova a partir do sistema: "Voltar" fecha esta aba e volta para a que estava
    app.querySelector('[data-apvolta]')?.addEventListener('click', (e) => { if (window.opener && !window.opener.closed) { e.preventDefault(); window.close(); } });
    return;
  }
  if (!ctx.perfil) { ctx.rota = 'login'; app.innerHTML = telaLogin(); fixLogos(); $('#lnome')?.focus(); return; }
  // virou agente com a senha gerada do treinamento: cria a própria senha antes de tudo
  if (ctx.perfil.trocar_senha && ctx.perfil.perfil !== 'candidato') { ctx.rota = 'novasenha'; app.innerHTML = telaNovaSenha(ctx); fixLogos(); ligarNovaSenha(ctx); return; }
  // agente recém-aprovado no treinamento: ficha de admissão e questionário de conexão antes de usar o sistema
  if (ctx.entradaOk !== ctx.perfil.id && ctx.perfil.perfil === 'agente' && ctx.perfil.candidato_id) {
    const pend = await pendenciasDeEntrada(ctx).catch(() => null);
    if (pend) { ctx.rota = 'boasvindas'; app.innerHTML = await telaBoasVindas(ctx, pend); fixLogos(); ligarBoasVindas(ctx, render); return; }
    ctx.entradaOk = ctx.perfil.id;
  }
  const anterior = ctx.rota;
  if (rota === 'liderancas' || rota === 'equipes') { history.replaceState(null, '', '#feedbacks'); return render(); }
  // quem bate ponto e ainda tem batida pendente hoje entra direto em Meu ponto
  // independentes entre si: em paralelo (antes eram 4 idas ao banco em fila a cada tela)
  const [pa] = await Promise.all([pontoAtivo().catch(() => false), carregarTitulos().catch(() => {}), carregarAjustes(ctx).catch(() => (ctx.ajustes = []))]);
  ctx.pontoAtivo = pa;
  const pb = await proximaBatida(ctx).catch(() => null);
  const rotaIni = !rota && pb?.prox && pode('ponto') ? 'ponto' : rota;
  // área sensível sem acesso: vai para Pedir acesso com a área marcada
  const bloq = !pode(rotaIni) && CONTROLADOS.includes(ctx.perfil.perfil) && areaDaRota(rotaIni);
  if (bloq) pedirArea(bloq);
  ctx.rota = pode(rotaIni) ? rotaIni : bloq ? 'pediracesso' : (PERFIS[ctx.perfil?.perfil]?.rotas[0] || 'resultados');
  if (ctx.perfil && rota !== ctx.rota) history.replaceState(null, '', '#' + ctx.rota);
  const mesma = anterior === ctx.rota;
  const y = window.scrollY, ym = document.querySelector('.main')?.scrollTop || 0;
  if (!mesma) app.innerHTML = shell('<div class="card">Carregando…</div>');   // na mesma tela, mantém o conteúdo até o novo chegar
  const contagem = ctx.perfil.perfil === 'suporte' ? sb.from('funcionarios').select('id', { count: 'exact', head: true }).eq('status', 'pendente').then(({ count }) => { ctx.admPend = count || 0; })
    : ctx.perfil.perfil === 'admin' ? sb.from('apuracao_pendencias').select('*', { count: 'exact', head: true }).then(({ count }) => { ctx.pendencias = count || 0; }) : null;
  const [corpo, nao, pg, pm] = await Promise.all([pagina(ctx.rota).catch((e) => `<div class="card"><h2>Não foi possível abrir esta tela</h2><p class="sm mut">${String(e?.message || e).replace(/[<>&]/g, '')}</p><button class="btn p" onclick="location.reload()">Recarregar</button></div>`).then(async (c) => { if (contagem) await contagem.catch(() => {}); return ['importacoes', 'alertas'].includes(ctx.rota) ? c : abasFamilia(ctx.rota) + c; }), contarNaoOuvidas(ctx).catch(() => 0), contarPagamentos(ctx).catch(() => 0), pendenciasMes(ctx).catch(() => [])]);
  if (contagem) await contagem.catch(() => {});
  ctx.naoOuvidas = nao; ctx.pagamentos = pg; ctx.pendMes = pm;
  const fp = await faixaPonto(ctx, pb).catch(() => '');
  app.innerHTML = shell(faixaDemo() + fp + faixaPendencias(pm) + corpo);
  setDonoNotif(ctx.perfil.id);
  if (pm.length && !tourPendente(ctx.perfil)) avisarPendencias(ctx, pm);
  if (!tourPendente(ctx.perfil)) avisoPote(ctx).catch(() => {});
  // comemorações: confere no máximo a cada 10 min (não a cada troca de tela)
  if (!tourPendente(ctx.perfil) && Date.now() - (ctx.festaEm || 0) > 600e3) { ctx.festaEm = Date.now(); conferirAniversario(ctx).catch(() => {}); conferirLider(ctx).catch(() => {}); conferirPote(ctx).catch(() => {}); }
  if (mesma) { window.scrollTo(0, y); const m = document.querySelector('.main'); if (m) m.scrollTop = ym; } else window.scrollTo(0, 0);
  AUTO.tela = Date.now();
  if (tourPendente(ctx.perfil) && !document.getElementById('tour')) setTimeout(() => !document.getElementById('tour') && iniciarTour(ctx, rotuloTour), 600);
  if (ctx.rota === 'resultados') desenharPotencial();
  if (ctx.rota === 'painel') desenharHoras();
  posInventario(ctx);
  posClass(ctx, render);
  fixLogos();
}

/* ---------------- eventos ---------------- */
document.addEventListener('submit', (e) => { if (e.target.id === 'pqf') acoesPesquisas(e, ctx, render); if (e.target.id === 'sgbusca') acoesSeguranca(e, ctx, render); if (e.target.id === 'ftata') acoesTreinamento(e, ctx, render); if (e.target.id === 'vqform') acoesClass(e, ctx, render); });
document.addEventListener('submit', async (e) => {
  const f = e.target;
  if (f.id === 'flogin') {
    e.preventDefault();
    const nome = $('#lnome').value, senha = $('#lsenha').value, err = $('#lerr');
    err.textContent = '';
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: emailDe(loginDe(nome)), password: senha });
    btn.disabled = false;
    if (error) { err.textContent = /banned/i.test(error.message || '') || error.code === 'user_banned' ? 'Conta sem acesso ativo. Fale com a administradora do STO.' : 'Nome ou senha incorretos.'; return; }
    await carregarPerfil();
    if (!ctx.perfil) { await sb.auth.signOut(); err.textContent = 'Conta sem acesso ativo. Fale com a administradora do STO.'; return; }
    location.hash = ctx.perfil?.perfil === 'suporte' ? 'painel' : ctx.perfil?.perfil === 'ti' ? 'chamados' : 'resultados'; render();
    return;
  }
  if (f.id === 'fpa') {
    e.preventDefault();
    const err = $('#perr'), redef = !!f.dataset.redef;
    const nome = redef ? '' : $('#pnome').value.trim();
    const s1 = $('#ps1').value, s2 = $('#ps2').value;
    if (!redef && nome.length < 3) return (err.textContent = 'Informe seu nome.');
    if (!senhaValida(s1)) return (err.textContent = 'A senha ainda não atende aos critérios.');
    if (s1 !== s2) return (err.textContent = 'As senhas não conferem.');
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true; err.textContent = '';
    if (await senhaVazada(s1)) { btn.disabled = false; return (err.textContent = AVISO_VAZADA); }
    const { data, error } = await sb.functions.invoke('aceitar-convite', { body: { token: f.dataset.token, nome, senha: s1 } });
    let msg = data?.erro;
    if (error && !msg) { try { msg = (await error.context.json()).erro; } catch { msg = 'Não foi possível concluir agora. Tente de novo.'; } }
    if (msg) { btn.disabled = false; err.textContent = msg; return; }
    const { error: e2 } = await sb.auth.signInWithPassword({ email: emailDe(loginDe(data.nome || nome)), password: s1 });
    if (e2) { location.hash = 'login'; render(); toast('Conta pronta. Entre com seu nome e senha.'); return; }
    await carregarPerfil();
    location.hash = ctx.perfil?.perfil === 'suporte' ? 'painel' : ctx.perfil?.perfil === 'ti' ? 'chamados' : 'resultados'; render();
    toast(redef ? 'Senha alterada.' : 'Conta criada. O link foi invalidado.');
    return;
  }
  acoesAcessos(e, ctx, render);
  acoesProdutividade(e, ctx, render);
});

document.addEventListener('input', (e) => {
  acoesPesquisas(e, ctx, render); acoesTreinamento(e, ctx, render); acoesClass(e, ctx, render); acoesDocumentos(e, ctx, render);
  acoesCaixa(e, ctx, render);
  acoesLigacoes(e, ctx, render); acoesHead(e, ctx, render); acoesEu(e, ctx, render); acoesInventario(e, ctx, render); acoesMeuPonto(e, ctx, render); acoesPonto(e, ctx, render);
  if (e.target.id === 'ps1' || e.target.id === 'ps2') { atualizaRegras($('#pwr1'), $('#ps1').value, $('#ps2').value); if ($('#perr')) $('#perr').textContent = ''; }
});

document.addEventListener('click', async (e) => {
  const t = e.target.closest('button,a,[data-close],[data-pag],[data-mv],[data-ficha],[data-fnp],[data-rsc],[data-fu],[data-mfb],[data-moc],[data-iv],[data-pgver],[data-fsver],[data-vdet],[data-feag],summary');
  if (!t) return;
  if (t.matches('[data-close]') || cliqueNoFundo(e)) { closeM(); return; }
  if (t.id === 'minhaadm') {
    const { data: tk, error } = await sb.rpc('minha_admissao');
    if (error || !tk) return toast(error?.message || 'A ficha já foi enviada.');
    location.hash = 'admissao?t=' + tk; return;
  }
  if (t.id === 'sair' && demoAtivo()) return sairDemo();
  if (t.id === 'sair') { esquecerTelas(); await sb.auth.signOut(); esquecerAjustes(); ctx.perfil = null; location.hash = 'login'; render(); return; }
  if (t.id === 'colbtn') { ctx.col = !ctx.col; localStorage.setItem('sto.col', ctx.col ? '1' : '0'); document.querySelector('.shell')?.classList.toggle('col', ctx.col); return; }
  if (t.id === 'mopen') { $('#side')?.classList.toggle('open'); return; }
  if (t.dataset.ngrupo) {
    const w = t.closest('.ngw'), fech = !w.classList.contains('fech');
    w.classList.toggle('fech', fech); t.setAttribute('aria-expanded', String(!fech));
    try { localStorage.setItem('sto.menu.' + t.dataset.ngrupo, fech ? '0' : '1'); } catch { /* ignora */ }
    return;
  }
  if (ctx.rota === 'configuracoes' && ctx.perfil?.perfil === 'admin') {
    if (t.closest('#tcfg') && t.dataset.v) { ctx.tabCfg = t.dataset.v; render(); return; }
    if ((ctx.tabCfg || 'cad') === 'cad') { acoesCadastro(e, render); return; }
  }
  acoesAcessos(e, ctx, render);
  acoesProdutividade(e, ctx, render);
  acoesResultados(e, ctx, render);
  acoesResumo(e, ctx, render);
  acoesFeedbacks(e, ctx, render);
  acoesQualidade(e, ctx, render);
  acoesHabilidades(e, ctx, render);
  acoesAgente(e, ctx, render);
  acoesRelatorios(e, ctx, render);
  acoesEquipes(e);
  acoesLigacoes(e, ctx, render);
  acoesHead(e, ctx, render);
  acoesEu(e, ctx, render);
  acoesTarefas(e, ctx, render);
  acoesFinanceiro(e, ctx, render);
  acoesPromocoes(e, ctx, render);
  acoesPote(e, ctx, render);
  acoesRecrutamento(e, ctx, render);
  acoesFuncionarios(e, ctx, render);
  acoesMeus(e, ctx, render);
  acoesTreinamento(e, ctx, render); acoesClass(e, ctx, render); acoesChamados(e, ctx, render); acoesBoletos(e, ctx, render); acoesSac(e, ctx, render);
  acoesDocumentos(e, ctx, render);
  acoesMinhaProd(e, ctx, render);
  acoesInventario(e, ctx, render);
  acoesMeuPonto(e, ctx, render); acoesPonto(e, ctx, render);
  acoesEvolucao(e, render);
  acoesFolha(e, ctx, render);
  acoesCaixa(e, ctx, render); acoesSeguranca(e, ctx, render); acoesOcorrenciasTi(e, ctx, render);
  acoesPagamento(e, ctx, render); acoesAcessosDir(e, ctx, render); acoesFeed(e, ctx, render); acoesPesquisas(e, ctx, render); acoesRanking(e, ctx, render); acoesFolhaEquipe(e, ctx, render);
});
document.addEventListener('change', (e) => { acoesFolhaEquipe(e, ctx, render); acoesPesquisas(e, ctx, render); acoesRanking(e, ctx, render); acoesSeguranca(e, ctx, render); acoesTreinamento(e, ctx, render); acoesClass(e, ctx, render); acoesDocumentos(e, ctx, render); acoesCaixa(e, ctx, render); acoesLigacoes(e, ctx, render); acoesHead(e, ctx, render); acoesEu(e, ctx, render); acoesTarefas(e, ctx, render); acoesFinanceiro(e, ctx, render); acoesPromocoes(e, ctx, render); acoesPote(e, ctx, render); acoesRecrutamento(e, ctx, render); acoesFuncionarios(e, ctx, render); acoesFolha(e, ctx, render); acoesProdutividade(e, ctx, render); acoesResultados(e, ctx, render); acoesResumo(e, ctx, render); acoesHabilidades(e, ctx, render); acoesAgente(e, ctx, render); acoesRelatorios(e, ctx, render); acoesInventario(e, ctx, render); acoesMeuPonto(e, ctx, render); acoesPonto(e, ctx, render); });
// fecha a janela só com clique de verdade no fundo: arrastar para selecionar texto e soltar fora não fecha
let ovDown = null;
document.addEventListener('mousedown', (e) => { ovDown = e.target; }, true);
document.addEventListener('touchstart', (e) => { ovDown = e.target; }, true);
const cliqueNoFundo = (e) => e.target.id === 'ov' && ovDown?.id === 'ov';
$('#ov').addEventListener('click', (e) => { if (cliqueNoFundo(e)) closeM(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeM(); else if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.fq[data-ficha]')) { e.preventDefault(); acoesEquipes(e); } });
window.addEventListener('hashchange', render);

/* início */
(async () => {
  if (configurado) {
    if (demoAtivo()) await sb.auth.signInWithPassword({ email: 'demo@demo', password: 'demo' });
    await carregarPerfil();
    ligarArrastar(ctx, render);
    sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') { ctx.perfil = null; render(); } });
  }
  render();
})();

/* ---------------- atualização automática ----------------
   A cada minuto confere se chegou algo novo (avisos.js) e mostra em pop-up.
   A cada 3 minutos a tela aberta busca os dados de novo, sem atrapalhar quem está digitando ou com uma janela aberta. */
const ocupado = () => !ctx.perfil || ['login', 'primeiro-acesso', 'admissao', 'apresentacao', 'boasvindas', 'novasenha'].includes(ctx.rota) || document.hidden
  || $('#ov')?.classList.contains('on') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
async function novidades() {
  if (!ctx.perfil || document.hidden || AUTO.rodando) return;
  try { await conferirAvisos(ctx, contarPagamentos); } catch { /* sem rede: tenta no próximo minuto */ }
}
async function atualizarTela() {
  if (AUTO.rodando || ocupado() || document.hidden) return;
  AUTO.rodando = true; try { await render(); AUTO.tela = Date.now(); } finally { AUTO.rodando = false; }
}
setInterval(novidades, 120e3);   // avisos novos: a cada 2 min (antes 1 min)
// faixa "Bater ponto": aparece 10 min antes da batida prevista; confere a cada minuto
setInterval(async () => {
  if (!ctx.pontoAtivo || !BATEM.includes(ctx.perfil?.perfil) || ocupado() || AUTO.rodando) return;
  const deve = await faixaDeveAparecer(ctx).catch(() => !!ctx.faixaOn);
  if (deve !== !!ctx.faixaOn) atualizarTela();
}, 60e3);
setInterval(() => { if (ctx.perfil && !AUTO.rodando) vigiarChamados(ctx, render).catch(() => {}); }, 15e3);   // só T.I. e financeiro consultam (a função sai cedo para os outros)
setTimeout(() => { if (ctx.perfil) vigiarChamados(ctx, render).catch(() => {}); }, 4e3);
setTimeout(novidades, 8e3);   // primeira conferência logo depois de entrar (ex.: volta de férias amanhã)
setInterval(() => { if (Date.now() - AUTO.tela >= 180e3) atualizarTela(); }, 30e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - AUTO.tela > 60e3) { atualizarTela(); novidades(); } });

const rotuloTour = (r, a) => a.textContent.trim();
/* sininho: painel com as notificações do dia, opção de limpar */
function painelSino(btn) {
  const aberto = document.getElementById('sinop'); if (aberto) { aberto.remove(); return; }
  const lst = lerNotif(), r = btn.getBoundingClientRect(), el = document.createElement('div');
  el.id = 'sinop'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Notificações de hoje');
  el.innerHTML = `<div class="row" style="gap:8px"><b>Notificações de hoje</b><span class="sp"></span>${lst.length ? '<button class="lgh" id="sinolimpa">Limpar</button>' : ''}</div>
    ${lst.length ? `<div class="sinol">${lst.map((n, i) => `<button class="sinoi ${n.lida ? '' : 'nova'}" data-sinoi="${i}"><span class="sm mut">${esc(n.h)}</span><span><b class="sm">${esc(n.t)}</b>${n.x ? `<span class="sm">${esc(n.x)}</span>` : ''}</span></button>`).join('')}</div>`
      : '<div class="empty sm" style="padding:22px 8px">Nenhuma notificação hoje.</div>'}`;
  document.body.appendChild(el);
  const w = el.offsetWidth; el.style.top = Math.min(r.bottom + 8, innerHeight - el.offsetHeight - 8) + 'px';
  el.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
  marcarLidas();
  el.querySelector('#sinolimpa')?.addEventListener('click', () => { limparNotif(); el.remove(); });
  el.querySelectorAll('[data-sinoi]').forEach((b) => b.addEventListener('click', () => { const n = lst[+b.dataset.sinoi]; el.remove(); if (n?.r) location.hash = n.r; }));
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-sino]'); if (b) { e.stopPropagation(); return painelSino(b); }
  const p = document.getElementById('sinop'); if (p && !p.contains(e.target)) p.remove();
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.getElementById('sinop')?.remove(); });
/* modo demonstração: faixa no topo para trocar de perfil ou sair */
function faixaDemo() {
  const d = demoAtivo(); if (!d) return '';
  return `<div class="demof"><b>Demonstração</b><span>dados fictícios · nada aqui vai para o banco</span><span class="sp"></span>
    <label>Ver como <select id="demoSel">${PERFIS_DEMO.map(([k, n]) => `<option value="${k}" ${k === d ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <button class="btn s" id="demoSair">Voltar para o meu perfil</button></div>`;
}
document.addEventListener('change', (e) => { if (e.target.id === 'demoSel') entrarDemo(e.target.value); });
document.addEventListener('click', (e) => {
  if (e.target.closest('#demoSair')) return sairDemo();
  if (!e.target.closest('#verComo') || ctx.perfil?.perfil !== 'admin') return;
  modal(`<h2>Ver como outro perfil</h2><p class="sm mut" style="margin-top:0">Abre as telas do perfil escolhido com dados fictícios, só neste navegador. Nada é gravado no banco e os dados reais não aparecem. Para voltar, use "Voltar para o meu perfil" na faixa do topo.</p>
    <div class="demog">${PERFIS_DEMO.map(([k, n]) => `<button class="btn" data-demo="${k}">${n}</button>`).join('')}</div>`);
  document.querySelectorAll('[data-demo]').forEach((b) => b.addEventListener('click', () => entrarDemo(b.dataset.demo)));
});
document.addEventListener('click', (e) => {
  if (e.target.closest('#vertour')) return iniciarTour(ctx, rotuloTour);
  const m = e.target.closest('[data-mcfg]'); if (!m) return;
  const x = ctx.pendMes?.[+m.dataset.mcfg]; if (!x) return;
  if (x.acao === 'du') formDiasUteis(x.mes, render); else location.hash = x.rota;
});

ativarMascaras();
datasBR();

/* dica ao passar o mouse em qualquer elemento com data-tip (calendário da ficha, meta por equipe…) */
{
  const tip = document.createElement('div'); tip.className = 'dtip'; document.body.appendChild(tip);
  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest?.('[data-tip]'); if (!el || !el.dataset.tip) return;
    tip.textContent = el.dataset.tip; tip.style.display = 'block';
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8) + 'px';
    tip.style.top = (r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8) + 'px';
  });
  document.addEventListener('mouseout', (e) => { const el = e.target.closest?.('[data-tip]'); if (el && !el.contains(e.relatedTarget)) tip.style.display = 'none'; });
  addEventListener('scroll', () => { tip.style.display = 'none'; }, true);
}

/* versão nova publicada: quem deixa o sistema aberto por dias continuava na versão antiga.
   A cada 5 min confere se o site mudou; se mudou, recarrega sozinho quando não há janela aberta
   (ou mostra a faixa para atualizar). */
(function vigiarVersao() {
  const atual = document.querySelector('script[type="module"][src]')?.getAttribute('src');
  if (!atual || !/\/assets\//.test(atual)) return;   // em desenvolvimento não há versão para comparar
  let avisado = false;
  const conferir = async () => {
    try {
      const html = await (await fetch(location.pathname + '?v=' + Date.now(), { cache: 'no-store' })).text();
      const nova = html.match(/<script[^>]+type="module"[^>]+src="([^"]+)"/)?.[1];
      if (!nova || nova === atual) return;
      if (!document.getElementById('ov')?.classList.contains('on') && !document.querySelector('input:focus, textarea:focus, select:focus')) return location.reload();
      if (avisado) return; avisado = true;
      const f = document.createElement('div'); f.className = 'vendaop'; f.style.cssText = 'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:90';
      f.innerHTML = '<span>Há uma versão nova do sistema.</span><button class="btn s p" style="margin-left:8px">Atualizar</button>';
      f.querySelector('button').onclick = () => location.reload(); document.body.appendChild(f);
    } catch { /* sem conexão: tenta depois */ }
  };
  setInterval(conferir, 5 * 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) conferir(); });
})();

// rede de segurança: se algo falhar antes de a tela aparecer, mostra o erro em vez de deixar tudo em branco
window.addEventListener('unhandledrejection', (ev) => {
  const app = document.getElementById('app'); if (!app || app.textContent.trim()) return;
  const msg = String(ev.reason?.message || ev.reason || 'erro desconhecido').replace(/[<>&]/g, '');
  if (/dynamically imported module|Importing a module script failed|error loading dynamically/i.test(msg) && recarregarNovaVersao()) return;
  app.innerHTML = `<div style="max-width:520px;margin:12vh auto;padding:24px;font-family:sans-serif"><h2>Não foi possível carregar o sistema</h2><p style="color:#666">${msg}</p><button onclick="location.reload()" style="padding:10px 18px;border-radius:8px;border:0;background:#FF5A3C;color:#fff;font-weight:600">Recarregar</button></div>`;
});
window.addEventListener('error', (ev) => {
  const app = document.getElementById('app'); if (!app || app.textContent.trim() || !ev.message) return;
  app.innerHTML = `<div style="max-width:520px;margin:12vh auto;padding:24px;font-family:sans-serif"><h2>Não foi possível carregar o sistema</h2><p style="color:#666">${String(ev.message).replace(/[<>&]/g, '')} (${String(ev.filename || '').split('/').pop()}:${ev.lineno || ''})</p><button onclick="location.reload()" style="padding:10px 18px;border-radius:8px;border:0;background:#FF5A3C;color:#fff;font-weight:600">Recarregar</button></div>`;
});
