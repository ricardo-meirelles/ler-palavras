import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { criarSessao, Sessao, escolherVoz, semelhanca, ordemDoEnsino, listaDeGravacoes, limitesDaFala, lerBackup } from '../logica.js';

const conteudo = JSON.parse(readFileSync(new URL('../conteudo/pt-BR.json', import.meta.url)));
const { palavras } = conteudo;

test('conteúdo: as sílabas formam a palavra e as figuras não se repetem', () => {
  for (const p of palavras) assert.equal(p.silabas.map(s => s.texto).join(''), p.palavra);
  assert.equal(new Set(palavras.map(p => p.imagem.valor)).size, palavras.length);
});

test('1000 sessões respeitam as regras de variação', () => {
  for (let n = 0; n < 1000; n++) {
    const s = criarSessao(palavras);
    assert.equal(s.length, 10);
    const pares = {};
    const pos = [0, 0, 0];
    s.forEach((r, i) => {
      assert.equal(new Set(r.opcoes).size, 3);
      assert.equal(r.opcoes[r.posicao], r.alvo);
      if (i) { assert.notEqual(r.alvo, s[i - 1].alvo); assert.notEqual(r.posicao, s[i - 1].posicao); }
      pos[r.posicao]++;
      const outras = r.opcoes.filter(o => o !== r.alvo);
      const max = Math.max(...palavras.filter(p => p !== r.alvo).map(p => semelhanca(p.palavra, r.alvo.palavra)));
      assert.ok(outras.some(o => semelhanca(o.palavra, r.alvo.palavra) === max));
      (pares[r.alvo.palavra] ??= []).push(outras.map(o => o.palavra).sort().join());
    });
    assert.ok(Math.max(...pos) - Math.min(...pos) <= 1);
    for (const p of Object.values(pares)) assert.equal(p.length, 2);
    for (const p of ['PATO', 'GATO', 'BOLA', 'BOLO']) assert.notEqual(pares[p][0], pares[p][1]);
  }
});

test('erro dá pista e deixa tentar de novo; só a primeira tentativa conta', () => {
  const s = new Sessao(criarSessao(palavras));
  assert.equal(s.responder(0), null);
  s.mostrarFiguras();
  assert.equal(s.mostrarFiguras(), null);
  const errada = (s.rodada.posicao + 1) % 3;
  assert.equal(s.responder(errada), 'pista');
  assert.equal(s.responder(errada), null);
  assert.equal(s.avancar(), null);
  assert.equal(s.responder(s.rodada.posicao), 'acerto');
  assert.equal(s.responder(s.rodada.posicao), null);
  assert.deepEqual(s.respostas.map(r => r.primeira), [false]);
});

test('a sessão termina depois de 10 rodadas', () => {
  const s = new Sessao(criarSessao(palavras));
  let n = 0;
  while (s.fase !== 'fim') { s.mostrarFiguras(); s.responder(s.rodada.posicao); s.avancar(); n++; }
  assert.equal(n, 10);
  assert.ok(s.respostas.every(r => r.primeira));
});

test('usa só voz do Brasil instalada no aparelho', () => {
  const v = (lang, localService) => ({ lang, localService });
  assert.equal(escolherVoz([v('en-US', true), v('pt-PT', true), v('pt-BR', false)]), null);
  assert.equal(escolherVoz([v('pt_BR', true)]).lang, 'pt_BR');
});

test('ensino: todas as palavras, e a última não abre o exercício', () => {
  for (let n = 0; n < 500; n++) {
    const primeira = palavras[n % 5];
    const o = ordemDoEnsino(palavras, primeira);
    assert.equal(new Set(o).size, 5);
    assert.notEqual(o.at(-1), primeira);
  }
});

test('gravações: TO aparece uma vez; os dois BO ficam separados', () => {
  const l = listaDeGravacoes(conteudo);
  assert.equal(new Set(l.map(i => i.id)).size, l.length);
  const s = l.filter(i => i.grupo === 'silabas');
  assert.equal(s.length, 9);
  assert.deepEqual(s.find(i => i.titulo === 'TO').em, ['PATO', 'GATO']);
  assert.equal(s.filter(i => i.titulo === 'BO').length, 2);
});

test('corta o silêncio antes e depois da fala', () => {
  const a = new Float32Array(3000);
  a.fill(0.5, 1000, 2000);
  const l = limitesDaFala(a, 1000);
  assert.ok(Math.abs(l.inicio - 0.92) < 0.01 && Math.abs(l.duracao - 1.16) < 0.01);
  assert.equal(limitesDaFala(new Float32Array(100), 1000).pico, 0);
});

test('backup inválido é recusado', () => {
  for (const x of ['', '{}', 'null', '{"app":"ler-palavras","audios":[{"id":1}]}']) assert.equal(lerBackup(x), null);
  assert.ok(lerBackup('{"app":"ler-palavras","audios":[{"id":"a","tipo":"audio/webm","dados":"AA=="}]}'));
});

test('voltar ao ensino retoma o exercício sem apagar o erro', () => {
  const s = new Sessao(criarSessao(palavras));
  s.mostrarFiguras();
  s.responder((s.rodada.posicao + 1) % 3);
  assert.equal(s.retomar(), 'ler');
  assert.equal(s.indice, 0);
  s.mostrarFiguras();
  s.responder(s.rodada.posicao);
  assert.deepEqual(s.respostas.map(r => r.primeira), [false]);
  assert.equal(s.retomar(), 'ler');
  assert.equal(s.indice, 1);
  s.indice = 9;
  s.mostrarFiguras();
  s.responder(s.rodada.posicao);
  assert.equal(s.retomar(), 'fim');
});
