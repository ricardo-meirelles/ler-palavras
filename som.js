import { escolherVoz, limitesDaFala } from './logica.js?v=c3';

const sintese = window.speechSynthesis;
const gravados = new Map(); // id -> { blob, pronto }
let contexto, fonte = null, turno = 0, interromper = () => {};

const pausa = ms => new Promise(ok => setTimeout(ok, ms));
const ctx = () => contexto ??= new AudioContext();

// O navegador só libera o som depois de um toque na tela.
export function liberarSom() { if (ctx().state !== 'running') ctx().resume().catch(() => {}); }

export function temVoz() { return Boolean(sintese && escolherVoz(sintese.getVoices())); }
export function aoMudarVozes(fn) { sintese?.addEventListener?.('voiceschanged', fn); }

export function guardarNaMemoria(id, blob) { gravados.set(id, { blob, pronto: null }); }
export function temGravacao(id) { return gravados.has(id); }
export function todasGravacoes() { return [...gravados].map(([id, g]) => ({ id, blob: g.blob })); }

export async function analisar(blob) {
  const buffer = await ctx().decodeAudioData(await blob.arrayBuffer());
  return { buffer, ...limitesDaFala(buffer.getChannelData(0), buffer.sampleRate) };
}

export function calar() {
  turno++;
  interromper();
  sintese?.cancel();
}

async function tocarGravacao(id) {
  const g = gravados.get(id);
  g.pronto ??= analisar(g.blob);
  const { buffer, inicio, duracao, pico } = await g.pronto;
  return () => new Promise(ok => {
    fonte = ctx().createBufferSource();
    const volume = ctx().createGain();
    volume.gain.value = Math.min(6, 0.85 / Math.max(pico, 0.01)); // iguala o volume das gravações
    fonte.buffer = buffer;
    fonte.connect(volume).connect(ctx().destination);
    fonte.onended = ok;
    const f = fonte;
    interromper = () => { try { f.stop(); } catch { /* já parou */ } ok(); };
    fonte.start(0, inicio, duracao);
    setTimeout(ok, duracao * 1000 + 800); // segurança
  });
}

function sintetizar(texto, velocidade) {
  const voz = sintese && escolherVoz(sintese.getVoices());
  if (!voz) return pausa(700);
  return new Promise(ok => {
    const f = new SpeechSynthesisUtterance(texto.toLowerCase());
    f.voice = voz;
    f.lang = 'pt-BR';
    f.rate = velocidade;
    f.onend = f.onerror = ok;
    interromper = ok;
    setTimeout(ok, 2000 + texto.length * 130 / velocidade); // alguns aparelhos não avisam o fim
    sintese.speak(f);
  });
}

// Toca os itens em ordem: { audio, texto, velocidade, soGravado, espera, antes }.
// `espera` é o silêncio, em ms, antes do item.
// Usa a gravação dos pais; sem ela, a voz sintética. Devolve false se foi interrompido.
export async function tocar(itens) {
  calar();
  const meu = turno;
  await pausa(120); // o Chrome do Android perde uma fala pedida logo após o cancelamento
  for (const i of itens) {
    if (i.espera) await pausa(i.espera);
    if (meu !== turno) return false;
    let toque = null;
    if (gravados.has(i.audio)) toque = await tocarGravacao(i.audio).catch(() => null);
    if (meu !== turno) return false;
    i.antes?.();
    if (toque) await toque();
    else if (i.texto && !i.soGravado) await sintetizar(i.texto, i.velocidade ?? 0.85);
    if (meu !== turno) return false;
  }
  return true;
}
