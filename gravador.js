import { limitesDaFala, paraWav } from './logica.js?v=c3';

// Dois jeitos de gravar, com a mesma forma: { parar() -> Promise<Blob>, cancelar() }.
// - Tablet Android: MediaRecorder (WebM/Opus).
// - iPhone e iPad: som sem compressão, guardado em WAV. O Safari pode não conseguir
//   abrir de volta o que o próprio MediaRecorder grava, e o app precisa abrir para tocar.
const FORMATOS = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
const daApple = /^Apple/.test(navigator.vendor);
const usaWav = daApple && Boolean(window.AudioWorkletNode);

export function formatoDeGravacao() {
  if (!navigator.mediaDevices?.getUserMedia) return null;
  if (usaWav) return 'audio/wav';
  return (window.MediaRecorder && FORMATOS.find(f => MediaRecorder.isTypeSupported(f))) || null;
}

// No iPhone, permite ouvir mesmo com a chave de silencioso ligada.
export function modoDoSom(tipo) {
  try { if (navigator.audioSession) navigator.audioSession.type = tipo; } catch { /* não existe fora do Safari */ }
}

export async function comecarGravacao() {
  // Criado já no toque, antes de qualquer espera: o Safari exige.
  const contexto = usaWav ? new AudioContext() : null;
  contexto?.resume().catch(() => {});
  modoDoSom('play-and-record');
  let mic;
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, autoGainControl: true } });
    return usaWav ? await gravarWav(contexto, mic) : gravarComprimido(mic);
  } catch (e) {
    mic?.getTracks().forEach(t => t.stop());
    contexto?.close().catch(() => {});
    modoDoSom('playback');
    throw e;
  }
}

async function gravarWav(contexto, mic) {
  await contexto.audioWorklet.addModule('captura-pcm.js?v=c3');
  if (contexto.state !== 'running') await contexto.resume();
  const partes = [];
  const fonte = contexto.createMediaStreamSource(mic);
  const captura = new AudioWorkletNode(contexto, 'captura-pcm');
  const mudo = contexto.createGain(); // só para o navegador manter a captura ligada
  mudo.gain.value = 0;
  fonte.connect(captura).connect(mudo).connect(contexto.destination);
  await new Promise((ok, erro) => {
    const limite = setTimeout(() => erro(new DOMException('O microfone não enviou som', 'SemSom')), 4000);
    captura.port.onmessage = e => { partes.push(e.data); clearTimeout(limite); ok(); };
  });
  const encerrar = () => {
    captura.port.onmessage = null;
    fonte.disconnect();
    mic.getTracks().forEach(t => t.stop());
    contexto.close().catch(() => {});
    modoDoSom('playback');
  };
  return {
    cancelar: encerrar,
    parar: async () => {
      const taxa = contexto.sampleRate;
      encerrar();
      const tudo = new Float32Array(partes.reduce((n, p) => n + p.length, 0));
      let i = 0;
      for (const p of partes) { tudo.set(p, i); i += p.length; }
      const { inicio, duracao } = limitesDaFala(tudo, taxa);
      const de = Math.floor(inicio * taxa);
      return new Blob([paraWav(tudo.subarray(de, de + Math.ceil(duracao * taxa)), taxa)], { type: 'audio/wav' });
    },
  };
}

function gravarComprimido(mic) {
  const tipo = formatoDeGravacao();
  const partes = [];
  const r = new MediaRecorder(mic, { mimeType: tipo });
  const fim = new Promise(ok => { r.onstop = ok; });
  r.ondataavailable = e => { if (e.data.size) partes.push(e.data); };
  r.start();
  const encerrar = async () => {
    if (r.state !== 'inactive') r.stop();
    await fim;
    mic.getTracks().forEach(t => t.stop());
    modoDoSom('playback');
  };
  return { cancelar: encerrar, parar: async () => { await encerrar(); return new Blob(partes, { type: r.mimeType || tipo }); } };
}
