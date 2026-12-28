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

// Pares que ainda confundem: nunca um como opção errada do outro.
export function confundiveis(a, b) {
  if (a === b) return false;
  return [a[0], b[0]].sort().join('') === 'BD' || [a, b].sort().join() === ['VO', 'VÓ'].sort().join();
}
const nunca = () => false;

// Uma opção é sempre a mais parecida; as outras variam entre as rodadas.
// `evitar` diz quais textos não podem aparecer juntos na tela.
function errados(alvo, todos, vez, quantos, texto, sorte, evitar = nunca) {
  const outros = embaralhar(todos.filter(t => texto(t) !== texto(alvo) && !evitar(texto(t), texto(alvo))), sorte)
    .sort((a, b) => semelhanca(texto(b), texto(alvo)) - semelhanca(texto(a), texto(alvo)));
  const escolhidos = [outros[0]];
  const resto = outros.slice(1).sort((a, b) => (texto(a) < texto(b) ? -1 : 1));
  for (let i = 0; i < resto.length && escolhidos.length < quantos; i++) {
    const x = resto[(vez + i) % resto.length];
    if (!escolhidos.some(e => evitar(texto(e), texto(x)))) escolhidos.push(x);
  }
  return escolhidos;
}

// Repete a lista até dar `total` itens, sem o mesmo texto duas vezes seguidas.
function sequencia(itens, total, texto, sorte) {
  let melhor;
  for (let t = 0; t < 200; t++) {
    const r = [];
    while (r.length < total) r.push(...embaralhar(itens, sorte));
    r.length = total;
    melhor = r;
    if (r.every((x, i) => !i || texto(x) !== texto(r[i - 1]))) break;
  }
  return melhor;
}

// A posição certa se distribui por igual e não se repete em rodadas seguidas.
function rodadasDeEscolha(alvos, candidatos, texto, sorte, evitar) {
  const deslocamento = Math.floor(sorte() * 3);
  const vistos = new Map();
  let posAnterior = -1;
  let fila = [];
  return alvos.map(alvo => {
    if (!fila.length) {
      fila = embaralhar([0, 1, 2], sorte);
      if (fila[0] === posAnterior) fila.push(fila.shift());
    }
    const posicao = posAnterior = fila.shift();
    const vez = vistos.get(alvo) ?? 0;
    vistos.set(alvo, vez + 1);
    const opcoes = embaralhar(errados(alvo, candidatos(alvo), vez + deslocamento, 2, texto, sorte, evitar), sorte);
    opcoes.splice(posicao, 0, alvo);
    return { alvo, opcoes, posicao };
  });
}

// Ler e entender: cada palavra aparece `vezes` vezes.
export function criarSessao(palavras, vezes = 2, sorte = Math.random) {
  const texto = p => p.palavra;
  return rodadasDeEscolha(sequencia(palavras, palavras.length * vezes, texto, sorte), () => palavras, texto, sorte);
}

const unicos = (lista, chave) => [...new Map(lista.map(x => [chave(x), x])).values()];
export const silabasDe = palavras => unicos(palavras.flatMap(p => p.silabas), s => s.audio);

export const niveisDe = conteudo => [...new Set(conteudo.palavras.map(p => p.nivel))].sort((a, b) => a - b);
export const sonsAte = (conteudo, grupo) => conteudo.sons.filter(s => s.nivel <= grupo);

// Som: sílabas do grupo e, se houver, até 3 sons de letras. Sílaba concorre com sílaba e letra com letra.
export function criarSessaoSom(palavras, sons, total = 10, sorte = Math.random) {
  const texto = s => s.texto;
  const silabas = silabasDe(palavras);
  const letras = sons.length >= 3 ? embaralhar(sons, sorte).slice(0, 3) : [];
  const doJogo = [...sequencia(silabas, total - letras.length, texto, sorte), ...letras];
  const alvos = sequencia(doJogo, total, texto, sorte);
  const opcoesSilaba = unicos(silabas, texto);
  return rodadasDeEscolha(alvos, a => (letras.includes(a) ? sons : opcoesSilaba), texto, sorte, confundiveis);
}

// Montar: as sílabas certas e mais duas, uma delas parecida. Se o grupo tiver poucas
// opções erradas, completa com sílabas dos grupos anteriores, que ele já viu.
const MINIMO_DE_ERRADAS = 3;
export function criarSessaoMontar(palavras, anteriores = [], vezes = 2, sorte = Math.random) {
  const texto = s => s.texto;
  const doGrupo = unicos(silabasDe(palavras), texto);
  const deAntes = silabasDe(anteriores);
  const deslocamento = Math.floor(sorte() * 5);
  const vistos = new Map();
  return sequencia(palavras, palavras.length * vezes, p => p.palavra, sorte).map(alvo => {
    const vez = vistos.get(alvo) ?? 0;
    vistos.set(alvo, vez + 1);
    const usados = alvo.silabas.map(texto);
    const parecidaCom = alvo.silabas[vez % alvo.silabas.length];
    const serve = s => !usados.includes(s.texto) && !usados.some(u => confundiveis(u, s.texto));
    let outras = doGrupo.filter(serve);
    if (outras.length < MINIMO_DE_ERRADAS) outras = unicos([...deAntes.filter(serve), ...outras], texto);
    const extras = errados(parecidaCom, outras, vez + deslocamento, 2, texto, sorte, confundiveis);
    return { alvo, pecas: embaralhar([...alvo.silabas, ...extras], sorte) };
  });
}

// Controla uma sessão. Toques fora de hora não mudam nada e devolvem null.
class Base {
  constructor(rodadas, faseInicial) {
    this.rodadas = rodadas;
    this.faseInicial = faseInicial;
    this.indice = 0;
    this.respostas = [];
    this.limpar();
  }
  limpar() {
    this.fase = this.faseInicial;
    this.eliminadas = [];
    this.errou = false;
  }
  get rodada() { return this.rodadas[this.indice]; }
  acertar(nome) {
    this.respostas.push({ item: nome, primeira: !this.errou });
    this.fase = 'resposta';
    return 'acerto';
  }
  // Depois de rever o ensino: volta à mesma rodada ou, se ela já foi
  // acertada, passa para a próxima. Os erros já cometidos continuam valendo.
  retomar() {
    if (this.fase === 'resposta') return this.avancar();
    this.fase = this.faseInicial;
    return this.fase;
  }
  avancar() {
    if (this.fase !== 'resposta') return null;
    if (this.indice + 1 >= this.rodadas.length) this.fase = 'fim';
    else { this.indice++; this.limpar(); }
    return this.fase;
  }
}

// Escolher 1 entre 3. Em Ler, a fase 'ler' vem antes de 'escolher'.
export class Sessao extends Base {
  constructor(rodadas, { comLeitura = true } = {}) { super(rodadas, comLeitura ? 'ler' : 'escolher'); }
  mostrarFiguras() {
    if (this.fase !== 'ler') return null;
    this.fase = 'escolher';
    return true;
  }
  responder(i) {
    if (this.fase !== 'escolher' || this.eliminadas.includes(i)) return null;
    if (i !== this.rodada.posicao) {
      this.eliminadas.push(i);
      this.errou = true;
      return 'pista';
    }
    return this.acertar(this.rodada.alvo.audio);
  }
}

// Montar a palavra, uma sílaba por vez, na ordem.
export class Montagem extends Base {
  constructor(rodadas) { super(rodadas, 'montar'); }
  limpar() { super.limpar(); this.colocadas = []; }
  responder(i) {
    if (this.fase !== 'montar' || this.eliminadas.includes(i) || this.colocadas.includes(i)) return null;
    const { alvo, pecas } = this.rodada;
    if (pecas[i].audio !== alvo.silabas[this.colocadas.length].audio) {
      this.eliminadas.push(i);
      this.errou = true;
      return 'pista';
    }
    this.colocadas.push(i);
    this.eliminadas = []; // a peça errada aqui pode ser a certa no próximo espaço
    return this.colocadas.length === alvo.silabas.length ? this.acertar(alvo.audio) : 'encaixe';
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
      if (!silabas.has(s.audio)) silabas.set(s.audio, { id: s.audio, grupo: `silabas-${p.nivel}`, titulo: s.texto, soa: s.soa, em: [] });
      silabas.get(s.audio).em.push(p.palavra);
    }
  }
  return [
    ...silabas.values(),
    ...conteudo.palavras.map(p => ({ id: p.audio, grupo: 'palavras', titulo: p.palavra })),
    ...conteudo.sons.map(s => ({ id: s.audio, grupo: 'sons', titulo: s.texto, soa: s.soa })),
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

// Número de 4 algarismos escrito por extenso: só passa quem lê bem.
export function numeroPorExtenso(sorte = Math.random) {
  const un = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove'];
  const dez = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const cem = ['', '', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
  const entre = (a, b) => a + Math.floor(sorte() * (b - a + 1));
  const [m, c, d, u] = [entre(2, 9), entre(2, 9), entre(2, 9), entre(1, 9)];
  return { numero: `${m}${c}${d}${u}`, texto: `${un[m]} mil ${cem[c]} e ${dez[d]} e ${un[u]}` };
}

// Grupo escolhido pelos pais. Quando a ordem das palavras muda, o número antigo perde
// o sentido: volta ao grupo 1 uma única vez e deixa um aviso para os pais.
const ORDEM_ATUAL = '2';
export const CHAVES = { grupo: 'ler-palavras:grupo', ordem: 'ler-palavras:ordem', aviso: 'ler-palavras:aviso-ordem' };
export function abrirGrupo(armazem, niveis, jaTinhaGravacoes) {
  if (armazem.getItem(CHAVES.ordem) !== ORDEM_ATUAL) {
    const jaUsava = jaTinhaGravacoes || armazem.getItem(CHAVES.grupo) !== null;
    armazem.setItem(CHAVES.grupo, niveis[0]);
    if (jaUsava) armazem.setItem(CHAVES.aviso, '1');
    armazem.setItem(CHAVES.ordem, ORDEM_ATUAL);
  }
  const salvo = Number(armazem.getItem(CHAVES.grupo));
  return niveis.includes(salvo) ? salvo : niveis[0];
}

// Som sem compressão, um canal, 16 bits. Todo navegador abre.
export function paraWav(amostras, taxa) {
  const v = new DataView(new ArrayBuffer(44 + amostras.length * 2));
  const escrever = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  escrever(0, 'RIFF'); v.setUint32(4, 36 + amostras.length * 2, true);
  escrever(8, 'WAVEfmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, taxa, true); v.setUint32(28, taxa * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  escrever(36, 'data'); v.setUint32(40, amostras.length * 2, true);
  amostras.forEach((a, i) => v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, a)) * 32767), true));
  return v.buffer;
}
