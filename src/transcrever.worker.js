/* Transcrição de ligações no próprio navegador (Whisper). O áudio não sai do computador.
   Recebe { audio: Float32Array a 16 kHz } e devolve o progresso e o texto com a marcação de tempo de cada trecho. */
import { pipeline, env } from '@huggingface/transformers';

env.allowLocalModels = false;
const MODELO = 'onnx-community/whisper-small';
let asr = null;

async function carregar() {
  if (asr) return asr;
  const progresso = (p) => { if (p.status === 'progress' && p.total) postMessage({ tipo: 'baixando', arquivo: p.file, carregado: p.loaded, total: p.total }); };
  const gpu = typeof navigator !== 'undefined' && navigator.gpu && (await navigator.gpu.requestAdapter().catch(() => null));
  if (gpu) {
    try { asr = await pipeline('automatic-speech-recognition', MODELO, { device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' }, progress_callback: progresso }); return asr; } catch { asr = null; }
  }
  asr = await pipeline('automatic-speech-recognition', MODELO, { device: 'wasm', dtype: 'q8', progress_callback: progresso });
  return asr;
}

// corta em trechos de até 28 s, no ponto mais silencioso entre 22 e 28 s, para não partir palavras
function trechos(a, sr = 16000) {
  const out = []; let i = 0; const max = 28 * sr, min = 22 * sr, jan = sr / 10;
  while (i < a.length) {
    if (a.length - i <= max) { out.push([i, a.length]); break; }
    let melhor = i + max, menor = Infinity;
    for (let j = i + min; j + jan <= i + max; j += jan) { let e = 0; for (let k = j; k < j + jan; k++) e += a[k] * a[k]; if (e < menor) { menor = e; melhor = j + jan / 2; } }
    out.push([i, melhor]); i = melhor;
  }
  return out;
}
const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

onmessage = async ({ data }) => {
  try {
    postMessage({ tipo: 'preparando' });
    const m = await carregar();
    const partes = trechos(data.audio); const linhas = [];
    for (let n = 0; n < partes.length; n++) {
      postMessage({ tipo: 'transcrevendo', parte: n + 1, total: partes.length });
      const [a, b] = partes[n];
      let e = 0; for (let k = a; k < b; k++) e += data.audio[k] * data.audio[k];
      if (Math.sqrt(e / (b - a)) < 0.003) continue;                  // trecho em silêncio: o modelo tende a inventar texto
      const r = await m(data.audio.subarray(a, b), { language: 'portuguese', task: 'transcribe' });
      const t = (r.text || '').trim().replace(/\s*(legendas pela comunidade amara\.org|obrigad[oa] por assistir[!.]*)\s*/gi, ' ').trim();
      if (t) linhas.push(`[${mmss(a / 16000)}] ${t}`);
    }
    postMessage({ tipo: 'fim', texto: linhas.join('\n') });
  } catch (e) {
    postMessage({ tipo: 'erro', msg: String(e?.message || e) });
  }
};
