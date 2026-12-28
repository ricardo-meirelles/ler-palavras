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
  // Depois de rever o ensino: volta a ler a mesma palavra ou, se ela já foi
  // acertada, passa para a próxima. Os erros já cometidos continuam valendo.
  retomar() {
    if (this.fase === 'resposta') return this.avancar();
    if (this.fase === 'escolher') this.fase = 'ler';
    return this.fase;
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

// Ordem do ensino. A última palavra ensinada não é a primeira do exercício,
// para ele ler em vez de repetir de memória.
export function ordemDoEnsino(palavras, primeiraDoExercicio, sorte = Math.random) {
  const ordem = embaralhar(palavras, sorte);
  if (ordem.at(-1) === primeiraDoExercicio) ordem.unshift(ordem.pop());
  return ordem;
}

// Tudo o que os pais podem gravar. Sílabas com o mesmo som aparecem uma vez só.
export function listaDeGravacoes(conteudo) {
  const silabas = new Map();
  for (const p of conteudo.palavras) {
    for (const s of p.silabas) {
      if (!silabas.has(s.audio)) silabas.set(s.audio, { id: s.audio, grupo: 'silabas', titulo: s.texto, soa: s.soa, em: [] });
      silabas.get(s.audio).em.push(p.palavra);
    }
  }
  return [
    ...silabas.values(),
    ...conteudo.palavras.map(p => ({ id: p.audio, grupo: 'palavras', titulo: p.palavra })),
    ...Object.values(conteudo.instrucoes).map(i => ({ id: i.audio, grupo: 'instrucoes', titulo: i.texto })),
  ];
}

// Onde a fala começa e termina, para cortar o silêncio da gravação.
export function limitesDaFala(amostras, taxa) {
  let pico = 0;
  for (const a of amostras) pico = Math.max(pico, Math.abs(a));
  const corte = pico * 0.06;
  let i = 0, f = amostras.length - 1;
  while (i < f && Math.abs(amostras[i]) < corte) i++;
  while (f > i && Math.abs(amostras[f]) < corte) f--;
  const folga = 0.08;
  const inicio = Math.max(0, i / taxa - folga);
  return { pico, inicio, duracao: Math.min(amostras.length / taxa, f / taxa + folga) - inicio };
}

export function lerBackup(texto) {
  let d;
  try { d = JSON.parse(texto); } catch { return null; }
  if (d?.app !== 'ler-palavras' || !Array.isArray(d.audios)) return null;
  const ok = d.audios.every(a => typeof a?.id === 'string' && /^audio\//.test(a.tipo) && typeof a.dados === 'string');
  return ok ? d : null;
}
