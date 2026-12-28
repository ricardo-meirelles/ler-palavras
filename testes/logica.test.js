import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { paraWav, confundiveis, niveisDe, sonsAte, abrirGrupo, CHAVES, numeroPorExtenso, criarSessaoSom, criarSessaoMontar, Montagem, silabasDe, criarSessao, Sessao, escolherVoz, semelhanca, ordemDoEnsino, listaDeGravacoes, limitesDaFala, lerBackup } from '../logica.js';

const conteudo = JSON.parse(readFileSync(new URL('../conteudo/pt-BR.json', import.meta.url)));
// Quatro palavras parecidas entre si, para testar as opções erradas de Ler.
const palavras = ['PATO', 'GATO', 'SAPO', 'BOLA', 'BOLO'].map(n => conteudo.palavras.find(p => p.palavra === n));
const GRUPOS = niveisDe(conteudo).map(n => conteudo.palavras.filter(p => p.nivel === n));

test('conteúdo: as sílabas formam a palavra e as figuras não se repetem', () => {
  for (const p of conteudo.palavras) assert.equal(p.silabas.map(s => s.texto).join(''), p.palavra);
  assert.equal(new Set(conteudo.palavras.map(p => p.imagem.valor)).size, 25);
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
  assert.equal(l.length, 82);
  assert.equal(s.length, 36);
  assert.deepEqual([1, 2, 3, 4, 5].map(n => s.filter(i => i.grupo === `silabas-${n}`).length), [8, 9, 6, 8, 5]);
  assert.equal(s.find(i => i.id === 'silaba-la-final').grupo, 'silabas-1');
  assert.deepEqual(s.find(i => i.titulo === 'TO').em, ['PATO', 'MOTO', 'GATO']);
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
    const s = criarSessaoMontar(g, GRUPOS.slice(0, GRUPOS.indexOf(g)).flat());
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
  assert.deepEqual(GRUPOS.map(g => g.length), [5, 5, 5, 5, 5]);
  assert.deepEqual(GRUPOS.map(g => g.map(p => p.palavra).join(' ')), ['UVA OVO LUA LUVA VELA', 'FITA LATA PATO PIPA VOVÓ', 'BOLA BOLO BOTA DADO DEDO', 'MALA MOTO SAPO SOFÁ SINO', 'GATO FOCA BOCA COPO VACA']);
  assert.deepEqual(GRUPOS.map(g => silabasDe(g).length), [8, 9, 8, 10, 8]);
});

test('número por extenso', () => {
  const r = [0.2, 0.3, 0.7, 0.8]; // 3, 4, 7, 8
  assert.deepEqual(numeroPorExtenso(() => r.shift()), { numero: '3478', texto: 'três mil quatrocentos e setenta e oito' });
  for (let n = 0; n < 500; n++) assert.match(numeroPorExtenso().numero, /^[2-9]{3}[1-9]$/);
});

// Retrato da versão eac30e5. As gravações do tablet dependem destes ids: não editar.
const SILABAS_ANTIGAS = {"PATO": ["silaba-pa", "silaba-to-final"], "GATO": ["silaba-ga", "silaba-to-final"], "SAPO": ["silaba-sa", "silaba-po-final"], "BOLA": ["silaba-bo-aberto", "silaba-la-final"], "BOLO": ["silaba-bo-fechado", "silaba-lo-final"], "DADO": ["silaba-da", "silaba-do-final"], "DEDO": ["silaba-de", "silaba-do-final"], "MALA": ["silaba-ma", "silaba-la-final"], "MOTO": ["silaba-mo", "silaba-to-final"], "PIPA": ["silaba-pi", "silaba-pa-final"], "FITA": ["silaba-fi", "silaba-ta-final"], "FOCA": ["silaba-fo", "silaba-ca-final"], "UVA": ["silaba-u", "silaba-va-final"], "OVO": ["silaba-o", "silaba-vo-final"], "LUA": ["silaba-lu", "silaba-a-final"]};
const OUTROS_ANTIGOS = ["palavra-pato", "palavra-gato", "palavra-sapo", "palavra-bola", "palavra-bolo", "palavra-dado", "palavra-dedo", "palavra-mala", "palavra-moto", "palavra-pipa", "palavra-fita", "palavra-foca", "palavra-uva", "palavra-ovo", "palavra-lua", "som-a", "som-e", "som-i", "som-o", "som-u", "som-f", "som-s", "som-m", "som-l", "som-v", "instrucao-aprender", "instrucao-exercicio", "instrucao-ler", "instrucao-escolher", "instrucao-pista", "instrucao-acerto", "instrucao-fim", "instrucao-som", "instrucao-pista-som", "instrucao-montar", "instrucao-pista-montar"];

test('ids antigos preservados, nas mesmas palavras', () => {
  for (const [palavra, ids] of Object.entries(SILABAS_ANTIGAS)) {
    assert.deepEqual(conteudo.palavras.find(p => p.palavra === palavra).silabas.map(s => s.audio), ids);
  }
  const agora = new Set(listaDeGravacoes(conteudo).map(i => i.id));
  for (const id of OUTROS_ANTIGOS) assert.ok(agora.has(id), id);
  const antigas = new Set(Object.values(SILABAS_ANTIGAS).flat());
  const novas = silabasDe(conteudo.palavras).map(s => s.audio).filter(id => !antigas.has(id)).sort();
  assert.deepEqual(novas, ['co', 'fa', 'la', 'no-final', 'si', 'so', 'va', 've', 'vo', 'vo-agudo'].map(x => `silaba-${x}`));
});

test('backup antigo: todo áudio ainda tem lugar na lista', () => {
  const ids = [...new Set(Object.values(SILABAS_ANTIGAS).flat()), ...OUTROS_ANTIGOS];
  const d = lerBackup(JSON.stringify({ app: 'ler-palavras', versao: 1, audios: ids.map(id => ({ id, tipo: 'audio/webm;codecs=opus', dados: 'AA==' })) }));
  assert.equal(d.audios.length, 62);
  const agora = new Set(listaDeGravacoes(conteudo).map(i => i.id));
  assert.ok(d.audios.every(a => agora.has(a.id)));
});

test('pares confundíveis nunca aparecem juntos, salvo VO e VÓ em VOVÓ', () => {
  assert.ok(confundiveis('BO', 'DO') && confundiveis('DA', 'BO') && confundiveis('VO', 'VÓ') && confundiveis('VÓ', 'VO'));
  assert.ok(!confundiveis('BO', 'BO') && !confundiveis('VO', 'LO') && !confundiveis('DA', 'DE'));
  const juntos = l => l.some((a, i) => l.slice(i + 1).some(b => confundiveis(a, b)));
  const vistas = {};
  GRUPOS.forEach((g, i) => {
    for (let n = 0; n < 500; n++) {
      for (const r of criarSessaoSom(g, sonsAte(conteudo, i + 1))) assert.ok(!juntos(r.opcoes.map(o => o.texto)));
      for (const r of criarSessaoMontar(g, GRUPOS.slice(0, i).flat())) {
        const certas = r.alvo.silabas.map(x => x.texto);
        const extras = r.pecas.map(x => x.texto).filter(x => !certas.includes(x));
        assert.equal(extras.length, 2);
        if (r.alvo.palavra !== 'VOVÓ') assert.ok(!juntos(r.pecas.map(x => x.texto)));
        else assert.ok(!juntos(extras));
        (vistas[r.alvo.palavra] ??= new Set()).add(extras.sort().join());
      }
    }
  });
  for (const [p, v] of Object.entries(vistas)) assert.ok(v.size >= 3, `${p} varia pouco: ${[...v]}`);
});

test('letras entram no Som só a partir do grupo em que aparecem', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(n => sonsAte(conteudo, n).map(s => s.texto).join('')), ['AOULV', 'AIOUFLV', 'AEIOUFLV', 'AEIOUFSMLV', 'AEIOUFSMLV']);
  for (const s of conteudo.sons) {
    const primeiro = conteudo.palavras.find(p => p.palavra.includes(s.texto)).nivel;
    // Exceção aprovada: o som gravado do E é "ê", e VELA (grupo 1) soa "é".
    assert.equal(s.nivel, s.texto === 'E' ? 3 : primeiro, s.texto);
  }
});

test('volta ao grupo 1 uma única vez, sem tocar na senha', () => {
  const armazem = inicial => {
    const m = new Map(Object.entries(inicial));
    return { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
  };
  const niveis = niveisDe(conteudo);
  const a = armazem({ [CHAVES.grupo]: '3', 'ler-palavras:senha': 'abc' });
  assert.equal(abrirGrupo(a, niveis, true), 1);
  assert.equal(a.getItem(CHAVES.aviso), '1');
  a.setItem(CHAVES.grupo, 4);
  a.m.delete(CHAVES.aviso);
  assert.equal(abrirGrupo(a, niveis, true), 4);
  assert.equal(a.getItem(CHAVES.aviso), null);
  assert.equal(a.getItem('ler-palavras:senha'), 'abc');
  // Quem nunca escolheu grupo, mas já gravou, também é avisado; uso novo, não.
  const b = armazem({}), c = armazem({});
  abrirGrupo(b, niveis, true); abrirGrupo(c, niveis, false);
  assert.deepEqual([b.getItem(CHAVES.aviso), c.getItem(CHAVES.aviso)], ['1', null]);
  c.setItem(CHAVES.grupo, 99);
  assert.equal(abrirGrupo(c, niveis, false), 1);
});

test('WAV: cabeçalho e amostras corretos', () => {
  const b = Buffer.from(paraWav(Float32Array.from([0, 1, -1, 2]), 48000));
  assert.equal(b.length, 52);
  assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 16), 'RIFFWAVEfmt ');
  assert.deepEqual([b.readUInt32LE(24), b.readUInt16LE(22), b.readUInt16LE(34), b.readUInt32LE(40)], [48000, 1, 16, 8]);
  assert.deepEqual([44, 46, 48, 50].map(o => b.readInt16LE(o)), [0, 32767, -32767, 32767]);
});
