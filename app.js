import { criarSessao, Sessao } from './logica.js';
import { falar, calar, temVoz, aoMudarVozes } from './som.js';

const $ = id => document.getElementById(id);
const ESPERA_TOQUE = 600; // ignora toques repetidos logo após a tela mudar
let conteudo, sessao, liberadoEm = 0, repetir = [];

const instrucao = nome => conteudo.instrucoes[nome].texto;
const dizer = (...textos) => { repetir = textos; falar(...textos); };

function tela(nome) {
  for (const t of ['inicio', 'jogo', 'fim']) $(t).hidden = t !== nome;
  travar();
}
function travar() { liberadoEm = performance.now() + ESPERA_TOQUE; }

function aoTocar(id, fn) {
  $(id).addEventListener('click', () => { if (performance.now() >= liberadoEm) fn(); });
}

function mostrarPalavra(separada) {
  $('palavra').replaceChildren(...sessao.rodada.alvo.silabas.map(s => {
    const e = document.createElement('span');
    e.textContent = s.texto;
    return e;
  }));
  $('palavra').classList.toggle('separada', separada);
}

function desenharProgresso() {
  $('progresso').replaceChildren(...sessao.rodadas.map((_, i) => {
    const e = document.createElement('i');
    if (i < sessao.indice) e.className = 'feito';
    if (i === sessao.indice) e.className = 'agora';
    return e;
  }));
}

function novaRodada() {
  travar();
  $('jogo').dataset.fase = 'ler';
  $('figuras').replaceChildren();
  mostrarPalavra(false);
  desenharProgresso();
  dizer(instrucao(sessao.indice === 0 ? 'inicio' : 'ler'));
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
    b.addEventListener('click', () => { if (performance.now() >= liberadoEm) responder(i, b); });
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
  dizer(instrucao('acerto'), sessao.rodada.alvo.palavra);
}

function seguir() {
  if (sessao.fase === 'ler') return mostrarFiguras();
  const fase = sessao.avancar();
  if (fase === 'ler') novaRodada();
  if (fase === 'fim') { tela('fim'); dizer(instrucao('fim')); }
}

function comecar() {
  sessao = new Sessao(criarSessao(conteudo.palavras));
  tela('jogo');
  novaRodada();
}

function avisarVoz() { $('sem-voz').hidden = temVoz(); }

aoTocar('comecar', comecar);
aoTocar('seguir', seguir);
aoTocar('ouvir', () => falar(...repetir));
aoTocar('voltar', () => { calar(); tela('inicio'); });
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden) calar(); });

try {
  const r = await fetch('conteudo/pt-BR.json');
  if (!r.ok) throw new Error(r.status);
  conteudo = await r.json();
  $('comecar').disabled = false;
} catch {
  $('erro').hidden = false;
}
aoMudarVozes(avisarVoz);
setTimeout(avisarVoz, 2500); // as vozes demoram um pouco para carregar
