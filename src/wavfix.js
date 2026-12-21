/* Áudios .wav de telefonia que o navegador não toca direto.
   Baixa o arquivo, lê o cabeçalho e devolve um áudio que o navegador entende:
   - PCM com cabeçalho quebrado (tamanho zerado ou errado, comum em gravações de PABX): refaz o cabeçalho;
   - μ-law / A-law (G.711): converte para PCM 16 bits;
   - na verdade MP3/OGG com nome .wav: entrega com o tipo certo.
   Formatos comprimidos (ADPCM, GSM) não são convertidos: o retorno é null e a tela sugere baixar. */

const txt = (b, o, n) => String.fromCharCode(...b.subarray(o, o + n));

function cabecalho(ch, rate, bits, dataLen) {
  const h = new DataView(new ArrayBuffer(44)), w = (o, s) => [...s].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); h.setUint32(4, 36 + dataLen, true); w(8, 'WAVE'); w(12, 'fmt '); h.setUint32(16, 16, true);
  h.setUint16(20, 1, true); h.setUint16(22, ch, true); h.setUint32(24, rate, true);
  h.setUint32(28, rate * ch * (bits / 8), true); h.setUint16(32, ch * (bits / 8), true); h.setUint16(34, bits, true);
  w(36, 'data'); h.setUint32(40, dataLen, true);
  return h.buffer;
}
function ulaw(u) { u = ~u & 0xff; const s = u & 0x80, e = (u >> 4) & 7, m = u & 0x0f; let x = ((m << 3) + 0x84) << e; x -= 0x84; return s ? -x : x; }
function alaw(a) { a ^= 0x55; const s = a & 0x80, e = (a >> 4) & 7, m = a & 0x0f; let x = e ? ((m << 4) + 0x108) << (e - 1) : (m << 4) + 8; return s ? x : -x; }

export function consertarWav(buf) {
  const b = new Uint8Array(buf);
  if (b.length < 12) return null;
  // não é WAV de verdade
  if (txt(b, 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return new Blob([buf], { type: 'audio/mpeg' });
  if (txt(b, 0, 4) === 'OggS') return new Blob([buf], { type: 'audio/ogg' });
  if (txt(b, 0, 4) !== 'RIFF' || txt(b, 8, 4) !== 'WAVE') return null;
  const dv = new DataView(buf);
  let o = 12, fmt = null, dIni = -1, dLen = 0;
  while (o + 8 <= b.length) {
    const id = txt(b, o, 4), sz = dv.getUint32(o + 4, true);
    if (id === 'fmt ') {
      fmt = { tag: dv.getUint16(o + 8, true), ch: dv.getUint16(o + 10, true), rate: dv.getUint32(o + 12, true), bits: dv.getUint16(o + 22, true) };
      if (fmt.tag === 0xfffe && sz >= 40) fmt.tag = dv.getUint16(o + 32, true);   // WAVE_FORMAT_EXTENSIBLE
    }
    if (id === 'data') { dIni = o + 8; dLen = !sz || sz === 0xffffffff || dIni + sz > b.length ? b.length - dIni : sz; break; }
    if (!sz || o + 8 + sz > b.length) break;
    o += 8 + sz + (sz % 2);
  }
  if (!fmt || dIni < 0 || !fmt.ch || !fmt.rate) return null;
  const dados = b.subarray(dIni, dIni + dLen);
  if (fmt.tag === 1 && [8, 16, 24, 32].includes(fmt.bits)) {
    const n = dLen - (dLen % ((fmt.bits / 8) * fmt.ch));
    return new Blob([cabecalho(fmt.ch, fmt.rate, fmt.bits, n), dados.subarray(0, n)], { type: 'audio/wav' });
  }
  if (fmt.tag === 6 || fmt.tag === 7) {
    const f = fmt.tag === 7 ? ulaw : alaw, out = new Int16Array(dados.length);
    for (let i = 0; i < dados.length; i++) out[i] = f(dados[i]);
    return new Blob([cabecalho(fmt.ch, fmt.rate, 16, out.byteLength), out.buffer], { type: 'audio/wav' });
  }
  return null;
}
