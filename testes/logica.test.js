import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { criarSessao, Sessao, escolherVoz, semelhanca } from '../logica.js';

const { palavras } = JSON.parse(readFileSync(new URL('../conteudo/pt-BR.json', import.meta.url)));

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
