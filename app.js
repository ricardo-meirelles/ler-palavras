import { criarSessao, Sessao, ordemDoEnsino } from './logica.js';
import { tocar, calar, temVoz, temGravacao, aoMudarVozes, guardarNaMemoria, liberarSom } from './som.js';
import { lerAudios } from './banco.js';
import { prepararPais } from './pais.js';

const $ = id => document.getElementById(id);
const ESPERA_TOQUE = 600; // ignora toques repetidos logo após a tela mudar
const ENTRE_PEDACOS = 1300; // silêncio depois de cada pedaço, no ensino
const ANTES_DA_PALAVRA = 1800; // silêncio antes de juntar a palavra
const TELAS = ['inicio', 'aprender', 'jogo', 'fim', 'conta', 'pais'];
let conteudo, sessao, liberadoEm = 0, repetir = [], ensino = [], licao = 0;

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
    itens.push({ audio: p.audio, texto: p.palavra, espera: ANTES_DA_PALAVRA, antes: juntar });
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
  $('desenho').textContent = p.imagem.valor;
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

// No meio dos exercícios, volta ao ensino. Depois, o exercício continua de onde parou.
function aprenderDeNovo() {
  abrirEnsino(sessao.rodada.alvo);
}

function abrirEnsino(proximaDoExercicio) {
  ensino = ordemDoEnsino(conteudo.palavras, proximaDoExercicio);
  licao = 0;
  tela('aprender');
  novaLicao();
}

/* ---------- Ler e entender ---------- */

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

function novaRodada() {
  travar();
  $('jogo').dataset.fase = 'ler';
  $('figuras').replaceChildren();
  mostrarPalavra(sessao.eliminadas.length > 0);
  desenharProgresso('progresso', sessao.rodadas.length, sessao.indice);
  dizer(instrucao(sessao.indice === 0 ? 'exercicio' : 'ler'));
}

function mostrarFiguras() {
  if (!sessao.mostrarFiguras()) return;
  travar();
  $('jogo').dataset.fase = 'escolher';
  $('figuras').replaceChildren(...sessao.rodada.opcoes.map((p, i) => {
    const b = document.createElement('button');
    b.className = 'figura';
    b.textContent = p.imagem.valor;
    b.setAttribute('aria-label', `Figura ${i + 1}`);
    b.disabled = sessao.eliminadas.includes(i);
    b.addEventListener('click', () => { if (livre()) responder(i, b); });
    return b;
  }));
  dizer(instrucao('escolher'));
}

function responder(i, botao) {
  const r = sessao.responder(i);
  if (!r) return;
  travar();
  if (r === 'pista') {
    botao.disabled = true;
    mostrarPalavra(true);
    dizer(instrucao('pista'));
    return;
  }
  $('jogo').dataset.fase = 'resposta';
  botao.classList.add('certa');
  const alvo = sessao.rodada.alvo;
  dizer(instrucao('acerto'), { audio: alvo.audio, texto: alvo.palavra });
}

function seguir() {
  if (sessao.fase === 'ler') return mostrarFiguras();
  const fase = sessao.avancar();
  if (fase === 'ler') novaRodada();
  if (fase === 'fim') terminar();
}

function terminar() {
  tela('fim');
  dizer(instrucao('fim'));
}

function comecar() {
  sessao = new Sessao(criarSessao(conteudo.palavras));
  abrirEnsino(sessao.rodada.alvo);
}

function avisarVoz() { $('sem-voz').hidden = temVoz(); }

aoTocar('comecar', comecar);
aoTocar('ouvir-aprender', ensinar);
aoTocar('seguir-aprender', seguirLicao);
aoTocar('seguir', seguir);
aoTocar('aprender-de-novo', aprenderDeNovo);
aoTocar('ouvir', () => dizer(...repetir));
aoTocar('voltar', () => { calar(); tela('inicio'); });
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
  for (const a of await lerAudios().catch(() => [])) guardarNaMemoria(a.id, a.blob);
  prepararPais({ conteudo, tela, aoTocar });
  $('comecar').disabled = false;
  $('abrir-pais').disabled = false;
} catch {
  $('erro').hidden = false;
}
aoMudarVozes(avisarVoz);
setTimeout(avisarVoz, 2500); // as vozes demoram um pouco para carregar
