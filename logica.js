// Regras do jogo, sem tela nem som, para poderem ser testadas sozinhas.

export function embaralhar(lista, sorte = Math.random) {
  const r = [...lista];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(sorte() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

// Quantas letras iguais, na mesma posição.
export function semelhanca(a, b) {
  let n = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] === b[i]) n++;
  return n;
}

// Uma opção é sempre a palavra mais parecida; a outra varia entre as rodadas.
function errados(alvo, palavras, vez, sorte) {
  const outras = embaralhar(palavras.filter(p => p !== alvo), sorte)
    .sort((a, b) => semelhanca(b.palavra, alvo.palavra) - semelhanca(a.palavra, alvo.palavra));
  const resto = outras.slice(1).sort((a, b) => (a.palavra < b.palavra ? -1 : 1));
  return [outras[0], resto[vez % resto.length]];
}

// Cada palavra aparece `vezes` vezes, nunca duas vezes seguidas.
// A posição certa se distribui por igual e não se repete em rodadas seguidas.
export function criarSessao(palavras, vezes = 2, sorte = Math.random) {
  const rodadas = [];
  const deslocamento = Math.floor(sorte() * 3);
  let posAnterior = -1;
  let fila = [];
  for (let v = 0; v < vezes; v++) {
    const volta = embaralhar(palavras, sorte);
    if (rodadas.length && volta[0] === rodadas.at(-1).alvo) volta.push(volta.shift());
    for (const alvo of volta) {
      if (!fila.length) {
        fila = embaralhar([0, 1, 2], sorte);
        if (fila[0] === posAnterior) fila.push(fila.shift());
      }
      const posicao = fila.shift();
      const opcoes = embaralhar(errados(alvo, palavras, v + deslocamento, sorte), sorte);
      opcoes.splice(posicao, 0, alvo);
      rodadas.push({ alvo, opcoes, posicao });
      posAnterior = posicao;
    }
  }
  return rodadas;
}

// Controla uma sessão. Toques fora de hora não mudam nada e devolvem null.
export class Sessao {
  constructor(rodadas) {
    this.rodadas = rodadas;
    this.indice = 0;
    this.fase = 'ler'; // ler -> escolher -> resposta -> ler ... -> fim
    this.eliminadas = [];
    this.respostas = [];
  }
  get rodada() { return this.rodadas[this.indice]; }
  mostrarFiguras() {
    if (this.fase !== 'ler') return null;
    this.fase = 'escolher';
    return true;
  }
  responder(i) {
    if (this.fase !== 'escolher' || this.eliminadas.includes(i)) return null;
    if (i !== this.rodada.posicao) {
      this.eliminadas.push(i);
      return 'pista';
    }
    this.respostas.push({ palavra: this.rodada.alvo.palavra, primeira: this.eliminadas.length === 0 });
    this.fase = 'resposta';
    return 'acerto';
  }
  avancar() {
    if (this.fase !== 'resposta') return null;
    this.eliminadas = [];
    if (this.indice + 1 >= this.rodadas.length) this.fase = 'fim';
    else { this.indice++; this.fase = 'ler'; }
    return this.fase;
  }
}

// Só vozes do Brasil instaladas no aparelho: vozes de internet enviariam o texto para fora.
export function escolherVoz(vozes) {
  return vozes.find(v => /^pt[-_]br/i.test(v.lang) && v.localService) || null;
}
