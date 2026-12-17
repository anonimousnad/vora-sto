/* Chat: ligação com o servidor (Supabase). Monta o mesmo estado que a tela usa na demonstração
   (pessoas, conversas, mensagens, amizades, figurinhas) e faz cada ação no banco. */
import { sb } from '../sb.js';

let EU = null;                      // id do meu perfil
const id = (x) => (x === EU ? 'eu' : x);
const srvId = (x) => (x === 'eu' ? EU : x);
const urls = new Map();             // caminho no storage -> link temporário
const ms = (t) => new Date(t).getTime();

async function assinar(paths) {
  const falta = [...new Set(paths.filter((p) => p && !urls.has(p)))];
  for (let i = 0; i < falta.length; i += 100) {
    const { data } = await sb.storage.from('chat').createSignedUrls(falta.slice(i, i + 100), 6 * 3600);
    (data || []).forEach((d) => { if (d.signedUrl) urls.set(d.path, d.signedUrl); });
  }
}
export const urlDe = (p) => urls.get(p) || null;

/* carrega tudo do servidor e devolve { P, S, TXT, MEM } no formato da tela */
export async function carregarServidor(eu, somAnt) {
  EU = eu;
  const [pe, am, cv, pt, fx, fg] = await Promise.all([
    sb.rpc('chat_pessoas'), sb.from('chat_amizades').select('*'), sb.from('chat_conversas').select('*'),
    sb.from('chat_part').select('*'), sb.from('chat_fixadas').select('*'), sb.from('chat_figurinhas').select('*').order('criada_em', { ascending: false }),
  ]);
  for (const r of [pe, am, cv, pt, fx, fg]) if (r.error) throw r.error;
  const gente = pe.data || [], eu0 = gente.find((p) => p.id === EU);
  const P = gente.filter((p) => p.id !== EU).map((p) => ({ id: p.id, nome: p.nome, papel: p.papel, status: p.status, msg: p.recado || '', fotoPath: p.foto_path }));
  const nomeDe = (x) => (x === EU ? 'Você' : gente.find((p) => p.id === x)?.nome || 'Alguém');
  const meus = (pt.data || []).filter((x) => x.perfil_id === EU), conv = cv.data || [];
  // mensagens de cada conversa (decifradas no servidor)
  const lotes = await Promise.all(meus.map((m) => sb.rpc('chat_mensagens', { p_conv: m.conversa_id, p_lim: 300 })));
  const todas = lotes.flatMap((r) => r.data || []);
  const idsMsg = todas.map((m) => m.id);
  const [re, vo] = idsMsg.length ? await Promise.all([sb.from('chat_reacoes').select('*').in('msg_id', idsMsg), sb.from('chat_votos').select('*').in('msg_id', idsMsg)]) : [{ data: [] }, { data: [] }];
  const paths = [eu0?.foto_path, ...P.map((p) => p.fotoPath), ...todas.map((m) => m.dados?.path), ...(fg.data || []).map((f) => f.path)];
  await assinar(paths);
  P.forEach((p) => { p.foto = p.fotoPath ? urlDe(p.fotoPath) : null; });
  const TXT = new Map(), MEM = new Map(), figsVistas = {};
  const S = {
    eu: { status: eu0?.status === 'ausente' && !eu0?.foto_path && !eu0?.recado ? 'disponivel' : eu0?.status || 'disponivel', msg: eu0?.recado || '', foto: eu0?.foto_path ? urlDe(eu0.foto_path) : null, fotoPath: eu0?.foto_path || null },
    amigos: [], recebidos: [], enviados: [], convs: [], msgs: [], nl: {}, som: somAnt, figs: [], figsVistas, h: [],
  };
  (am.data || []).forEach((a) => {
    const outro = a.de === EU ? a.para : a.de;
    if (a.status === 'aceita') S.amigos.push(outro); else if (a.para === EU) S.recebidos.push(outro); else S.enviados.push(outro);
  });
  S.amizades = am.data || [];
  for (const m0 of meus) {
    const c = conv.find((x) => x.id === m0.conversa_id); if (!c) continue;
    const ps = (pt.data || []).filter((x) => x.conversa_id === c.id);
    S.convs.push({ id: c.id, tipo: c.tipo, nome: c.nome, membros: ps.map((x) => id(x.perfil_id)), admins: ps.filter((x) => x.admin).map((x) => id(x.perfil_id)), criador: id(c.criador),
      exp: +c.exp_ms, tema: c.tema, emoji: c.emoji === 'like' ? '👍' : c.emoji, fix: m0.fix, arq: m0.arq, oculta: m0.oculta,
      mudo: !m0.mudo_ate ? 0 : (m0.mudo_ate === 'infinity' || !(ms(m0.mudo_ate) < 9e15)) ? -1 : ms(m0.mudo_ate), criada: ms(c.criada_em), ultima: ms(c.ultima_em),
      fixadas: (fx.data || []).filter((f) => f.conversa_id === c.id).sort((a, b) => ms(a.em) - ms(b.em)).map((f) => f.msg_id),
      _lidoOutros: ps.filter((x) => x.perfil_id !== EU).map((x) => ms(x.lido_ate)) });
    const meusLido = ms(m0.lido_ate);
    let nl = 0;
    todas.filter((m) => m.conversa_id === c.id).forEach((m) => {
      const t = ms(m.criada_em), d = m.dados || {};
      const msg = { id: m.id, c: c.id, de: id(m.de), t, tipo: m.tipo, rea: {}, resp: m.resp_id, enc2: m.encaminhada, mencoes: (m.mencoes || []).map(id),
        exp: m.expira_em ? ms(m.expira_em) : null, apagada: m.apagada, fig: d.fig, nome: d.nome, tam: d.tam, path: d.path, pergunta: d.pergunta, multi: d.multi,
        opcoes: d.opcoes ? d.opcoes.map((o, i) => ({ t: o, v: (vo.data || []).filter((v) => v.msg_id === m.id && v.opcao === i).map((v) => id(v.perfil_id)) })) : undefined };
      msg.lida = m.de === EU ? (c.tipo === 'p' ? S.convs[S.convs.length - 1]._lidoOutros.some((x) => x >= t) : true) : t <= meusLido;
      if (m.tipo === 'sis') msg._s = `${nomeDe(m.de)} ${m.texto || ''}`;
      else if (m.tipo === 'cham') msg._s = m.texto || '';
      else if (m.texto != null) TXT.set(m.id, m.texto);
      if (d.path && urlDe(d.path)) { MEM.set(m.id, urlDe(d.path)); if (m.tipo === 'fig') figsVistas[d.fig] = urlDe(d.path); }
      (re.data || []).filter((r) => r.msg_id === m.id).forEach((r) => { (msg.rea[r.emoji] ||= []).push(id(r.perfil_id)); });
      if (m.de !== EU && m.tipo !== 'sis' && t > meusLido) nl++;
      S.msgs.push(msg);
    });
    if (nl || m0.nao_lida) S.nl[c.id] = Math.max(nl, m0.nao_lida ? 1 : 0);
  }
  S.figs = (fg.data || []).map((f) => ({ id: 'u:' + f.id, url: urlDe(f.path), path: f.path, rid: f.id }));
  S.figs.forEach((f) => { figsVistas[f.id] = f.url; });
  return { P, S, TXT, MEM };
}

/* tempo real: qualquer mudança nas tabelas do chat avisa a tela */
let canal = null, canalDig = null;
export function ouvir(aoMudar, aoDigitar) {
  if (canal) return;
  canal = sb.channel('chat-db');
  ['chat_msgs', 'chat_part', 'chat_reacoes', 'chat_votos', 'chat_fixadas', 'chat_amizades', 'chat_conversas', 'chat_perfis']
    .forEach((t) => canal.on('postgres_changes', { event: '*', schema: 'public', table: t }, (p) => aoMudar(t, p)));
  canal.subscribe();
  canalDig = sb.channel('chat-digitando', { config: { broadcast: { self: false } } });
  canalDig.on('broadcast', { event: 'dig' }, ({ payload }) => aoDigitar(payload)).subscribe();
}
export function avisarDigitando(conv) { canalDig?.send({ type: 'broadcast', event: 'dig', payload: { conv, de: EU } }); }
export const idLocal = id;

/* ---------- ações ---------- */
const ok = (r) => { if (r.error) throw r.error; return r.data; };
const nomeArq = (n) => String(n || 'arquivo').replace(/[^\w.\-]+/g, '_').slice(-80);
export async function enviarSrv(c, d, arquivo) {
  const dados = {};
  if (arquivo) {
    const path = `conv/${c.id}/${crypto.randomUUID()}-${nomeArq(d.nome || (d.tipo === 'aud' ? 'audio.webm' : 'arquivo'))}`;
    ok(await sb.storage.from('chat').upload(path, arquivo, { contentType: arquivo.type || undefined }));
    Object.assign(dados, { path, nome: d.nome || null, tam: arquivo.size });
  } else if (d.path) {
    // encaminhar: o arquivo é copiado para a pasta da conversa de destino (cada conversa só lê a própria pasta)
    let path = d.path;
    if (d.tipo !== 'fig' && path.startsWith('conv/') && path.split('/')[1] !== String(c.id)) {
      const novo = `conv/${c.id}/${crypto.randomUUID()}-${nomeArq(d.nome || path.split('/').pop())}`;
      ok(await sb.storage.from('chat').copy(path, novo)); path = novo;
    }
    Object.assign(dados, { path, nome: d.nome || null, tam: d.tam || null });
  }
  if (d.tipo === 'fig') { dados.fig = d.fig; if (d.figPath) dados.path = d.figPath; }
  if (d.tipo === 'enq') Object.assign(dados, { pergunta: d.pergunta, multi: !!d.multi, opcoes: d.opcoes.map((o) => o.t) });
  return ok(await sb.rpc('chat_enviar', { p_conv: c.id, p_tipo: d.tipo, p_texto: d.texto ?? null, p_dados: dados, p_resp: d.resp || null,
    p_mencoes: (d.mencoes || []).map(srvId), p_encaminhada: !!d.enc2 }));
}
export const reagirSrv = async (msgId, emoji, tirar) => { ok(await sb.from('chat_reacoes').delete().eq('msg_id', msgId).eq('perfil_id', EU)); if (!tirar) ok(await sb.from('chat_reacoes').insert({ msg_id: msgId, perfil_id: EU, emoji })); };
export const votarSrv = async (msgId, opcoes) => { ok(await sb.from('chat_votos').delete().eq('msg_id', msgId).eq('perfil_id', EU)); if (opcoes.length) ok(await sb.from('chat_votos').insert(opcoes.map((o) => ({ msg_id: msgId, perfil_id: EU, opcao: o })))); };
export const ocultarSrv = async (msgId) => ok(await sb.from('chat_ocultas').insert({ msg_id: msgId, perfil_id: EU }));
export const apagarSrv = async (msgId) => ok(await sb.rpc('chat_apagar', { p_msg: msgId }));
export const fixarMsgSrv = async (convId, msgId, tirar) => ok(tirar ? await sb.from('chat_fixadas').delete().eq('conversa_id', convId).eq('msg_id', msgId) : await sb.from('chat_fixadas').insert({ conversa_id: convId, msg_id: msgId, por: EU }));
export const configSrv = async (convId, o) => ok(await sb.rpc('chat_config', { p_conv: convId, p_exp: o.exp ?? null, p_tema: o.tema ?? null, p_emoji: o.emoji ?? null }));
export const partSrv = async (convId, o) => ok(await sb.from('chat_part').update(o).eq('conversa_id', convId).eq('perfil_id', EU));
export const lerSrv = async (convId) => ok(await sb.from('chat_part').update({ lido_ate: new Date().toISOString(), nao_lida: false }).eq('conversa_id', convId).eq('perfil_id', EU));
export const limparSrv = async (convId) => ok(await sb.rpc('chat_limpar', { p_conv: convId }));
export const sairSrv = async (convId) => ok(await sb.rpc('chat_sair', { p_conv: convId }));
export const membroSrv = async (convId, pessoa, acao) => ok(await sb.rpc('chat_membro', { p_conv: convId, p_perfil: srvId(pessoa), p_acao: acao }));
export const grupoSrv = async (nome, membros, exp) => ok(await sb.rpc('chat_grupo', { p_nome: nome, p_membros: membros.map(srvId), p_exp: exp }));
export const privadaSrv = async (outro) => ok(await sb.rpc('chat_privada', { p_outro: srvId(outro) }));
export const pedirSrv = async (outro) => ok(await sb.from('chat_amizades').insert({ de: EU, para: srvId(outro) }));
export const aceitarSrv = async (outro) => ok(await sb.from('chat_amizades').update({ status: 'aceita' }).eq('de', srvId(outro)).eq('para', EU));
export const desfazerAmizadeSrv = async (outro) => { const o = srvId(outro); ok(await sb.from('chat_amizades').delete().or(`and(de.eq.${EU},para.eq.${o}),and(de.eq.${o},para.eq.${EU})`)); };
export async function perfilSrv(o) { ok(await sb.from('chat_perfis').upsert({ perfil_id: EU, ...o, atualizado_em: new Date().toISOString() }, { onConflict: 'perfil_id' })); }
export async function fotoSrv(blob) {
  const path = `perfil/${EU}/foto-${Date.now()}.jpg`;
  ok(await sb.storage.from('chat').upload(path, blob, { contentType: 'image/jpeg' }));
  await perfilSrv({ foto_path: path }); return path;
}
export async function figuraSrv(blob) {
  const path = `fig/${EU}/${crypto.randomUUID()}.webp`;
  ok(await sb.storage.from('chat').upload(path, blob, { contentType: 'image/webp' }));
  const r = ok(await sb.from('chat_figurinhas').insert({ dono: EU, path }).select('id').single());
  await assinar([path]); return { id: 'u:' + r.id, path, url: urlDe(path) };
}
export const salvarFigSrv = async (path) => ok(await sb.from('chat_figurinhas').insert({ dono: EU, path }));
export async function apagarFigSrv(f) { ok(await sb.from('chat_figurinhas').delete().eq('id', f.rid)); if (f.path?.startsWith(`fig/${EU}/`)) await sb.storage.from('chat').remove([f.path]); }
