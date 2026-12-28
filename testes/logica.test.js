import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { numeroPorExtenso, criarSessaoSom, criarSessaoMontar, Montagem, silabasDe, criarSessao, Sessao, escolherVoz, semelhanca, ordemDoEnsino, listaDeGravacoes, limitesDaFala, lerBackup } from '../logica.js';

const conteudo = JSON.parse(readFileSync(new URL('../conteudo/pt-BR.json', import.meta.url)));
const palavras = conteudo.palavras.filter(p => p.nivel === 1);
const GRUPOS = [1, 2, 3].map(n => conteudo.palavras.filter(p => p.nivel === n));

test('conteúdo: as sílabas formam a palavra e as figuras não se repetem', () => {
  for (const p of conteudo.palavras) assert.equal(p.silabas.map(s => s.texto).join(''), p.palavra);
  assert.equal(new Set(conteudo.palavras.map(p => p.imagem.valor)).size, 15);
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
  const s = l.filter(i => i.grupo.startsWith('silabas'));
  assert.equal(s.length, 26);
  assert.equal(s.filter(i => i.grupo === 'silabas-1').length, 9);
  assert.deepEqual(s.find(i => i.titulo === 'TO').em, ['PATO', 'GATO', 'MOTO']);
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

test('Som: opções sem repetição, letra com letra, sem o mesmo pedaço em seguida', () => {
  for (const g of GRUPOS) for (const sons of [[], conteudo.sons]) for (let n = 0; n < 300; n++) {
    const s = criarSessaoSom(g, sons);
    assert.equal(s.length, 10);
    const letras = new Set(sons);
    s.forEach((r, i) => {
      assert.equal(new Set(r.opcoes.map(o => o.texto)).size, 3);
      assert.equal(r.opcoes[r.posicao], r.alvo);
      if (i) { assert.notEqual(r.alvo.texto, s[i - 1].alvo.texto); assert.notEqual(r.posicao, s[i - 1].posicao); }
      assert.ok(r.opcoes.every(o => letras.has(o) === letras.has(r.alvo)));
    });
    assert.equal(s.filter(r => letras.has(r.alvo)).length, sons.length ? 3 : 0);
  }
});

test('Montar: 4 peças diferentes, que sempre permitem formar a palavra', () => {
  for (const g of GRUPOS) for (let n = 0; n < 300; n++) {
    const s = criarSessaoMontar(g);
    assert.equal(s.length, 10);
    s.forEach((r, i) => {
      assert.equal(new Set(r.pecas.map(p => p.texto)).size, 4);
      for (const x of r.alvo.silabas) assert.ok(r.pecas.includes(x));
      if (i) assert.notEqual(r.alvo, s[i - 1].alvo);
    });
  }
});

test('Montar: ordem trocada dá pista, e a peça volta a valer no espaço seguinte', () => {
  const m = new Montagem(criarSessaoMontar(palavras));
  const [a, b] = m.rodada.alvo.silabas.map(x => m.rodada.pecas.indexOf(x));
  assert.equal(m.responder(b), 'pista');
  assert.equal(m.responder(b), null);
  assert.equal(m.responder(a), 'encaixe');
  assert.equal(m.responder(a), null);
  assert.equal(m.responder(b), 'acerto');
  assert.equal(m.respostas[0].primeira, false);
  assert.equal(m.avancar(), 'montar');
  assert.deepEqual([m.indice, m.colocadas.length, m.errou], [1, 0, false]);
});

test('grupos: 5 palavras cada', () => {
  assert.deepEqual(GRUPOS.map(g => g.length), [5, 5, 5]);
  assert.equal(silabasDe(GRUPOS[2]).length, 10);
});

test('número por extenso', () => {
  const r = [0.2, 0.3, 0.7, 0.8]; // 3, 4, 7, 8
  assert.deepEqual(numeroPorExtenso(() => r.shift()), { numero: '3478', texto: 'três mil quatrocentos e setenta e oito' });
  for (let n = 0; n < 500; n++) assert.match(numeroPorExtenso().numero, /^[2-9]{3}[1-9]$/);
});
