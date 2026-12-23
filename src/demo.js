/* Modo demonstração (temporário, só para o STO conferir as telas de cada perfil).
   Tudo roda no navegador com DADOS FICTÍCIOS (src/demo/dados.json): nenhuma chamada vai ao banco real
   e a sessão real do STO fica intacta. Sair do modo recarrega a página com a conta normal. */

export const PERFIS_DEMO = [
  ['lider', 'Head (equipe ALFA)'], ['diretoria', 'Diretoria'], ['closer', 'Closer'], ['agente', 'Agente'],
  ['suporte', 'Suporte'], ['financeiro', 'Financeiro'], ['ti', 'T.I.'], ['candidato', 'Candidato em treinamento'],
];
export const demoAtivo = () => { try { return sessionStorage.getItem('sto.demo') || ''; } catch { return ''; } };
export function entrarDemo(perfil) { Object.keys(sessionStorage).filter((x) => x.startsWith('sto.ui.') || x === 'sto.ficha').forEach((x) => sessionStorage.removeItem(x)); sessionStorage.setItem('sto.demo', perfil); location.hash = ''; location.reload(); }
export function sairDemo() { Object.keys(sessionStorage).filter((x) => x.startsWith('sto.ui.') || x === 'sto.ficha').forEach((x) => sessionStorage.removeItem(x)); sessionStorage.removeItem('sto.demo'); location.hash = ''; location.reload(); }

let DB = null, POTE = null;
const UID = '00000000-0000-0000-0000-00000000d3e0';
async function base() {
  if (DB) return DB;
  const m = await import('./demo/dados.json');
  const d = JSON.parse(JSON.stringify(m.default || m));
  DB = d.tabelas; POTE = d.pote;
  const p = demoAtivo();
  DB.perfis = [{ id: UID, nome: 'Demonstração', login: 'demo', perfil: p, ativo: true, reserva: false,
    lideranca_id: p === 'lider' ? 'L1' : null, agente_id: p === 'agente' ? 'a0' : p === 'closer' ? 'c1' : null, candidato_id: p === 'candidato' ? 'eu' : null }];
  if (p === 'lider') DB.funcionarios = (DB.funcionarios || []).filter((f) => f.equipe_id === 'tit');
  gerarPonto(p);
  // controle de acessos: perfis fictícios e um pedido aguardando (para a tela da diretoria)
  DB.acessos_area = []; DB.acessos_log = []; DB.acessos_pedidos = [];
  DB.feed_reacoes = [];
  DB.feed_avisos = [{ id: 'fa1', pede_confirmacao: true, titulo: 'Confraternização de fim de ano', texto: 'Sexta, 20/12, depois do expediente. Confirmem presença com o head da equipe.', importante: false, fixado: true, ate: null, criado_por: 'x1', autor_nome: 'Suporte Exemplo', autor_rotulo: 'Suporte', criado_em: new Date(Date.now() - 864e5).toISOString() },
    { id: 'fa2', titulo: 'Novo horário de sábado', texto: 'A partir deste sábado a entrada é às 9h.', importante: true, fixado: false, ate: null, criado_por: 'x2', autor_nome: 'STO Exemplo', autor_rotulo: 'STO', criado_em: new Date(Date.now() - 2 * 36e5).toISOString() }];
  if (p === 'diretoria') {
    DB.perfis.push({ id: 'pa1', nome: 'STO Exemplo', perfil: 'admin', ativo: true }, { id: 'pa2', nome: 'Suporte Exemplo', perfil: 'suporte', ativo: true }, { id: 'pa3', nome: 'Head Exemplo', perfil: 'lider', ativo: true });
    DB.acessos_pedidos = [{ id: 1, perfil_id: 'pa1', area: 'funcionarios', motivo: 'Conferir o salário proporcional de dezembro.', status: 'pendente', criado_em: new Date(Date.now() - 36e5).toISOString() }];
  }
  // treinamento: materiais de exemplo e uma presença de outro candidato para a ata
  DB.treino_cursos = [{ id: 'cur0', nome: 'Treinamento inicial', secoes: ['Treinamento inicial'], inicial: true, ordem: 0 }, { id: 'cur1', nome: 'Contorno de objeções', descricao: 'Como responder às objeções mais comuns sem perder a venda.', cor: '#FF5A3C', secoes: ['Módulo 1 · Fundamentos', 'Módulo 2 · Na prática'], inicial: false, publicado: true, ordem: 1, quiz_n: 3, obrig_perfis: ['agente', 'closer'], obrig_equipes: [], obrig_pessoas: [], prazo: new Date(Date.now() + 6 * 864e5).toLocaleDateString('sv') }, { id: 'cur2', nome: 'Escuta ativa', descricao: 'Ouvir para entender antes de responder.', cor: '#2F6B55', secoes: ['Aulas'], inicial: false, publicado: true, ordem: 2, quiz_n: 5, obrig_perfis: [], obrig_equipes: [], obrig_pessoas: [] }, { id: 'cur3', nome: 'Fechamento intencional', cor: '#3B5BA9', secoes: ['Aulas'], inicial: false, publicado: false, ordem: 3, quiz_n: 5, obrig_perfis: [], obrig_equipes: [], obrig_pessoas: [] }];
  DB.treino_materiais = [
    { id: 'tm1', curso_id: 'cur0', secao: 0, tipo: 'apresentacao', titulo: 'Boas-vindas e cultura VORA', texto: 'Tópicos: quem somos, como funciona a operação, metas e promoções.', ordem: 0,
      html: '<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;font-family:system-ui;background:#111116;color:#F4F1EC}section{display:none;height:100vh;place-items:center;text-align:center}section.on{display:grid}h1{font-size:56px;color:#FF5A3C}</style></head><body><section class="on"><div><h1>Boas-vindas</h1><p>Use as setas para avançar</p></div></section><section><div><h1>Exemplo</h1><p>Slide 2</p></div></section><script>let i=0;const s=document.querySelectorAll("section");addEventListener("keydown",e=>{if(e.key==="ArrowRight")i=Math.min(i+1,s.length-1);if(e.key==="ArrowLeft")i=Math.max(i-1,0);s.forEach((x,j)=>x.classList.toggle("on",j===i))});<\/script></body></html>' },
    { id: 'tm5', curso_id: 'cur0', secao: 0, tipo: 'atividade', chave: 'dinheiro', titulo: 'Lidando com o dinheiro', texto: 'Você recebeu um saldo na sua conta. Escolha no que gastar ou investir.', ordem: 10 },
    { id: 'tm2', curso_id: 'cur0', secao: 0, tipo: 'atividade', titulo: 'Atividade 1 · Escuta de ligação', texto: 'Ouça a ligação de exemplo e anote 3 pontos fortes e 1 ponto a melhorar no bloco de notas.', ordem: 1 },
    { id: 'tm3', curso_id: 'cur0', secao: 0, tipo: 'apresentacao', titulo: 'Contorno de objeções', texto: 'Tópicos: preço, tempo, confiança e concorrência.', ordem: 0 },
    { id: 'cm1', curso_id: 'cur1', secao: 0, tipo: 'material', titulo: 'O que é objeção', texto: 'Objeção é um pedido de mais informação.\nQuando o cliente diz que está caro, ele está dizendo que ainda não viu valor suficiente.\n\nNesta aula: ouvir até o fim, confirmar o que entendeu e só depois responder.', ordem: 0 },
    { id: 'cm2', curso_id: 'cur1', secao: 0, tipo: 'material', titulo: 'Escuta antes de responder', texto: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', ordem: 1 },
    { id: 'cm3', curso_id: 'cur1', secao: 1, tipo: 'material', titulo: 'Objeção de preço', html: '<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;font-family:system-ui;background:#111116;color:#F4F1EC}.deck-slide{display:none;height:100vh;place-items:center;text-align:center}.deck-slide.on{display:grid}h1{font-size:48px;color:#FF5A3C}</style></head><body><section class="deck-slide on"><div><h1>Objeção de preço</h1><p>Use as setas</p></div></section><section class="deck-slide"><div><h1>Compare valor, não preço</h1></div></section><section class="deck-slide"><div><h1>Fim</h1></div></section><script>let i=0;const s=document.querySelectorAll(".deck-slide");addEventListener("keydown",e=>{if(e.key==="ArrowRight")i=Math.min(i+1,s.length-1);if(e.key==="ArrowLeft")i=Math.max(i-1,0);s.forEach((x,j)=>x.classList.toggle("on",j===i));history.replaceState(null,"","#"+(i+1))})<\/script></body></html>', ordem: 0 },
    { id: 'cm4', curso_id: 'cur1', secao: 1, tipo: 'material', titulo: 'Roteiro de objeções (PDF)', arquivo: 'cur1/roteiro.pdf', nome_arquivo: 'roteiro.pdf', ordem: 1 },
    { id: 'cm5', curso_id: 'cur2', secao: 0, tipo: 'material', titulo: 'Ouvir para entender', texto: 'Escutar é diferente de esperar a sua vez de falar.', ordem: 0 },
  ];
  DB.treino_presencas = [{ id: 'tp1', candidato_id: 'cx', turma_id: 'tx', dia: 1, data: new Date().toLocaleDateString('sv'), nome_completo: 'Maria Exemplo da Silva', whatsapp: '(81) 98888-0000', pix: 'maria@exemplo.com', valor: 50, pago_em: null }];
  DB.treino_notas = [];
  DB.chamados = [{ id: 1, aberto_por: 'u4', aberto_nome: 'Agente Exemplo', categoria: 'Fone (headset)', prioridade: 'Urgente', nivel: 'agente', alcance: 'pessoa', titulo: 'Fone sem som no ramal', descricao: 'Desde a volta do almoço o cliente não me ouve.', status: 'aberto', criado_em: new Date(Date.now() - 36e5).toISOString() },
    { id: 3, aberto_por: 'u4', aberto_nome: 'Head Exemplo', categoria: 'Internet e rede', prioridade: 'Urgente', nivel: 'operacao', alcance: 'operacao', titulo: 'Internet caiu na sala toda', status: 'aberto', criado_em: new Date(Date.now() - 9e5).toISOString() },
    { id: 2, aberto_por: UID, aberto_nome: 'Demonstração', categoria: 'Sistema VORA STO', prioridade: 'Normal', titulo: 'Não aparece minha produtividade de ontem', status: 'resolvido', atendente_nome: 'T.I. Exemplo', resposta: 'A importação de ontem foi feita hoje cedo; já aparece.', criado_em: new Date(Date.now() - 864e5).toISOString(), resolvido_em: new Date(Date.now() - 6e7).toISOString() }];
  DB.funcionario_movimentos = [];
  DB.conexao_respostas = [{ id: 'rf', funcionario_id: 'f1', origem: 'forms', respondido_em: '2026-10-19T17:27:55Z', respostas: [{ p: 'Como você costuma passar seu tempo livre?', r: 'Academia;Leitura' }, { p: 'Quão preparado(a) você se sente?', r: '8' }, { p: 'O que mais motiva você?', r: 'Crescer e conhecer outra cultura.' }] }];
  DB.conexao_perguntas = [{ id: 1, ordem: 1, texto: 'Como você costuma passar seu tempo livre?', tipo: 'multipla', opcoes: ['Academia', 'Leitura'], ativo: true }, { id: 2, ordem: 2, texto: 'Quão preparado(a) você se sente?', ajuda: '0 = nada; 10 = totalmente', tipo: 'escala', ativo: true }, { id: 3, ordem: 3, texto: 'O que mais motiva você?', tipo: 'texto', ativo: true }];
  DB.class_liberacoes = [{ curso_id: 'cur1', equipe_id: 'alfa' }];
  DB.ligacao_pedidos = [{ id: 1, perfil_id: 'u4', agente_id: DB.agentes?.[0]?.id, data: new Date(Date.now() - 864e5).toLocaleDateString('sv'), hora: '15h', descricao: 'A ligação em que o cliente pediu desconto; quero entender onde perdi a venda.', status: 'pendente', criado_em: new Date().toISOString() }];
  DB.class_perguntas = [
    ...[['Quando o cliente diz "tá caro", o primeiro passo é…', ['Entender com o que ele está comparando', 'Dar desconto na hora', 'Mudar de assunto'], 0], ['Objeção é, na maioria das vezes…', ['Um pedido de mais informação', 'Um não definitivo', 'Falta de educação'], 0], ['Antes de responder uma objeção, você deve…', ['Ouvir até o fim e confirmar o que entendeu', 'Interromper para ganhar tempo', 'Repetir o preço'], 0], ['O que mostra que você ouviu o cliente?', ['Resumir o que ele disse', 'Falar mais alto', 'Ler o roteiro'], 0], ['Responder rápido demais a uma objeção…', ['Passa a impressão de que você não ouviu', 'Sempre fecha a venda', 'É obrigatório'], 0]].flatMap((q) => [q, q, q, q, q]).slice(0, 22).map(([e, o, c], i) => ({ id: 'qp' + i, material_id: 'cm1', enunciado: e + (i >= 5 ? ` (${Math.floor(i / 5) + 1})` : ''), opcoes: o, correta: c })),
  ];
  DB.class_progresso = [{ perfil_id: UID, material_id: 'cm1', pct: 100, concluido_em: new Date().toISOString() }];
  DB.class_tentativas = [];
  // documentos de exemplo
  DB.doc_pastas = [
    { id: 'dp1', pai_id: null, nome: 'Espaço geral', ordem: 0, herda: true, ver_perfis: ['admin', 'suporte', 'lider', 'financeiro'], ver_setores: [], ver_incluir: [], ver_excluir: [], editar_perfis: [], editar_incluir: [], criado_por: 'x' },
    { id: 'dp2', pai_id: 'dp1', nome: 'Pasta restrita', ordem: 0, herda: false, ver_perfis: ['admin', 'lider'], ver_setores: [], ver_incluir: [], ver_excluir: [], editar_perfis: [], editar_incluir: [], criado_por: 'x' },
    { id: 'dp3', pai_id: 'dp1', nome: 'Pasta aberta', ordem: 1, herda: true, ver_perfis: [], ver_setores: [], ver_incluir: [], ver_excluir: [], editar_perfis: [], editar_incluir: [], criado_por: 'x' },
    ...(p === 'diretoria' ? [{ id: 'dp4', pai_id: null, nome: 'Diretoria', ordem: 1, herda: true, ver_perfis: [], ver_setores: [], ver_incluir: [], ver_excluir: [], editar_perfis: [], editar_incluir: [], criado_por: 'x' }] : []),
  ];
  const agora = new Date().toISOString();
  DB.doc_paginas = [
    { id: 'dg1', pasta_id: 'dp2', titulo: 'Exemplo 1', ordem: 0, atualizado_em: agora, conteudo: '<h2>Página de exemplo</h2><h3>1. Tópico</h3><ul><li>Primeiro item da lista.</li><li>Segundo item da lista.</li></ul>' },
    { id: 'dg2', pasta_id: 'dp2', titulo: 'Exemplo 2', ordem: 1, atualizado_em: agora, conteudo: '<p>Texto de exemplo.</p>' },
    { id: 'dg3', pasta_id: 'dp3', titulo: 'Exemplo 3', ordem: 0, atualizado_em: agora, conteudo: '<p>Texto de exemplo.</p>' },
  ];
  DB.doc_anexos = [];
  // férias que terminam hoje: para a demonstração do aviso de volta
  { const h = new Date(), i = new Date(h); i.setDate(h.getDate() - 9); (DB.ferias ??= []).push({ id: 'vhoje', funcionario_id: 'f2', tipo: 'gozo', status: 'confirmada', inicio: i.toLocaleDateString('sv'), fim: h.toLocaleDateString('sv'), dias: 10 }); }
  return DB;
}
const tab = (n) => (DB[n] ??= []);

/* ponto fictício: últimos 12 dias, com atrasos, uma falta e um dia incompleto para as telas terem o que mostrar */
function pessoasPonto() {
  const p = demoAtivo(), eu = DB.perfis[0];
  const L = (DB.agentes || []).filter((a) => a.ativo).map((a, i) => ({ id: a.id === eu.agente_id ? UID : a.id, nome: a.nome, perfil: a.papel, equipe: (DB.equipes || []).find((e) => e.id === (a.equipe_id || a.escopo_equipe_id))?.nome || 'Geral', agente_id: a.id, conta: i < 6 || a.id === eu.agente_id }));
  if (p === 'lider') return L.filter((x) => (DB.agentes || []).find((a) => a.id === x.agente_id)?.equipe_id === 'tit');
  if (p === 'suporte') L.push({ id: UID, nome: 'Demonstração Suporte', perfil: 'suporte', equipe: 'Suporte', agente_id: null, conta: true }, { id: 'sup2', nome: 'Rita (suporte)', perfil: 'suporte', equipe: 'Suporte', agente_id: null, conta: true });
  return L;
}
function gerarPonto() {
  const P = pessoasPonto(), hoje = new Date().toLocaleDateString('sv'), B = [], H = ['10:00', '13:00', '14:00', '17:00', '17:10', '19:00'], T = ['entrada', 'almoco_saida', 'almoco_volta', 'pausa_saida', 'pausa_volta', 'saida'];
  const agoraMin = new Date().getHours() * 60 + new Date().getMinutes();
  let id = 1;
  for (let k = 12; k >= 0; k--) {
    const d = new Date(); d.setDate(d.getDate() - k); const dia = d.toLocaleDateString('sv'); if (d.getDay() === 0) continue;
    P.forEach((pp, i) => {
      if (pp.conta === false) return;                               // sem login: não bate ponto
      if (pp.id === UID && dia === hoje) return;                    // o usuário da demonstração bate o de hoje
      if (i === 2 && k === 4) return;                               // uma falta
      T.forEach((t, j) => {
        if (i === 3 && k === 2 && j > 2) return;                    // um dia incompleto
        let [h, m] = H[j].split(':').map(Number); m += ((i * 7 + k * 3 + j * 5) % 9) - 5;
        if (j === 0 && i === 1 && k % 3 === 0) m += 12;             // atrasos frequentes
        if (j === 2 && i === 4 && k % 4 === 0) m += 9;              // almoço estourado
        if ((j === 0 && i !== 1) || ((j === 2 || j === 4) && !(j === 2 && i === 4 && k % 4 === 0))) m = Math.min(m, 0);
        if (j === 1 || j === 3) m = Math.max(m, 0);   // sai na hora ou depois: o almoço e a pausa não estouram à toa
        if (dia === hoje && h * 60 + m > agoraMin) return;
        const hh = String(h + Math.floor(m / 60)).padStart(2, '0'), mm = String(((m % 60) + 60) % 60).padStart(2, '0');
        B.push({ id: id++, perfil_id: pp.id, dia, tipo: t, hora: new Date(`${dia}T${hh}:${mm}:00-03:00`).toISOString(), origem: 'batida', hora_original: null });
      });
    });
  }
  DB.ponto_batidas = B;
  DB.ponto_justificativas = [];
  DB.ponto_medidas = [];
  DB.notificacoes = [];
  { const ag = P.find((x) => x.perfil === 'agente')?.id || 'u4', h = Date.now(), iso = (dh) => new Date(h - dh * 36e5).toISOString();
    DB.sac = [
      { id: 'sac1', perfil_id: ag, cliente_email: 'cliente.um@exemplo.com', data_ativacao: new Date(h - 5 * 864e5).toLocaleDateString('sv'), motivo: 'Cliente não recebeu o acesso à área de membros.', status: 'enviado', prazo: null, reenvios: 0, criado_em: iso(3), recebido_em: null, respondido_em: null, resolvido_em: null },
      { id: 'sac2', perfil_id: ag, cliente_email: 'cliente.dois@exemplo.com', data_ativacao: null, motivo: 'Boleto pago e a conta continua bloqueada.', status: 'resolvido', prazo: null, reenvios: 0, criado_em: iso(60), recebido_em: iso(58), respondido_em: iso(58), resolvido_em: iso(30) },
      { id: 'sac3', perfil_id: ag, cliente_email: 'cliente.tres@exemplo.com', data_ativacao: null, motivo: 'Cobrança em duplicidade no cartão.', status: 'andamento', prazo: new Date(h + 2 * 864e5).toLocaleDateString('sv'), reenvios: 1, criado_em: iso(200), recebido_em: iso(190), respondido_em: iso(190), resolvido_em: null }];
    DB.sac_eventos = [{ id: 1, sac_id: 'sac2', autor: 'u2', tipo: 'resposta', texto: 'Liberado o acesso no sistema da corretora.', status: 'resolvido', prazo: null, em: iso(30) },
      { id: 2, sac_id: 'sac3', autor: 'u2', tipo: 'resposta', texto: 'Pedimos o estorno.', status: 'andamento', prazo: null, em: iso(190) },
      { id: 3, sac_id: 'sac3', autor: ag, tipo: 'reenvio', texto: 'O cliente disse que o estorno não caiu.', status: null, prazo: null, em: iso(100) }]; }
  { const ps = P.filter((x) => x.perfil === 'agente' || x.perfil === undefined); const d = new Date().toLocaleDateString('sv').slice(0, 8);
    DB.ponto_atrasos = ps.slice(0, 2).map((x, i) => ({ id: i + 1, perfil_id: x.id, dia: d + '02', minutos: 7 + i * 5, ordem: 3, tipo: 'multa', status: 'pendente', valor: 30, motivo: null }));
    if (ps[2]) DB.ponto_atrasos.push({ id: 3, perfil_id: ps[2].id, dia: d + '03', minutos: 6, ordem: 2, tipo: 'advertencia', status: 'pendente', valor: null, motivo: null }); }
  DB.ponto_solicitacoes = P[0] ? [{ id: 1, perfil_id: P[0].id, dia: B[0]?.dia, tipo: 'almoco_volta', hora: '14:00:00', motivo: 'Bati a volta atrasada, voltei no horário', status: 'pendente', criado_em: new Date().toISOString() }] : [];
}

/* ---- filtros do PostgREST usados pelo sistema ---- */
const valor = (v) => { try { return decodeURIComponent(v); } catch { return v; } };
function casa(row, filtros) {
  for (const [k, op, raw] of filtros) {
    const x = row[k], v = valor(raw), sx = x == null ? null : String(x);
    const ok = {
      eq: () => sx != null && (sx === v || sx.toLowerCase() === v.toLowerCase()),
      neq: () => sx !== v,
      gt: () => sx != null && sx > v, gte: () => sx != null && sx >= v,
      lt: () => sx != null && sx < v, lte: () => sx != null && sx <= v,
      in: () => v.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/^"|"$/g, '')).includes(sx),
      is: () => (v === 'null' ? x == null : String(x) === v),
      'not.is': () => (v === 'null' ? x != null : String(x) !== v),
      'not.eq': () => sx !== v,
      'not.in': () => !v.replace(/^\(|\)$/g, '').split(',').includes(sx),
      like: () => sx != null && new RegExp('^' + v.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/%/g, '.*') + '$').test(sx),
      ilike: () => sx != null && new RegExp('^' + v.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/%/g, '.*') + '$', 'i').test(sx),
      cs: () => { try { const need = v.startsWith('{') ? v.slice(1, -1).split(',').filter(Boolean) : JSON.parse(v); const arr = Array.isArray(x) ? x.map(String) : []; return [].concat(need).every((n) => arr.includes(String(n))); } catch { return true; } },
    }[op];
    if (ok && !ok()) return false;
  }
  return true;
}
const EMB = {
  agente_ramais: () => [], agente_nomes: () => [],
  promocoes: (r) => { const p = tab('promocoes').find((x) => x.id === r.promocao_id); return p ? { nome: p.nome, tipo: p.tipo, pagamento: p.pagamento } : null; },
  erros_catalogo: (r) => { const e = tab('erros_catalogo').find((x) => String(x.id) === String(r.erro_id)); return e ? { curto: e.curto } : null; },
};
function lerQuery(qs) {
  const filtros = []; let order = null, limit = null, offset = 0, sel = '*', onConflict = null;
  for (const [k, v] of qs) {
    if (k === 'select') sel = v; else if (k === 'order') order = v; else if (k === 'limit') limit = +v; else if (k === 'offset') offset = +v;
    else if (k === 'on_conflict') onConflict = v; else if (k === 'columns') continue;
    else if (k === 'or' || k === 'and') continue;
    else { let op, val; if (v.startsWith('not.')) { const r = v.slice(4); op = 'not.' + r.split('.')[0]; val = r.slice(r.indexOf('.') + 1); } else { op = v.split('.')[0]; val = v.slice(v.indexOf('.') + 1); } filtros.push([k, op, val]); }
  }
  return { filtros, order, limit, offset, sel, onConflict };
}
const resp = (corpo, st = 200, extra = {}) => new Response(corpo === undefined ? null : JSON.stringify(corpo), { status: st, headers: { 'Content-Type': 'application/json', ...extra } });

/* ---- funções (rpc) ---- */
function rpc(nome, b) {
  const p = demoAtivo();
  switch (nome) {
    case 'assinar_presenca': { const P = tab('treino_presencas').filter((x) => x.candidato_id === 'eu'); const hoje = new Date().toLocaleDateString('sv'); if (P.some((x) => x.data === hoje)) return { __erro: 'Você já assinou a presença de hoje.' }; const dia = P.length + 1; tab('treino_presencas').push({ id: 'tp' + Date.now(), candidato_id: 'eu', turma_id: 'tx', dia, data: hoje, nome_completo: b.p_nome, whatsapp: b.p_whatsapp, pix: b.p_pix, valor: 50 }); return dia; }
    case 'vendas_hoje_operacao': { DB._vop = (DB._vop || 0) + 1; const l = [{ id: 'v1', agente_id: 'a1', agente: 'Bianca Prado', equipe: 'ALFA', hora: '09:12' }]; if (DB._vop > 1) l.push({ id: 'v2', agente_id: 'a3', agente: 'Eduardo Sales', equipe: 'BETA', hora: new Date().toTimeString().slice(0, 5) }); return l; }
    case 'conquistas_recentes': { const h = new Date().toLocaleDateString('sv'); return [
      { id: 'cq1', tipo: 'primeira', promocao: 'Primeira do dia', agente_id: 'a3', agente: 'Enzo Ramos', equipe_id: 'cla', equipe: 'BETA', referencia: h },
      { id: 'cq2', tipo: 'pote', promocao: 'Pote de ouro', agente_id: 'a1', agente: 'Caio Mendes', equipe_id: 'tit', equipe: 'ALFA', referencia: h },
      { id: 'cq3', tipo: 'pote', promocao: 'Pote de ouro', agente_id: 'a2', agente: 'Duda Alves', equipe_id: 'tit', equipe: 'ALFA', referencia: h }]; }
    case 'boletos_lista': { const h = new Date().toLocaleDateString('sv'); const mais = (d, n) => new Date(new Date(d + 'T12:00').getTime() + n * 864e5).toISOString().slice(0, 10);
      if (!DB.boletos) DB.boletos = [{ id: 'b1', tipo: 'boleto', cliente_nome: 'Cliente Exemplo Um', cliente_email: 'clie***@exemplo.com', gerado_em: mais(h, -2), ate: mais(h, 5), situacao: 'aberto', em_carencia: true, responsavel: 'Caio Mendes', equipe: 'ALFA', meu: false },
        { id: 'b2', tipo: 'negado', cliente_nome: 'Cliente Exemplo Dois', cliente_email: 'outr***@exemplo.com', gerado_em: mais(h, -9), ate: mais(h, -2), situacao: 'aberto', em_carencia: false, responsavel: 'Duda Alves', equipe: 'BETA', meu: false }];
      const q = String(b.p_busca || '').toLowerCase(); return DB.boletos.filter((x) => (!['agente', 'closer'].includes(p) || x.em_carencia) && (!q || x.cliente_nome.toLowerCase().includes(q) || x.cliente_email.includes(q))); }
    case 'registrar_boleto': { const mais = (d, n) => new Date(new Date(d + 'T12:00').getTime() + n * 864e5).toISOString().slice(0, 10);
      (DB.boletos ||= []).unshift({ id: 'b' + Date.now(), tipo: b.p_tipo, cliente_nome: b.p_nome, cliente_email: String(b.p_email).toLowerCase(), gerado_em: b.p_data, ate: mais(b.p_data, 7), situacao: 'aberto', em_carencia: true, responsavel: 'Demonstração', meu: true, andamento: b.p_andamento || 'Pendente' }); return 'x'; }
    case 'responsaveis_turma': return [{ id: UID, nome: 'Demonstração', perfil: 'admin' }, { id: 'rd1', nome: 'Diretora Exemplo', perfil: 'diretoria' }, { id: 'rl1', nome: 'Head Exemplo', perfil: 'lider' }, { id: 'rc1', nome: 'Closer Exemplo', perfil: 'closer' }];
    case 'senha_trocada': return null;
    case 'emergencia_tem_chave': return false;
    case 'notificacoes_lidas': return null;
    case 'definir_multa_atraso': return null;
    case 'feed_reagir': { const R = tab('feed_reacoes'); let r = R.find((x) => x.aviso_id === b.p_aviso && x.perfil_id === UID); if (!r) R.push(r = { aviso_id: b.p_aviso, perfil_id: UID, curtiu: false, confirmou_em: null }); if (b.p_curtir != null) r.curtiu = b.p_curtir; if (b.p_confirmar) r.confirmou_em ||= new Date().toISOString(); return null; }
    case 'feed_numeros': return tab('feed_avisos').map((a) => ({ aviso_id: a.id, curtidas: tab('feed_reacoes').filter((r) => r.aviso_id === a.id && r.curtiu).length + (a.id === 'fa1' ? 7 : 0), confirmados: ['admin', 'suporte', 'lider', 'diretoria'].includes(p) ? 18 + tab('feed_reacoes').filter((r) => r.aviso_id === a.id && r.confirmou_em).length : null, publico: ['admin', 'suporte', 'lider', 'diretoria'].includes(p) ? 25 : null }));
    case 'feed_quem': return [{ nome: 'Ana Exemplo', funcao: 'Agente', confirmou_em: new Date(Date.now() - 36e5).toISOString(), curtiu: true }, { nome: 'Bruno Exemplo', funcao: 'Closer', confirmou_em: null, curtiu: false }, { nome: 'Carla Exemplo', funcao: 'Head', confirmou_em: null, curtiu: true }];
    case 'feed_lembrar': return 2;
    case 'promo_placar': { const ags = tab('agentes').filter((x) => x.ativo !== false).slice(0, 6); const fim = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
      return [{ id: 'pp1', tipo: 'duplas', nome: 'Dupla de ouro', inicio: fim, fim, meta: 6, minimo: 2, minimo_modo: 'todos', linhas: [[0, 1, 4, 3], [2, 3, 2, 1], [4, 5, 1, 0]].filter((g) => ags[g[1]]).map((g, i) => ({ nome: 'Dupla ' + (i + 1), total: g[2] + g[3], membros: [{ id: ags[g[0]].id, nome: ags[g[0]].nome, contas: g[2] }, { id: ags[g[1]].id, nome: ags[g[1]].nome, contas: g[3] }] })) },
        { id: 'pp2', tipo: 'faixas', nome: 'Promo da semana', fim, apuracao: 'semana', alvo: 'agentes', faixas: [{ min: 4 }, { min: 7 }], linhas: ags.slice(0, 5).map((a, i) => ({ id: a.id, nome: a.nome, contas: [8, 5, 3, 3, 1][i] })) }]; }
    case 'minhas_areas': return tab('acessos_area').filter((x) => x.perfil_id === UID);
    case 'pedir_acesso': { if (!b.p_motivo || b.p_motivo.length < 3) return { __erro: 'Escreva o motivo do pedido.' }; if (tab('acessos_pedidos').some((x) => x.perfil_id === UID && x.area === b.p_area && x.status === 'pendente')) return { __erro: 'Você já tem um pedido aguardando a diretoria para esta área.' }; tab('acessos_pedidos').push({ id: Date.now(), perfil_id: UID, area: b.p_area, motivo: b.p_motivo, status: 'pendente', criado_em: new Date().toISOString() }); return null; }
    case 'acesso_definir': { DB.acessos_area = tab('acessos_area').filter((x) => !(x.perfil_id === b.p_perfil && x.area === b.p_area)); if (b.p_modo) DB.acessos_area.push({ perfil_id: b.p_perfil, area: b.p_area, modo: b.p_modo, ate: b.p_ate, em: new Date().toISOString() }); tab('acessos_log').unshift({ id: Date.now(), perfil_id: b.p_perfil, area: b.p_area, acao: b.p_modo || 'padrao', ate: b.p_ate, em: new Date().toISOString() }); const x = tab('acessos_pedidos').find((y) => y.id === b.p_pedido); if (x) x.status = 'liberado'; return null; }
    case 'acesso_recusar': { const x = tab('acessos_pedidos').find((y) => y.id === b.p_pedido); if (x) Object.assign(x, { status: 'recusado', resposta: b.p_resposta }); tab('acessos_log').unshift({ id: Date.now(), perfil_id: x?.perfil_id, area: x?.area, acao: 'recusado', em: new Date().toISOString() }); return null; }
    case 'decidir_advertencia_atraso': { const x = tab('ponto_atrasos').find((y) => y.id === b.p_id); if (!b.p_aplicar && !b.p_motivo) return { __erro: 'Diga o motivo da justificativa.' }; if (x) Object.assign(x, { status: b.p_aplicar ? 'enviada' : 'justificada', motivo: b.p_motivo || null }); return null; }
    case 'decidir_multa_atraso': { const x = tab('ponto_atrasos').find((y) => y.id === b.p_id); if (x) Object.assign(x, { status: b.p_aprovar ? 'aprovada' : 'justificada', valor: b.p_aprovar ? b.p_valor : x.valor, motivo: b.p_motivo }); return null; }
    case 'ti_pessoas': return tab('agentes').filter((a) => a.ativo && ['agente', 'closer'].includes(a.papel)).map((a) => ({ id: a.id, nome: a.nome, papel: a.papel, equipe: (tab('equipes').find((e) => e.id === (a.equipe_id || a.escopo_equipe_id)) || {}).nome || '' }));
    case 'emergencia_definir_chave': return null;
    // cronômetro da demonstração: fica no navegador, para valer em todos os perfis da demonstração
    case 'relampago_ativo': { let r = null; try { r = JSON.parse(localStorage.getItem('sto.demo.relampago') || 'null'); } catch { /* ok */ } return r && Date.parse(r.fim) > Date.now() ? [{ ...r, agora: new Date().toISOString() }] : []; }
    case 'relampago_soltar': { if (!['admin', 'suporte'].includes(p)) return { __erro: 'Só o STO e o suporte soltam o cronômetro.' };
      let r = null; try { r = JSON.parse(localStorage.getItem('sto.demo.relampago') || 'null'); } catch { /* ok */ }
      if (r && Date.parse(r.fim) > Date.now()) return { __erro: 'Já tem um cronômetro rodando. Encerre o atual antes de soltar outro.' };
      const eq = b.p_equipes?.[0]; r = { id: crypto.randomUUID(), ini: new Date().toISOString(), fim: new Date(Date.now() + b.p_minutos * 6e4).toISOString(), valor: b.p_valor, equipes: eq ? (tab('equipes').find((e) => e.id === eq)?.nome || null) : null, por: 'Demonstração' };
      localStorage.setItem('sto.demo.relampago', JSON.stringify(r)); return r.id; }
    case 'relampago_encerrar': { try { const r = JSON.parse(localStorage.getItem('sto.demo.relampago') || 'null'); if (r) { r.fim = new Date().toISOString(); localStorage.setItem('sto.demo.relampago', JSON.stringify(r)); } } catch { /* ok */ } return null; }
    case 'relampago_apurar': return 0;
    case 'ranking_semana_ver': { const hoje = new Date().toLocaleDateString('sv'), d = new Date(hoje + 'T12:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      const seg = d.toLocaleDateString('sv'), m0 = hoje.slice(0, 8) + '01', ini = seg < m0 ? m0 : seg; const f = new Date(seg + 'T12:00'); f.setDate(f.getDate() + 6); const fimS = f.toLocaleDateString('sv');
      const ult = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7), 0).toLocaleDateString('sv'), fim = fimS > ult ? ult : fimS; const c = {};
      for (const r of tab('resultados_contas').filter((r) => r.agente_id && r.data >= ini && r.data <= fim)) { const x = (c[r.agente_id] ||= { q: 0, v: 0 }); x.q++; x.v += +r.faturamento || 0; }
      const meu = tab('perfis').find((x) => x.id === UID)?.agente_id;
      return Object.entries(c).sort((a, b) => b[1].q - a[1].q || b[1].v - a[1].v).map(([id, x], i) => { const a = tab('agentes').find((y) => y.id === id) || {};
        return { pos: i + 1, agente_id: id, nome: a.nome || '—', equipe: tab('equipes').find((e) => e.id === a.equipe_id)?.nome || '', contas: x.q, eu: id === meu, ini, fim }; }); }
    case 'tarefas_gerar': { const hoje = new Date().toLocaleDateString('sv'), d = new Date(hoje + 'T12:00'), dow = d.getDay() || 7, ult = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); let n = 0;
      for (const m of tab('tarefas').filter((x) => x.recorrencia && !x.recorrencia.pausada)) {
        const bate = m.recorrencia.tipo === 'mensal' ? m.recorrencia.dias.some((x) => Math.min(+x, ult) === d.getDate()) : m.recorrencia.dias.map(Number).includes(dow);
        if (!bate || tab('tarefas').some((x) => x.modelo_id === m.id && x.prazo === hoje)) continue;
        tab('tarefas').push({ ...m, id: crypto.randomUUID(), recorrencia: null, modelo_id: m.id, prazo: hoje, status: 'afazer', checklist: (m.checklist || []).map((c) => ({ t: c.t, ok: false })), criado_em: new Date().toISOString(), concluida_em: null }); n++;
      } return n; }
    // consulta de conversas (Segurança · diretoria), exemplo fictício
    case 'chat_pessoas_todas': return [{ id: 'd1', nome: 'Caio Mendes', papel: 'Agente' }, { id: 'd2', nome: 'Duda Alves', papel: 'Agente' }, { id: 'd3', nome: 'Head Alfa', papel: 'Head' }];
    case 'chat_aud_conversas': { const h = Date.now(); return [
      { id: 'dg1', tipo: 'g', nome: 'Time Alfa', pessoas: ['Caio Mendes', 'Duda Alves', 'Head Alfa'], msgs: 3, guardadas: 0, ultima: new Date(h - 36e5).toISOString() },
      { id: 'dp1', tipo: 'p', nome: null, pessoas: ['Caio Mendes', 'Duda Alves'], msgs: 2, guardadas: 2, ultima: new Date(h - 72e5).toISOString() }]; }
    case 'chat_aud_mensagens': { const h = Date.now(), t = (n) => new Date(h - n * 6e4).toISOString();
      return b.p_conv === 'dg1' ? [
        { id: '1', de: 'd3', criada_em: t(180), tipo: 'sis', texto: 'Head Alfa criou o grupo.', dados: {} },
        { id: '2', de: 'd3', criada_em: t(120), tipo: 'txt', texto: 'Bom dia, time! Meta de hoje: 3 contas.', dados: {} },
        { id: '3', de: 'd1', criada_em: t(60), tipo: 'txt', texto: 'Bora!', dados: {} }]
        : [{ id: 'g1', de: 'd1', criada_em: t(200), tipo: 'txt', texto: 'Me passa aquela planilha?', dados: {}, motivo: 'apagada', guardada_em: t(190) },
           { id: 'g2', de: 'd2', criada_em: t(130), tipo: 'arq', texto: null, dados: { nome: 'planilha.xlsx' }, motivo: 'conversa apagada', guardada_em: t(120) }]; }
    case 'chat_aud_busca': { const q = String(b.p_q || '').toLowerCase(); return [{ conversa_id: 'dp1', id: 'g1', de: 'd1', criada_em: new Date(Date.now() - 12e6).toISOString(), texto: 'Me passa aquela planilha?', motivo: 'apagada' }, { conversa_id: 'dg1', id: '2', de: 'd3', criada_em: new Date(Date.now() - 72e5).toISOString(), texto: 'Bom dia, time! Meta de hoje: 3 contas.', motivo: null }].filter((m) => m.texto.toLowerCase().includes(q)); }
    case 'solicitar_caixa': tab('fin_solicitacoes').unshift({ id: crypto.randomUUID(), valor: b.p_valor, motivo: b.p_motivo, precisa_em: b.p_precisa, status: 'pendente', valor_aprovado: null, resposta: null, solicitado_em: new Date().toISOString(), decidido_em: null, recebido_em: null }); return null;
    case 'responder_solicitacao': { const x = tab('fin_solicitacoes').find((y) => y.id === b.p_id); if (x) Object.assign(x, { status: b.p_aprovar ? 'aprovada' : 'recusada', valor_aprovado: b.p_aprovar ? (b.p_valor || x.valor) : null, resposta: b.p_resposta, decidido_em: new Date().toISOString() }); return null; }
    case 'cancelar_solicitacao': { const x = tab('fin_solicitacoes').find((y) => y.id === b.p_id); if (x) x.status = 'cancelada'; return null; }
    case 'receber_solicitacao': { const x = tab('fin_solicitacoes').find((y) => y.id === b.p_id); if (x) { const id = crypto.randomUUID(); tab('fin_lancamentos').push({ id, tipo: 'entrada', categoria_id: tab('fin_categorias').find((c) => c.sistema === 'aporte').id, descricao: 'Aporte da diretoria · ' + x.motivo.slice(0, 120), valor: x.valor_aprovado, status: 'pago', data_pagamento: b.p_data, vencimento: null, origem: 'aporte', ref: 'sol:' + x.id, comprovante: null }); Object.assign(x, { status: 'recebida', recebido_em: b.p_data, lancamento_id: id }); } return null; }
    case 'status_boleto': { const x = (DB.boletos || []).find((y) => y.id === b.p_id); if (x) x.andamento = b.p_andamento; return null; }
    case 'excluir_boleto': DB.boletos = (DB.boletos || []).filter((x) => x.id !== b.p_id); return null;
    case 'editar_boleto': { const x = (DB.boletos || []).find((y) => y.id === b.p_id); if (x) Object.assign(x, { tipo: b.p_tipo, cliente_nome: b.p_nome, cliente_email: String(b.p_email).toLowerCase(), gerado_em: b.p_data, obs: b.p_obs }); return null; }
    case 'marcar_boleto_ativo': { const x = (DB.boletos || []).find((y) => y.id === b.p_id); if (x) { x.situacao = 'ativado'; x.em_carencia = false; x.conta_codigo = b.p_codigo ? String(b.p_codigo).toUpperCase() : null; } return b.p_codigo ? { ok: true, mesmo_agente: false, conta_agente: 'Bruna Lima', conta_data: new Date().toLocaleDateString('sv'), responsavel: x?.responsavel, na_carencia: true } : { ok: true }; }
    case 'admissao_pendente': return false;
    case 'conexao_pendente': return !tab('conexao_respostas').some((x) => x.perfil_id === UID);
    case 'enviar_conexao': tab('conexao_respostas').push({ id: 'r' + Date.now(), perfil_id: UID, origem: 'sistema', respondido_em: new Date().toISOString(), respostas: [] }); return null;
    case 'aplicar_movimentos': return 0;
    case 'ligacoes_compartilhadas': return [{ id: 'lc1', envio: 'lc1', de_nome: 'STO', agente_nome: 'Agente Exemplo', tipo: 'boa', observacao: 'Ótimo contorno de preço.', arquivo: 'x/a.mp3', nome_arquivo: 'boa1.mp3', criado_em: new Date().toISOString(), titulo: 'Contorno de preço exemplar', pasta_id: 'pc1', duracao: 312, pasta_nome: 'Ligações boas' }];
    case 'ti_contas': return [{ id: 'u4', nome: 'Agente Exemplo', login: 'agente.exemplo', perfil: 'agente', ativo: true, equipe: 'ALFA', protegida: false }, { id: 'u1', nome: 'Head Exemplo', login: 'head.exemplo', perfil: 'lider', ativo: true, equipe: 'ALFA', protegida: false }, { id: 'ux', nome: 'Diretoria Exemplo', login: 'dir', perfil: 'diretoria', ativo: true, equipe: null, protegida: true }];
    case 'ti_conta_ativa': return null;
    case 'class_quiz_qtd': { const m = {}; for (const q of tab('class_perguntas')) m[q.material_id] = (m[q.material_id] || 0) + 1; const cria = ['admin', 'suporte', 'lider', 'diretoria'].includes(DB.perfis[0].perfil); return Object.entries(m).filter(([, qtd]) => cria || qtd >= 20).map(([material_id, qtd]) => ({ material_id, qtd })); }
    case 'class_meus': { const pr = tab('class_progresso').filter((x) => x.perfil_id === UID && x.concluido_em).length * 10; const best = {}; for (const t of tab('class_tentativas')) if (t.acertos != null) best[t.material_id] = Math.max(best[t.material_id] || 0, t.acertos); const pf = DB.perfis[0].perfil; return { pontos: pr + Object.values(best).reduce((s, x) => s + x * 5, 0), obrigatorios: tab('treino_cursos').filter((c) => !c.inicial && c.publicado && (c.obrig_perfis || []).includes(pf)).map((c) => ({ curso_id: c.id, prazo: c.prazo })) }; }
    case 'class_marcar': { const P = tab('class_progresso'); let r = P.find((x) => x.perfil_id === UID && x.material_id === b.p_material); if (!r) { r = { perfil_id: UID, material_id: b.p_material, pct: 0 }; P.push(r); } r.pct = Math.max(r.pct, b.p_pct); if (r.pct >= 100 && !r.concluido_em) r.concluido_em = new Date().toISOString(); r.atualizado_em = new Date().toISOString(); return r.pct; }
    case 'class_quiz_iniciar': { const ps = tab('class_perguntas').filter((q) => q.material_id === b.p_material).sort(() => Math.random() - 0.5).slice(0, 10); if (!ps.length) return { __erro: 'Esta aula ainda não tem perguntas.' }; const t = { id: 'ct' + Date.now(), perfil_id: UID, material_id: b.p_material, perguntas: ps.map((q) => q.id), total: ps.length, acertos: null, criado_em: new Date().toISOString() }; tab('class_tentativas').push(t); return { tentativa: t.id, perguntas: ps.map((q) => ({ id: q.id, enunciado: q.enunciado, opcoes: q.opcoes })) }; }
    case 'class_quiz_responder': { const t = tab('class_tentativas').find((x) => x.id === b.p_tentativa); if (!t || t.acertos != null) return { __erro: 'Tentativa não encontrada.' }; const Q = tab('class_perguntas'); let ac = 0; const correcao = t.perguntas.map((id) => { const q = Q.find((x) => x.id === id); const r = b.p_respostas[id]; if (r === q.correta) ac++; return { id, resposta: r, correta: q.correta }; }); t.acertos = ac; return { acertos: ac, total: t.total, aprovado: ac * 100 >= t.total * 70, correcao }; }
    case 'class_pessoas': return [{ id: 'u1', nome: 'Head Exemplo', perfil: 'lider', equipe: 'tit' }, { id: 'u4', nome: 'Agente Exemplo', perfil: 'agente', equipe: 'tit' }, { id: 'u3', nome: 'Closer Exemplo', perfil: 'closer', equipe: null }];
    case 'class_acompanhamento': { const au = tab('treino_materiais').filter((m) => m.curso_id === b.p_curso); const det = (pct) => Object.fromEntries(au.map((a, i) => [a.id, { pct: i < pct ? 100 : 0 }])); return [{ perfil_id: 'u4', nome: 'Agente Exemplo', perfil: 'agente', equipe: 'tit', obrigatorio: true, aulas: au.length, concluidas: au.length, pct: 100, quizzes: 1, aprovados: 1, ultimo: new Date().toISOString(), detalhe: det(au.length) }, { perfil_id: 'u5', nome: 'Agente Dois', perfil: 'agente', equipe: 'tit', obrigatorio: true, aulas: au.length, concluidas: 1, pct: 37, quizzes: 1, aprovados: 0, ultimo: new Date().toISOString(), detalhe: det(1) }, { perfil_id: 'u3', nome: 'Closer Exemplo', perfil: 'closer', equipe: null, obrigatorio: true, aulas: au.length, concluidas: 0, pct: 0, quizzes: 1, aprovados: 0, ultimo: null, detalhe: {} }]; }
    case 'doc_pessoas': return [{ id: 'u1', nome: 'Head Exemplo', perfil: 'lider' }, { id: 'u2', nome: 'Financeiro Exemplo', perfil: 'financeiro' }, { id: 'u3', nome: 'Closer Exemplo', perfil: 'closer' }];
    case 'doc_arquivo_em_uso': return false;
    case 'turmas_da_ata': return [{ id: 'tx', nome: 'Turma 12 · dezembro', ajuda_dia: 50 }];
    case 'agora': return new Date().toISOString();
    case 'pote_ganho': { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7); return [{ semana: d.toLocaleDateString('sv'), equipe: 'ALFA', cofre: 350, minha: !['admin', 'diretoria', 'suporte'].includes(DB.perfis[0].perfil) }]; }
    case 'lider_semana': { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7); const eu = DB.perfis[0]; return [{ agente_id: 'a0', nome: (tab('agentes').find((x) => x.id === 'a0') || {}).nome || 'Bianca Prado', feminino: null, contas: 6, semana: d.toLocaleDateString('sv'), voce: eu.agente_id === 'a0' }]; }
    case 'meu_salario_ficha': return null;
    case 'fin_gerar_mes': {   // previstos dos fixos e a entrada do faturamento (como no banco)
      const m0 = b.p_mes.slice(0, 7), fim = new Date(+m0.slice(0, 4), +m0.slice(5, 7), 0).toLocaleDateString('sv'), hoje = new Date().toLocaleDateString('sv');
      const fat = tab('resultados_contas').filter((r) => String(r.mes).startsWith(m0)).reduce((s, r) => s + (+r.faturamento || 0), 0);
      const L = tab('fin_lancamentos'), up = (o) => { const x = L.find((l) => l.origem === o.origem && l.ref === o.ref); if (x) { if (x.status === 'previsto' || o.origem === 'faturamento') Object.assign(x, { valor: o.valor, ...(o.origem === 'faturamento' ? { data_pagamento: o.data_pagamento } : {}) }); } else L.push({ id: crypto.randomUUID(), comprovante: null, ...o }); };
      if (`${m0}-01` <= hoje) up({ tipo: 'entrada', categoria_id: tab('fin_categorias').find((c) => c.sistema === 'faturamento').id, descricao: 'Faturamento do mês (planilha de resultados)', valor: fat, status: 'pago', data_pagamento: fim < hoje ? fim : hoje, vencimento: null, origem: 'faturamento', ref: 'fat:' + m0 });
      for (const f of tab('fin_fixos').filter((x) => x.ativo)) {
        const ds = []; if (f.frequencia === 'mensal') ds.push(`${m0}-${String(Math.min(f.dia, +fim.slice(8))).padStart(2, '0')}`);
        else for (let d = 1; d <= +fim.slice(8); d++) { const iso = `${m0}-${String(d).padStart(2, '0')}`, w = new Date(iso + 'T12:00:00').getDay() || 7; if (w === f.dia) ds.push(iso); }
        for (const d of ds) if (d >= f.inicio) up({ tipo: 'saida', categoria_id: f.categoria_id, descricao: f.nome, valor: f.valor ?? Math.round(fat * f.pct_faturamento) / 100, status: 'previsto', vencimento: d, data_pagamento: null, origem: 'fixo', ref: `fixo:${f.id}:${d}`, fixo_id: f.id });
      }
      return 0;
    }
    case 'marcar_salarios_pagos': {
      const cs = tab('fin_categorias').find((c) => c.sistema === 'salario').id, L = tab('fin_lancamentos');
      for (const i of tab('folha_itens').filter((x) => b.p_ids.includes(x.id))) {
        const d = b.p_data || new Date().toLocaleDateString('sv'), k = L.findIndex((l) => l.origem === 'salario' && l.ref === 'sal:' + i.id);
        if (b.p_pago) { i.pago_em = d; const o = { tipo: 'saida', categoria_id: cs, descricao: `Salário · ${i.nome} (${i.papel})`, valor: +i.total, status: 'pago', data_pagamento: d, origem: 'salario', ref: 'sal:' + i.id }; if (k >= 0) Object.assign(L[k], o); else L.push({ id: crypto.randomUUID(), ...o }); }
        else { i.pago_em = null; if (k >= 0) L.splice(k, 1); }
      }
      return b.p_ids.length;
    }
    case 'pago_mais_aberto': return [];
    case 'pesquisas_minhas': return [{ id: 'pq1', titulo: 'Visão dos agentes sobre os closers', intro: 'Pesquisa de demonstração.\nO closer não vê quem respondeu.', partes: { 1: 'O cargo de closer', 2: 'O seu closer atual', 3: 'Sugestões' }, aberta: true, minimo: 3, respondi: !!tab('pq_resp').length, respostas: 4, publico: 15,
      perguntas: [{ k: 'q1', parte: 1, tipo: 'aberta', txt: 'Como você enxerga a importância do cargo de Closer?' }, { k: 'q6', parte: 2, tipo: 'notas', closer: true, justifica: true, itens: ['Disponibilidade', 'Foco', 'Relacionamento'], txt: 'Como você avalia de 0 a 10 estas características no seu Closer atual?' }, { k: 'q7', parte: 2, tipo: 'opcao', closer: true, justifica: true, opcoes: ['Sim', 'Não'], txt: 'O seu Closer atual é uma referência profissional para você?' }, { k: 'q10', parte: 3, tipo: 'aberta', closers_veem: true, txt: 'Existe alguém que você indicaria para Closer?' }, { k: 'q11', parte: 4, tipo: 'nota', closer: true, txt: 'Qual impacto o Closer tem no seu resultado? (0 a 10)' }],
      closers: [{ id: 'c1', nome: 'Closer da equipe' }, { id: 'c2', nome: 'Closer geral' }] }];
    case 'pesquisa_minhas_respostas': return (tab('pq_resp').at(-1) || []).map((r) => ({ k: r.k, closer: r.closer_id ? 'Closer' : null, t: r.texto || null, n: r.nota }));
    case 'responder_pesquisa': tab('pq_resp').push(b.p_resp); return null;
    case 'pesquisa_resultados': {
      const anon = sessionStorage.getItem('sto.demo') === 'closer', q = (o) => (anon ? (({ quem, ...r }) => r)(o) : o);
      const R = (xs) => xs.map(q);
      const c1 = [{ k: 'q6', respostas: R([{ quem: 'Agente A', i: 'Disponibilidade', n: 8 }, { quem: 'Agente A', i: 'Foco', n: 9 }, { quem: 'Agente A', i: 'Relacionamento', n: 7 }, { quem: 'Agente A', i: '_obs', t: 'Ajuda bastante.' }, { quem: 'Agente B', i: 'Disponibilidade', n: 6 }, { quem: 'Agente B', i: 'Foco', n: 10 }, { quem: 'Agente B', i: 'Relacionamento', n: 9 }, { quem: 'Agente B', i: '_obs', t: 'Às vezes demora para responder.' }]) },
        { k: 'q7', respostas: R([{ quem: 'Agente A', t: 'Sim' }, { quem: 'Agente A', i: '_obs', t: 'Sempre presente.' }, { quem: 'Agente B', t: 'Não' }, { quem: 'Agente B', i: '_obs', t: 'Falta postura.' }]) }, { k: 'q11', respostas: R([{ quem: 'Agente A', n: 8 }, { quem: 'Agente B', n: 6 }]) }];
      if (anon) return { papel: 'closer', n: 2, minimo: 1, closers: [{ id: 'c1', nome: 'Closer da equipe', n: 2, perguntas: c1 }], geral: [{ k: 'q1', respostas: [{ t: 'Resposta de exemplo.' }, { t: 'Outra resposta.' }] }, { k: 'q10', respostas: [{ t: 'Indico o Agente C.' }] }] };
      return { papel: 'admin', n: 2, minimo: 1, nomes: true, geral: [{ k: 'q1', respostas: [{ quem: 'Agente A', t: 'Resposta de exemplo.' }, { quem: 'Agente B', t: 'Outra resposta.' }] }, { k: 'q10', respostas: [{ quem: 'Agente A', t: 'Indico o Agente C.' }] }],
        closers: [{ id: 'c1', nome: 'Closer da equipe', n: 2, perguntas: c1 }, { id: 'c2', nome: 'Closer geral', n: 1, perguntas: [{ k: 'q7', respostas: [{ quem: 'Agente A', t: 'Sim' }, { quem: 'Agente A', i: '_obs', t: 'Muito bom.' }] }] }] };
    }
    case 'corrigir_pagto_promo': { const r = tab('promo_registros').find((x) => x.id === b.p_id); if (!r) return { __erro: 'Promoção não encontrada.' }; r.valor_pago = +b.p_total; r.pago_em = +b.p_total >= +r.valor ? new Date((b.p_data || new Date().toLocaleDateString('sv')) + 'T12:00:00').toISOString() : null; return null; }
    case 'pagar_promo': { const r = tab('promo_registros').find((x) => x.id === b.p_id); if (!r) return { __erro: 'Promoção não encontrada.' }; const f = +r.valor - (+r.valor_pago || 0), v = b.p_valor ?? f; if (v > f + 0.001) return { __erro: 'O valor é maior do que falta pagar.' }; r.valor_pago = (+r.valor_pago || 0) + v; if (r.valor_pago >= +r.valor) r.pago_em = (b.p_data || new Date().toISOString().slice(0, 10)) + 'T15:00:00Z'; return null; }
    case 'desfazer_pagto_promo': { const r = tab('promo_registros').find((x) => x.id === b.p_id); if (r) Object.assign(r, { valor_pago: 0, pago_em: null }); return null; }
    case 'marcar_promos_pagas': { let n = 0; tab('promo_registros').forEach((r) => { if (b.p_ids.includes(r.id) && (!b.p_pago || r.status === 'validada')) { r.pago_em = b.p_pago ? (b.p_data ? b.p_data + 'T15:00:00Z' : new Date().toISOString()) : null; n++; } }); return n; }
    case 'definir_regra_closer': { const a = tab('agentes').find((x) => x.id === b.p_closer); if (a) { a.meta_agentes = b.p_agentes?.length ? b.p_agentes : null; a.fat_auxilios = !!b.p_fat_auxilios; a.meta_por_agente = b.p_meta_por_agente ?? null; a.pct_base = b.p_pct_base ?? null; a.pct_meta = b.p_pct_meta ?? null; } return null; }
    case 'contas_para_ficha': return [{ id: 'c-sto', nome: 'Demonstração STO', perfil: 'admin', funcao: 'STO', ligada_a: null }, { id: 'c-dir', nome: 'Demonstração Diretoria', perfil: 'diretoria', funcao: 'Diretoria', ligada_a: null }, { id: 'c-hd', nome: 'Lara', perfil: 'lider', funcao: 'Head', ligada_a: null }];
    case 'colaboradores_codigos': return tab('agentes').filter((a) => a.ativo).map((a) => ({ origem: 'agente', id: a.id, nome: a.nome, funcao: a.papel === 'closer' ? 'Closer' : 'Agente', equipe: tab('equipes').find((e) => e.id === (a.equipe_id || a.escopo_equipe_id))?.nome || 'Geral', codigo: a.codigo || null }))
      .concat([{ origem: 'perfil', id: UID, nome: 'Demonstração', funcao: 'STO', equipe: '—', codigo: null }]);
    case 'definir_codigo': {
      const novo = String(b.p_codigo || '').toUpperCase().replace(/\s/g, '') || null;
      if (novo && !/^[A-Z]{2,4}-\d{1,4}$/.test(novo)) return { __erro: 'Use o formato SIGLA-000 (ex.: AG-001, SUP-002, STO-020).' };
      const a = tab('agentes').find((x) => x.id === b.p_id); if (novo && tab('agentes').some((x) => x.codigo === novo && x !== a)) return { __erro: `O código ${novo} já é de outra pessoa.` };
      if (a) { const velho = a.codigo; a.codigo = novo; tab('inv_itens').forEach((i) => { if (velho && i.responsavel === velho) { i.responsavel = novo; i.codigo = novo || i.codigo; } }); }
      return novo;
    }
    case 'ponto_pessoas': return pessoasPonto();
    case 'ponto_dias_expediente': return [...new Set(tab('ponto_batidas').filter((x) => x.dia >= b.p_ini && x.dia <= b.p_fim).map((x) => x.dia))].sort();
    case 'bater_ponto': {
      const ordem = ['entrada', 'almoco_saida', 'almoco_volta', 'pausa_saida', 'pausa_volta', 'saida'], hoje = new Date().toLocaleDateString('sv');
      const minhas = tab('ponto_batidas').filter((x) => x.perfil_id === UID && x.dia === hoje);
      if (minhas.some((x) => x.tipo === b.p_tipo)) return { __erro: 'Essa batida já foi registrada hoje. Se estiver errada, peça a correção.' };
      if (minhas.some((x) => ordem.indexOf(x.tipo) > ordem.indexOf(b.p_tipo))) return { __erro: 'Essa batida vem antes de uma que você já registrou hoje. Peça a correção.' };
      const h = new Date().toISOString(); tab('ponto_batidas').push({ id: Date.now(), perfil_id: UID, dia: hoje, tipo: b.p_tipo, hora: h, origem: 'batida' }); return h;
    }
    case 'agentes_novatos': return tab('agentes').filter((a) => a.papel === 'agente' && a.ativo).slice(-2).map((a) => a.id);
    case 'sac_nomes': return pessoasPonto().map((x) => ({ id: x.id, nome: x.avatar || x.nome }));
    case 'decidir_correcao': {
      const s0 = tab('ponto_solicitacoes').find((x) => String(x.id) === String(b.p_id)); if (!s0) return null;
      if (b.p_aprovar) { const h = new Date(`${s0.dia}T${String(s0.hora).slice(0, 5)}:00-03:00`).toISOString(), ex = tab('ponto_batidas').find((x) => x.perfil_id === s0.perfil_id && x.dia === s0.dia && x.tipo === s0.tipo);
        if (ex) Object.assign(ex, { hora_original: ex.hora_original || ex.hora, hora: h, origem: 'correcao' }); else tab('ponto_batidas').push({ id: Date.now(), perfil_id: s0.perfil_id, dia: s0.dia, tipo: s0.tipo, hora: h, origem: 'correcao' }); }
      Object.assign(s0, { status: b.p_aprovar ? 'aprovada' : 'recusada', resposta: b.p_resposta || null, decidido_nome: 'Demonstração' }); return null;
    }
    case 'auxilios_closers': { const m = String(b.p_mes).slice(0, 7); return tab('agentes').filter((a) => a.papel === 'closer' && a.ativo).map((a) => ({ closer_id: a.id, nome: a.nome, rotulo: a.rotulo || tab('equipes').find((e) => e.id === a.escopo_equipe_id)?.nome || 'Geral', auxilios: tab('resultados_contas').filter((r) => r.auxiliar_id === a.id && String(r.mes).slice(0, 7) === m).length })).sort((x, y) => y.auxilios - x.auxilios); }
    case 'pote_semana': { const j = JSON.parse(JSON.stringify(POTE)); if (p === 'agente') { delete j.agentes; delete j.agente_time; delete j.agente_escritorio; j.minha_equipe = 'tit'; } return j; }
    case 'resumo_equipe': { const m = (b.p_mes || '').slice(0, 7), c = tab('resultados_contas').filter((r) => r.equipe_id === 'tit' && r.data?.startsWith(m)); return { equipe: 'ALFA', mes: b.p_mes, meta: 46, contas: c.length, faturamento: c.reduce((s, r) => s + (+r.faturamento || 0), 0), ticket: c.length ? Math.round(c.reduce((s, r) => s + (+r.faturamento || 0), 0) / c.length) : 0, top: { nome: 'Bianca Prado', contas: 4, faturamento: 2900 } }; }
    case 'meu_aniversario': return { aniversario: p === 'agente', nome: 'Bianca' };
    case 'vendas_hoje': return { total: 0, faturamento: 0, ultimas: [] };
    case 'ligacoes_novas': return 0;
    case 'inv_colaboradores': return tab('agentes').filter((a) => a.ativo && a.codigo).map((a) => ({ codigo: a.codigo, nome: a.nome, equipe: tab('equipes').find((e) => e.id === (a.equipe_id || a.escopo_equipe_id))?.nome || 'Geral', funcao: a.papel === 'closer' ? 'Closer' : 'Agente' })).sort((x, y) => x.codigo.localeCompare(y.codigo)).concat([
      { codigo: 'STO-001', nome: 'Demonstração STO', equipe: '—', funcao: 'STO' }, { codigo: 'DIR-001', nome: 'Demonstração Diretoria', equipe: '—', funcao: 'Diretoria' },
      { codigo: 'FIN-001', nome: 'Demonstração Financeiro', equipe: '—', funcao: 'Financeiro' }, { codigo: 'SUP-001', nome: 'Demonstração Suporte', equipe: '—', funcao: 'Suporte' },
      { codigo: 'HD-001', nome: 'Lara', equipe: 'ALFA', funcao: 'Head' }, { codigo: 'HD-002', nome: 'Ivar', equipe: 'BETA', funcao: 'Head' }]);
    case 'ver_admissao': return [{ valido: true, nome_previsto: 'Pessoa de teste' }];
    case 'criar_link_admissao': case 'criar_convite': case 'criar_redefinicao': case 'gerar_chave_planilha': return 'demonstracao' + Math.random().toString(36).slice(2, 10);
    case 'definir_salario': { const f = tab('funcionarios').find((x) => x.id === b.p_id); if (f) f.salario = b.p_valor; return null; }
    case 'decidir_promocao': { const r = tab('promo_registros').find((x) => x.id === b.p_id); if (r) r.status = { validar: 'validada', recusar: 'recusada', reembolso: 'cancelada', manter: 'validada' }[b.p_acao] || r.status; return null; }
    case 'contratar_candidato': { const c = tab('candidatos').find((x) => x.id === b.p_id); const id = 'novo' + Date.now(); if (c) { c.situacao = 'contratado'; c.agente_id = id; } return id; }
    default: return null;
  }
}

export async function demoFetch(entrada, init = {}) {
  await base();
  const url = new URL(typeof entrada === 'string' ? entrada : entrada.url), path = url.pathname, metodo = (init.method || 'GET').toUpperCase();
  const hd = new Headers(init.headers || {});
  const agora = Math.floor(Date.now() / 1000);
  if (path.startsWith('/auth/v1/token')) {
    const pl = btoa(JSON.stringify({ sub: UID, exp: agora + 86400, role: 'authenticated' })).replace(/=+$/, '');
    return resp({ access_token: 'e30.' + pl + '.demo', token_type: 'bearer', expires_in: 86400, expires_at: agora + 86400, refresh_token: 'demo', user: { id: UID, aud: 'authenticated', role: 'authenticated' } });
  }
  if (path.startsWith('/auth/v1/user')) return resp({ id: UID, aud: 'authenticated', role: 'authenticated' });
  if (path.startsWith('/auth/v1/logout')) return new Response(null, { status: 204 });
  if (path.startsWith('/storage/')) return resp({ signedURL: null, message: 'Arquivos não ficam disponíveis no modo demonstração.' }, 400);
  if (path.startsWith('/functions/v1/acesso-candidato')) {
    // simulação: login com os dois primeiros nomes e uma senha de exemplo
    const c = tab('candidatos').find((x) => x.id === JSON.parse(init.body || '{}').candidato);
    const nome = String(c?.nome || 'Candidato Exemplo').split(/\s+/).filter((w, i) => i === 0 || !/^(da|de|do|das|dos|e)$/i.test(w)).slice(0, 2).join(' ');
    return resp({ ok: true, login: nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '.'), nome_login: nome, senha: 'Kp7mQx48#' });
  }
  if (path.startsWith('/functions/')) return resp({ erro: 'Indisponível no modo demonstração.' }, 400);
  const m = path.match(/\/rest\/v1\/(rpc\/)?(\w+)/);
  if (!m) return resp({});
  const corpo = init.body ? JSON.parse(init.body) : {};
  if (m[1]) { const r = rpc(m[2], corpo); return r && r.__erro ? resp({ message: r.__erro, code: 'P0001' }, 400) : resp(r); }
  const T = tab(m[2]), q = lerQuery(url.searchParams), unico = (hd.get('accept') || '').includes('vnd.pgrst.object'), pref = hd.get('prefer') || '';
  if (metodo === 'GET' || metodo === 'HEAD') {
    let rows = T.filter((r) => casa(r, q.filtros));
    if (q.order) for (const o of q.order.split(',').reverse()) { const [c, d] = o.split('.'); const desc = d === 'desc'; rows = rows.slice().sort((a, b) => { const x = a[c] ?? '', y = b[c] ?? ''; return (x > y ? 1 : x < y ? -1 : 0) * (desc ? -1 : 1); }); }
    const total = rows.length, rg = hd.get('range');
    if (q.limit != null) rows = rows.slice(q.offset, q.offset + q.limit); else if (rg) { const [a, z] = rg.split('-').map(Number); rows = rows.slice(a, z + 1); }
    rows = rows.map((r) => { const o = { ...r }; for (const [k, fn] of Object.entries(EMB)) if (q.sel.includes(k + '(')) o[k] = fn(r); return o; });
    const cr = { 'Content-Range': `0-${Math.max(rows.length - 1, 0)}/${total}` };
    if (metodo === 'HEAD') return new Response(null, { status: 200, headers: cr });
    if (unico) return rows.length ? resp(rows[0], 200, cr) : resp({ code: 'PGRST116', message: 'Nenhum registro' }, 406);
    return resp(rows, 200, cr);
  }
  if (metodo === 'POST') {
    const lista = Array.isArray(corpo) ? corpo : [corpo], feitos = [];
    for (const r0 of lista) {
      const r = { id: crypto.randomUUID(), criado_em: new Date().toISOString(), ...r0 };
      if (m[2] === 'tarefas') { r.criado_por ||= UID; r.status ||= 'afazer'; }
      if (m[2] === 'feed_avisos') Object.assign(r, { criado_por: UID, autor_nome: 'Demonstração', autor_rotulo: { admin: 'STO', suporte: 'Suporte', lider: 'Head', diretoria: 'Diretoria' }[demoAtivo()] || '' });
      if (m[2] === 'inv_itens' && !r.codigo) r.codigo = r.responsavel ? r.responsavel : `${r.prefixo}-${String(T.filter((x) => /^[A-Z]+-\d+$/.test(x.codigo || '') && x.codigo.startsWith(r.prefixo + '-')).length + 1).padStart(4, '0')}`;
      const chave = q.onConflict ? q.onConflict.split(',') : pref.includes('resolution') ? ['id'] : null;
      const ex = chave && T.find((x) => chave.every((k) => String(x[k]) === String(r[k])));
      if (ex) { if (!pref.includes('ignore-duplicates')) Object.assign(ex, r0); feitos.push(ex); continue; }
      T.push(r); feitos.push(r);
    }
    return resp(unico ? feitos[0] : feitos, 201);
  }
  if (metodo === 'PATCH') { const rows = T.filter((r) => casa(r, q.filtros)); rows.forEach((r) => { const antes = r.responsavel; Object.assign(r, corpo); if (m[2] === 'inv_itens' && 'responsavel' in corpo && antes !== r.responsavel) r.codigo = r.responsavel ? r.responsavel : `${r.prefixo}-${String(T.filter((x) => /^[A-Z]+-\d+$/.test(x.codigo || '') && x.codigo.startsWith(r.prefixo + '-')).length + 1).padStart(4, '0')}`; }); return resp(unico ? rows[0] : rows); }
  if (metodo === 'DELETE') { const fica = T.filter((r) => !casa(r, q.filtros)); T.length = 0; T.push(...fica); return resp([]); }
  return resp({});
}
