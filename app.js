import { criarSessao, criarSessaoSom, criarSessaoMontar, Sessao, Montagem, ordemDoEnsino, silabasDe, sonsAte, niveisDe, abrirGrupo, CHAVES } from './logica.js?v=c3';
import { tocar, calar, temVoz, temGravacao, aoMudarVozes, guardarNaMemoria, liberarSom } from './som.js?v=c3';
import { modoDoSom } from './gravador.js?v=c3';
import { lerAudios } from './banco.js?v=c3';
import { prepararPais } from './pais.js?v=c3';

const $ = id => document.getElementById(id);
const ESPERA_TOQUE = 600; // ignora toques repetidos logo após a tela mudar
const ENTRE_PEDACOS = 1300; // silêncio depois de cada pedaço, no ensino
const ANTES_DA_PALAVRA = 1800; // silêncio antes de juntar a palavra
const TELAS = ['inicio', 'aprender', 'jogo', 'fim', 'conta', 'pais'];
let conteudo, sessao, jogo, grupo = 1, liberadoEm = 0, repetir = [], ensino = [], licao = 0;

const palavrasDoGrupo = () => conteudo.palavras.filter(p => p.nivel === grupo);
const palavrasDeAntes = () => conteudo.palavras.filter(p => p.nivel < grupo);
const sonsGravados = () => sonsAte(conteudo, grupo).filter(x => temGravacao(x.audio));

const instrucao = nome => conteudo.instrucoes[nome];
// Nos exercícios, os botões só respondem depois que a fala termina.
let falando = 0;
function dizer(...itens) {
  repetir = itens;
  const minha = ++falando;
  $('jogo').dataset.falando = 'sim';
  tocar(itens).finally(() => { if (minha === falando) $('jogo').dataset.falando = 'nao'; });
}

function tela(nome) {
  for (const t of TELAS) $(t).hidden = t !== nome;
  travar();
}
function travar() { liberadoEm = performance.now() + ESPERA_TOQUE; }
const livre = () => performance.now() >= liberadoEm && ($('jogo').hidden || $('jogo').dataset.falando !== 'sim');
// O botão da casa responde até durante a fala.
function irParaCasa() { if (performance.now() >= liberadoEm) { calar(); irParaInicio(); } }
function aoTocar(id, fn) { $(id).addEventListener('click', () => { if (livre()) fn(); }); }

function escreverSilabas(onde, palavra, elemento) {
  $(onde).replaceChildren(...palavra.silabas.map(s => {
    const e = document.createElement(elemento);
    e.textContent = s.texto;
    return e;
  }));
}

/* ---------- Ensino ---------- */

function acender(i) {
  [...$('pedacos').children].forEach((e, n) => e.classList.toggle('aceso', n === i));
}

async function ensinar() {
  const p = ensino[licao];
  const juntar = () => { acender(-1); $('aprender').dataset.fase = 'junto'; };
  $('aprender').dataset.fase = 'pedacos';
  acender(-1);
  const itens = [];
  if (licao === 0) itens.push(instrucao('aprender'));
  if (p.silabas.every(s => temGravacao(s.audio))) {
    p.silabas.forEach((s, i) => itens.push({ audio: s.audio, espera: i || licao === 0 ? ENTRE_PEDACOS : 500, antes: () => acender(i) }));
    if (p.palavra) itens.push({ audio: p.audio, texto: p.palavra, espera: ANTES_DA_PALAVRA, antes: juntar });
    else itens.push({ audio: p.silabas[0].audio, espera: ENTRE_PEDACOS }); // letra sozinha: ouve duas vezes
  } else {
    // Sem a gravação das sílabas, só a palavra inteira: devagar e depois normal.
    itens.push({ texto: p.palavra, velocidade: 0.4, antes: () => { acender(0); setTimeout(() => $('aprender').dataset.fase === 'pedacos' && acender(1), 600); } });
    itens.push({ audio: p.audio, texto: p.palavra, espera: ANTES_DA_PALAVRA, antes: juntar });
  }
  if (await tocar(itens)) $('aprender').dataset.pronto = 'sim';
}

function novaLicao() {
  travar();
  const p = ensino[licao];
  escreverSilabas('pedacos', p, 'button');
  [...$('pedacos').children].forEach((b, i) => b.addEventListener('click', () => { if (livre()) ouvirPedaco(i); }));
  $('desenho').textContent = p.imagem?.valor ?? '';
  $('aprender').dataset.pronto = 'nao';
  desenharProgresso('progresso-aprender', ensino.length, licao);
  ensinar();
}

async function ouvirPedaco(i) {
  if ($('aprender').dataset.pronto !== 'sim') return; // espera a explicação terminar
  const p = ensino[licao], s = p.silabas[i];
  acender(i);
  const item = temGravacao(s.audio) ? { audio: s.audio } : { texto: p.palavra, velocidade: 0.4 };
  if (await tocar([item])) acender(-1);
}

function seguirLicao() {
  if (++licao < ensino.length) return novaLicao();
  tela('jogo');
  if (sessao.retomar() === 'fim') return terminar();
  novaRodada();
}

// Também no meio dos exercícios. Depois, o exercício continua de onde parou.
function abrirEnsino() {
  const palavras = ordemDoEnsino(palavrasDoGrupo(), sessao.rodada.alvo);
  const letras = jogo === 'som' ? sessao.rodadas.map(x => x.alvo).filter(x => conteudo.sons.includes(x)) : [];
  ensino = [...palavras, ...letras.map(x => ({ silabas: [x] }))];
  licao = 0;
  tela('aprender');
  novaLicao();
}

/* ---------- Exercícios ---------- */

const JOGOS = {
  som: {
    criar: () => new Sessao(criarSessaoSom(palavrasDoGrupo(), sonsGravados().length >= 3 ? sonsGravados() : []), { comLeitura: false }),
    abrir: () => {
      $('palavra').replaceChildren();
      mostrarOpcoes(sessao.rodada.opcoes, x => x.texto, 'letras');
      const alvo = { audio: sessao.rodada.alvo.audio, espera: 500 };
      dizer(...(sessao.indice === 0 ? [instrucao('som')] : []), alvo, { ...alvo, espera: 1200 });
    },
    pista: () => dizer(instrucao('pista-som'), { audio: sessao.rodada.alvo.audio, espera: 500 }),
    acerto: () => dizer(instrucao('acerto'), { audio: sessao.rodada.alvo.audio, espera: 300 }),
  },
  montar: {
    criar: () => new Montagem(criarSessaoMontar(palavrasDoGrupo(), palavrasDeAntes())),
    abrir: () => {
      const { alvo, pecas } = sessao.rodada;
      $('modelo').textContent = alvo.imagem.valor;
      mostrarEspacos();
      mostrarOpcoes(pecas, x => x.texto, 'letras');
      dizer(...(sessao.indice === 0 ? [instrucao('montar')] : []), { audio: alvo.audio, texto: alvo.palavra, espera: 400 });
    },
    pista: () => {
      const falta = sessao.rodada.alvo.silabas[sessao.colocadas.length];
      dizer(instrucao('pista-montar'), { audio: falta.audio, espera: 400 });
    },
    encaixe: () => {
      const { alvo } = sessao.rodada;
      mostrarEspacos();
      dizer({ audio: alvo.silabas[sessao.colocadas.length - 1].audio });
    },
    acerto: () => {
      const { alvo } = sessao.rodada;
      mostrarEspacos();
      dizer({ audio: alvo.silabas.at(-1).audio }, { ...instrucao('acerto'), espera: 300, antes: () => { $('palavra').classList.remove('espacos'); } },
        { audio: alvo.audio, texto: alvo.palavra });
    },
  },
  ler: {
    criar: () => new Sessao(criarSessao(palavrasDoGrupo())),
    abrir: () => {
      $('figuras').replaceChildren();
      mostrarPalavra(sessao.errou);
      dizer(instrucao(sessao.indice === 0 ? 'exercicio' : 'ler'));
    },
    pista: () => { mostrarPalavra(true); dizer(instrucao('pista')); },
    acerto: () => {
      const { alvo } = sessao.rodada;
      dizer(instrucao('acerto'), { audio: alvo.audio, texto: alvo.palavra });
    },
  },
};

function desenharProgresso(onde, total, atual) {
  $(onde).replaceChildren(...Array.from({ length: total }, (_, i) => {
    const e = document.createElement('i');
    if (i < atual) e.className = 'feito';
    if (i === atual) e.className = 'agora';
    return e;
  }));
}

function mostrarPalavra(separada) {
  escreverSilabas('palavra', sessao.rodada.alvo, 'span');
  $('palavra').classList.toggle('separada', separada);
}

// Em Montar: um espaço para cada sílaba, preenchido conforme ele acerta.
function mostrarEspacos() {
  escreverSilabas('palavra', sessao.rodada.alvo, 'span');
  $('palavra').classList.add('espacos');
  [...$('palavra').children].forEach((e, i) => e.classList.toggle('vazio', i >= sessao.colocadas.length));
}

function novaRodada() {
  travar();
  $('modelo').textContent = '';
  $('palavra').className = '';
  $('jogo').dataset.jogo = jogo;
  $('jogo').dataset.fase = sessao.fase;
  desenharProgresso('progresso', sessao.rodadas.length, sessao.indice);
  JOGOS[jogo].abrir();
}

function mostrarOpcoes(opcoes, conteudoDe, classe = '') {
  $('figuras').replaceChildren(...opcoes.map((o, i) => {
    const b = document.createElement('button');
    b.className = `figura ${classe}`;
    b.textContent = conteudoDe(o);
    if (!classe) b.setAttribute('aria-label', `Figura ${i + 1}`);
    b.addEventListener('click', () => { if (livre()) responder(i); });
    return b;
  }));
  atualizarOpcoes();
}

function atualizarOpcoes() {
  [...$('figuras').children].forEach((b, i) => {
    b.disabled = sessao.eliminadas.includes(i);
    b.classList.toggle('usada', Boolean(sessao.colocadas?.includes(i)));
  });
}

function mostrarFiguras() {
  if (!sessao.mostrarFiguras()) return;
  travar();
  $('jogo').dataset.fase = 'escolher';
  mostrarOpcoes(sessao.rodada.opcoes, p => p.imagem.valor);
  dizer(instrucao('escolher'));
}

function responder(i) {
  const r = sessao.responder(i);
  if (!r) return;
  travar();
  atualizarOpcoes();
  if (r === 'acerto') {
    $('jogo').dataset.fase = 'resposta';
    if (jogo !== 'montar') $('figuras').children[i].classList.add('certa');
  }
  JOGOS[jogo][r]();
}

function seguir() {
  if (sessao.fase === 'ler') return mostrarFiguras();
  const fase = sessao.avancar();
  if (fase === 'fim') terminar();
  else if (fase) novaRodada();
}

function terminar() {
  $('festa').textContent = palavrasDoGrupo().map(p => p.imagem.valor).join('');
  tela('fim');
  dizer(instrucao('fim'));
}

function comecar(nome) {
  jogo = nome;
  sessao = JOGOS[nome].criar();
  abrirEnsino();
}

// O jogo Som depende da voz dos pais: sílabas nunca usam voz sintética.
function atualizarInicio() {
  const faltam = silabasDe(palavrasDoGrupo()).filter(x => !temGravacao(x.audio)).length;
  for (const nome of Object.keys(JOGOS)) $(`jogar-${nome}`).disabled = nome === 'som' && faltam > 0;
  $('falta-gravar').hidden = !faltam;
  $('falta-gravar').textContent = `Para os pais: faltam ${faltam} sílabas do grupo ${grupo} para gravar. O jogo Som abre quando todas estiverem gravadas, e o Montar só fala as que já foram.`;
}

function mudarGrupo(n) {
  grupo = n;
  try { localStorage.setItem(CHAVES.grupo, n); } catch { /* vale só até fechar */ }
}

function irParaInicio() { atualizarInicio(); tela('inicio'); }
function avisarVoz() { $('sem-voz').hidden = temVoz(); }

for (const nome of Object.keys(JOGOS)) aoTocar(`jogar-${nome}`, () => comecar(nome));
aoTocar('ouvir-aprender', ensinar);
aoTocar('seguir-aprender', seguirLicao);
aoTocar('seguir', seguir);
aoTocar('aprender-de-novo', abrirEnsino);
aoTocar('ouvir', () => dizer(...repetir));
for (const id of ['voltar', 'casa-jogo', 'casa-aprender']) $(id).addEventListener('click', irParaCasa);
document.addEventListener('click', liberarSom, true);
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) calar();
  else if (!$('aprender').hidden) ensinar();
});

try {
  const r = await fetch('conteudo/pt-BR.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(r.status);
  conteudo = await r.json();
  const audios = await lerAudios().catch(() => []);
  for (const a of audios) guardarNaMemoria(a.id, a.blob);
  grupo = niveisDe(conteudo)[0];
  try { grupo = abrirGrupo(localStorage, niveisDe(conteudo), audios.length > 0); } catch { /* sem armazenamento: primeiro grupo */ }
  prepararPais({ conteudo, tela, aoTocar, irParaInicio, lerGrupo: () => grupo, mudarGrupo });
  atualizarInicio();
  $('abrir-pais').disabled = false;
} catch {
  $('erro').hidden = false;
}
modoDoSom('playback');
aoMudarVozes(avisarVoz);
setTimeout(avisarVoz, 2500); // as vozes demoram um pouco para carregar
