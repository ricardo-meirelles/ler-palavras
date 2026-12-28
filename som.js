import { escolherVoz } from './logica.js';

const sintese = window.speechSynthesis;
let espera = 0;

export function temVoz() {
  return Boolean(sintese && escolherVoz(sintese.getVoices()));
}

export function aoMudarVozes(fn) {
  sintese?.addEventListener?.('voiceschanged', fn);
}

export function calar() {
  clearTimeout(espera);
  sintese?.cancel();
}

// Fala os textos em ordem. O jogo nunca espera a fala terminar.
export function falar(...textos) {
  if (!sintese) return;
  calar();
  // O Chrome do Android pode perder uma fala pedida logo após o cancelamento.
  espera = setTimeout(() => {
    const voz = escolherVoz(sintese.getVoices());
    if (!voz) return;
    for (const t of textos) {
      const f = new SpeechSynthesisUtterance(t.toLowerCase());
      f.voice = voz;
      f.lang = 'pt-BR';
      f.rate = 0.85;
      sintese.speak(f);
    }
  }, 120);
}
