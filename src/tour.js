/* Tour de primeiro acesso: passa pelos itens do menu que a pessoa tem, com o texto do perfil dela.
   Aparece uma vez por conta (fica guardado neste navegador) e pode ser revisto pelo botão "Tour" no rodapé do menu. */
import { esc } from './ui.js';

const BOAS = {
  admin: 'Aqui você acompanha toda a operação: resultados, produtividade, feedbacks, qualidade e as promoções para validar.',
  lider: 'Aqui você acompanha a sua equipe: resultados, feedbacks, habilidades, tarefas e o seu salário.',
  diretoria: 'Aqui você tem a visão de todas as equipes, dos heads e do financeiro, sem precisar pedir relatório.',
  closer: 'Aqui você vê o resultado das equipes que atende, os seus auxílios e o seu salário.',
  agente: 'Aqui você vê o seu resultado, o da sua equipe, o seu salário e os feedbacks e tarefas que recebe.',
  financeiro: 'Aqui você confere o cálculo de cada pessoa, ajusta a folha e envia o demonstrativo para cada um confirmar.',
  suporte: 'Aqui você valida promoções, confere reembolsos e registra ocorrências dos agentes.',
};

// texto de cada tela; quando muda por perfil, vem como objeto { perfil: texto, _: padrão }
const TELA = {
  resultados: { _: 'Contas, faturamento, meta do mês, destaques e conversão de leads. Filtre por equipe e por agente.', lider: 'Resultado da empresa e da sua equipe: contas, meta, destaques e conversão de leads.', financeiro: 'Vendas e faturamento da empresa, das equipes, dos closers e de cada agente.' },
  head: { _: 'Seu faturamento, comissão e salário do mês, com calculadora e histórico. O demonstrativo do financeiro aparece aqui para você confirmar.',
    closer: 'Seus auxílios, impacto na equipe e efetividade, suas metas e o seu salário. O demonstrativo do financeiro aparece aqui para você confirmar.',
    admin: 'Seu faturamento, comissão e salário de STO. O demonstrativo do financeiro aparece aqui para você confirmar.' },
  eu: { _: 'Seu resultado e seu salário do mês, o plano de comissão e as promoções. Quando o financeiro enviar o demonstrativo, você confirma ou contesta aqui mesmo.' },
  pote: { _: 'Competição semanal entre as equipes: meta do dia e clientes de perfil alto enchem o cofre. Acompanhe os pontos da sua equipe.' },
  financeiro: { _: 'Salário de cada pessoa por equipe: fixo, comissão, promoções validadas e descontos. O que ainda está em validação aparece à parte.',
    financeiro: 'Cálculo de todos (STO, heads, closers e agentes). Em "Regras de remuneração" você muda salários, percentuais e metas; em "Comissões" cria comissões fixas que valem todo mês; o histórico guarda cada mudança.' },
  folha: { _: 'Empresa: o que entrou e saiu no mês, por grupo e categoria, comparado com o mês anterior. Salários: cálculo de cada pessoa, ajustes e pagamento com data. Semanal: promoções pagas na semana.' },
  confirmacao: { _: 'Envie o demonstrativo do mês para cada pessoa confirmar e acompanhe quem confirmou, contestou ou não respondeu.' },
  caixa: { _: 'Entradas e saídas pela data do pagamento, contas a pagar com vencimento, gastos fixos (mensais e semanais), categorias, comprovantes, fechamento do mês e planilha para o contador.' },
  promocoes: { _: 'Promoções do mês: o que está validado é pago no salário ou na folha semanal, conforme a promoção; o resto aparece como parcial.',
    suporte: 'Valide os clientes de perfil alto, confira as contas que saíram da planilha (reembolso ou manter) e crie campanhas do mês.',
    admin: 'Valide os clientes de perfil alto e confira as contas que saíram da planilha (reembolso ou manter).',
    diretoria: 'Resumo do pote de ouro e das promoções do mês. Você também pode criar campanhas do mês.' },
  ponto: { _: 'Seu ponto: bata as 6 batidas do dia (entrada, almoço, volta, pausa, volta e saída). Cada uma só uma vez; se errar, peça a correção no espelho.' },
  pontogestao: { _: 'Presença de todos: quem bateu hoje, atrasos, faltas, correções, justificativas, banco de horas e espelho para imprimir.', diretoria: 'Acompanhe a presença: atrasos, faltas, banco de horas e espelho de ponto.' },
  painel: { _: 'Resumo do dia: quem está produzindo, faixas de tempo falado e marcações.', suporte: 'Aniversariantes do mês, quem completa ano de casa, férias vencendo ou agendadas e o calendário da equipe.' },
  produtividade: { _: 'Tempo falado, contatos e discagens por agente e por dia.' },
  feedbacks: { _: 'Equipes, heads e agentes num só lugar. Clique no agente para abrir a ficha com resumo, feedbacks, habilidades, tarefas e ocorrências.',
    lider: 'Sua equipe e os seus agentes. Clique no agente para abrir a ficha: resumo, feedbacks para aplicar, habilidades, tarefas, ocorrências e salário.',
    closer: 'Agentes das equipes que você atende. Clique no agente para abrir a ficha.' },
  agente: { _: 'Escolha o agente para ver a ficha.', financeiro: 'Ficha de cada agente com os números e o salário do mês.', suporte: 'Ficha de cada agente com as ocorrências. Registre uma nova por aqui.' },
  habilidades: { _: 'Mapa de habilidades por equipe, com a constância de aplicação. Avalie e acompanhe a evolução.' },
  ligacoes: { _: 'Ligações recebidas e enviadas, com player, velocidade e transcrição. A biblioteca guarda as ligações em pastas.',
    agente: 'Ligações que o seu head ou o STO enviaram para você ouvir. Elas ficam disponíveis por 7 dias.' },
  tarefas: { _: 'Quadro A fazer, Fazendo e Feito. Em "Minhas tarefas" você também cria tarefas para você mesmo.',
    lider: 'Passe tarefas para os agentes da equipe e acompanhe quem está em dia. Em "Minhas tarefas" ficam as suas.',
    agente: 'Tarefas que você recebeu e as que você criar para si. Mova o card e marque o checklist.' },
  qualidade: { _: 'Ocorrências por equipe e agente, com a sugestão da matriz. Multas viram desconto no salário do mês.' },
  recrutamento: { _: 'Turmas de seleção: funil por etapas, candidatos com comentários e aprovações, e os feedbacks da turma no treinamento.', lider: 'As turmas em que você é responsável: acompanhe o funil, comente e aprove candidatos, e veja os feedbacks do treinamento.', suporte: 'Crie turmas, adicione candidatos, mova pelo funil e registre os feedbacks do treinamento. Contratado vira agente com um clique.' },
  minhaequipe: { _: 'O resultado da sua equipe no mês (contas, meta e quem está na frente) e o pote de ouro da semana.' },
  minhaprod: { _: 'Seu tempo falado, discagens, atendidas e contatos por dia, semana ou mês, comparando com o período anterior. A cor das barras mostra a faixa de tempo falado.' },
  meusfeedbacks: { _: 'Todos os feedbacks que o seu head aplicou com você, mês a mês. Clique em um para rever.' },
  minhasocorrencias: { _: 'Advertências, multas e outras providências registradas com você. Multas aparecem com o valor descontado do salário.' },
  funcionarios: { _: 'Todos os funcionários por setor, com o salário inicial.', lider: 'Fichas de admissão da sua equipe. Você pode definir ou corrigir o salário inicial.', suporte: 'Cadastre funcionários ou envie o link de admissão para a pessoa preencher. Aqui também ficam os setores e o saldo de férias.' },
  importacoes: { _: 'Envie o CSV da telefonia e o CSV de leads do Master. A aba Pendências mostra o que precisa ser confirmado.' },
  relatorios: { _: 'Relatórios comparando períodos, por operação, equipe ou agente.' },
  configuracoes: { _: 'Cadastros, acessos (links de primeiro acesso) e parâmetros do sistema.' },
};
const FIM = 'Avisos aparecem no canto da tela quando chega algo para você: tarefa nova, ligação, demonstrativo ou venda fechada. Para rever este tour, use o botão "Tour" no rodapé do menu.';

const chave = (p) => 'sto.tour.' + p.id;
export function tourPendente(p) { if (p?.perfil === 'candidato') return false; try { return !sessionStorage.getItem('sto.demo') && !localStorage.getItem(chave(p)); } catch { return false; } }

export function iniciarTour(ctx, rotulo) {
  const p = ctx.perfil; if (!p) return;
  try { localStorage.setItem(chave(p), '1'); } catch { /* sem armazenamento */ }   // aparece sozinho uma vez só, mesmo se a página recarregar no meio
  const links = [...document.querySelectorAll('nav a[href^="#"]')];
  const passos = [{ t: `Bem-vindo, ${p.nome.split(' ')[0]}`, x: BOAS[p.perfil] || '' }];
  for (const a of links) {
    const r = a.getAttribute('href').slice(1), tx = TELA[r]; if (!tx) continue;
    passos.push({ el: a, t: rotulo(r, a), x: tx[p.perfil] || tx._ });
  }
  passos.push({ el: document.querySelector('.me'), t: 'Pronto', x: FIM });
  let i = 0;
  const ov = document.createElement('div'); ov.id = 'tour';
  ov.innerHTML = '<div class="tfoco"></div><div class="tcard" role="dialog" aria-live="polite"></div>';
  document.body.appendChild(ov);
  const foco = ov.querySelector('.tfoco'), card = ov.querySelector('.tcard');
  const fim = () => { try { localStorage.setItem(chave(p), '1'); } catch { /* sem armazenamento */ } ov.remove(); removeEventListener('resize', mostrar); removeEventListener('keydown', tecla); };
  function mostrar() {
    const s = passos[i], el = s.el && s.el.offsetParent ? s.el : null;
    card.innerHTML = `<div class="sm mut">${i + 1} de ${passos.length}</div><b>${esc(s.t)}</b><p>${esc(s.x)}</p>
      <div class="row" style="gap:8px"><button class="lgh" data-tr="pular">${i === passos.length - 1 ? '' : 'Pular'}</button><span class="sp"></span>${i ? '<button class="btn s" data-tr="ant">Voltar</button>' : ''}<button class="btn p s" data-tr="prox">${i === passos.length - 1 ? 'Começar' : 'Próximo'}</button></div>`;
    if (el) {
      el.scrollIntoView({ block: 'nearest' });
      const r = el.getBoundingClientRect();
      Object.assign(foco.style, { display: 'block', left: r.left - 6 + 'px', top: r.top - 4 + 'px', width: r.width + 12 + 'px', height: r.height + 8 + 'px' });
      const top = Math.min(Math.max(12, r.top - 10), innerHeight - card.offsetHeight - 12), esq = r.right + 18;
      Object.assign(card.style, esq + 340 < innerWidth ? { left: esq + 'px', top: top + 'px', transform: 'none' } : { left: '50%', top: 'auto', bottom: '16px', transform: 'translateX(-50%)' });
    } else {
      Object.assign(foco.style, { display: 'block', left: '50%', top: '50%', width: '0px', height: '0px' });
      Object.assign(card.style, { left: '50%', top: '50%', bottom: 'auto', transform: 'translate(-50%,-50%)' });
    }
    card.querySelector('[data-tr="prox"]').focus();
  }
  function tecla(e) { if (e.key === 'Escape') fim(); else if (e.key === 'ArrowRight') { if (i < passos.length - 1) { i++; mostrar(); } } else if (e.key === 'ArrowLeft' && i) { i--; mostrar(); } }
  ov.addEventListener('click', (e) => {
    const a = e.target.closest('[data-tr]')?.dataset.tr; if (!a) return;
    if (a === 'pular') return fim();
    if (a === 'ant') { i--; return mostrar(); }
    if (i === passos.length - 1) return fim();
    i++; mostrar();
  });
  addEventListener('resize', mostrar); addEventListener('keydown', tecla);
  mostrar();
}
