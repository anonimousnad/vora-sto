/* Ligações do chat no sistema: voz, vídeo e tela entre as pessoas da conversa (cada uma conectada direto às outras).
   Os sinais da ligação passam por um canal privado do Supabase (lig:<id>), aberto só para quem está na ligação.
   O áudio e o vídeo vão direto de um navegador ao outro e são criptografados pelo próprio navegador. */
import { sb } from '../sb.js';

const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];

/* entra na sala da ligação. o = { chamadaId, eu, stream, aoRemoto(id, stream), aoSaiu(id), aoEstado(id, e), aoConectou(id) } */
export async function entrarSala(o) {
  const pcs = new Map();
  let video = o.stream?.getVideoTracks()[0] || null, meuEstado = {};
  await sb.realtime.setAuth();
  const ch = sb.channel('lig:' + o.chamadaId, { config: { private: true, broadcast: { self: false } } });
  const env = (event, payload) => ch.send({ type: 'broadcast', event, payload: { ...payload, de: o.eu } });

  function par(id) {
    if (pcs.has(id)) return pcs.get(id);
    const p = new RTCPeerConnection({ iceServers: ICE });
    const x = { p, educado: o.eu > id, fazendo: false, ignorar: false, stream: new MediaStream(), vs: null };
    pcs.set(id, x);
    o.stream?.getAudioTracks().forEach((t) => p.addTrack(t, o.stream));
    if (!o.stream?.getAudioTracks().length) p.addTransceiver('audio', { direction: 'recvonly' });
    if (video) x.vs = p.addTrack(video, o.stream || new MediaStream([video]));
    p.onnegotiationneeded = async () => {
      try { x.fazendo = true; await p.setLocalDescription(); env('sinal', { para: id, desc: p.localDescription }); }
      catch (e) { console.warn('lig', e); } finally { x.fazendo = false; }
    };
    p.onicecandidate = ({ candidate }) => { if (candidate) env('sinal', { para: id, cand: candidate }); };
    p.ontrack = ({ track }) => {
      x.stream.getTracks().filter((t) => t.kind === track.kind && t !== track).forEach((t) => x.stream.removeTrack(t));
      x.stream.addTrack(track);
      const av = () => o.aoRemoto(id, x.stream);
      track.onmute = av; track.onunmute = av; track.onended = av; av();
    };
    p.onconnectionstatechange = () => {
      if (p.connectionState === 'connected') o.aoConectou?.(id);
      if (p.connectionState === 'failed') p.restartIce();
    };
    return x;
  }
  async function sinal({ de, para, desc, cand }) {
    if (para !== o.eu) return;
    const x = par(de), p = x.p;
    try {
      if (desc) {
        const colisao = desc.type === 'offer' && (x.fazendo || p.signalingState !== 'stable');
        x.ignorar = !x.educado && colisao; if (x.ignorar) return;
        await p.setRemoteDescription(desc);
        if (desc.type === 'offer') { await p.setLocalDescription(); env('sinal', { para: de, desc: p.localDescription }); }
      } else if (cand) {
        try { await p.addIceCandidate(cand); } catch (e) { if (!x.ignorar) throw e; }
      }
    } catch (e) { console.warn('lig', e); }
  }
  function fechar(id) { const x = pcs.get(id); if (!x) return; x.p.close(); pcs.delete(id); o.aoSaiu?.(id); }

  ch.on('broadcast', { event: 'sinal' }, ({ payload }) => sinal(payload));
  ch.on('broadcast', { event: 'oi' }, ({ payload }) => { par(payload.de); env('estado', meuEstado); });
  ch.on('broadcast', { event: 'tchau' }, ({ payload }) => fechar(payload.de));
  ch.on('broadcast', { event: 'estado' }, ({ payload }) => o.aoEstado?.(payload.de, payload));
  await new Promise((ok, erro) => ch.subscribe((s, e) => {
    if (s === 'SUBSCRIBED') ok();
    else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') erro(e || new Error('Não foi possível conectar a ligação.'));
  }));
  env('oi', {});

  return {
    // troca o vídeo que sai (câmera, tela ou nenhum); adiciona o envio se ainda não havia
    video(track) {
      video = track || null;
      for (const x of pcs.values()) {
        if (x.vs) x.vs.replaceTrack(video).catch(() => {});
        else if (video) x.vs = x.p.addTrack(video, o.stream || new MediaStream([video]));
      }
    },
    estado(e) { meuEstado = { ...meuEstado, ...e }; env('estado', meuEstado); },
    sair() {
      try { env('tchau', {}); } catch { /* ok */ }
      for (const x of pcs.values()) x.p.close(); pcs.clear();
      setTimeout(() => sb.removeChannel(ch), 300);
    },
  };
}

/* avisos de ligação: alguém me chamando, ligação terminou, alguém recusou */
let canal = null;
export function ouvirChamadas(aoMudar) {
  if (canal) return;
  canal = sb.channel('chat-ligacoes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_chamada_part' }, (e) => aoMudar('part', e.new))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_chamadas' }, (e) => aoMudar('cham', e.new))
    .subscribe();
}
export async function chamadaDe(id) {
  const { data } = await sb.from('chat_chamadas').select('*').eq('id', id).maybeSingle();
  return data;
}
export async function tocandoParaMim(eu) {
  const { data } = await sb.from('chat_chamada_part').select('chamada_id, estado, em, chat_chamadas!inner(id, conversa_id, de, video, status, criada_em)')
    .eq('perfil_id', eu).eq('estado', 'tocando').eq('chat_chamadas.status', 'tocando');
  return (data || []).map((x) => x.chat_chamadas).filter((c) => Date.now() - new Date(c.criada_em).getTime() < 45e3);
}
export const ligar = async (conv, video) => { const { data, error } = await sb.rpc('chat_ligar', { p_conv: conv, p_video: video }); if (error) throw error; return data; };
export const estado = (id, e) => sb.rpc('chat_lig_estado', { p_cham: id, p_estado: e });
export const marca = (id, m) => sb.rpc('chat_lig_marca', { p_cham: id, p_marca: m });
