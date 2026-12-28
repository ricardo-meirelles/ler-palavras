import { listaDeGravacoes, lerBackup, silabasDe, niveisDe, CHAVES } from './logica.js?v=c3';
import { analisar, calar, guardarNaMemoria, temGravacao, tocar, todasGravacoes } from './som.js?v=c3';
import { abrirPorta, prepararPorta, trocarSenha } from './senha.js?v=c3';
import { comecarGravacao, formatoDeGravacao } from './gravador.js?v=c3';
import { salvarAudios } from './banco.js?v=c3';

const $ = id => document.getElementById(id);
const SEM_GRAVACAO = 'Este navegador não grava áudio. No tablet, use o Chrome. No iPhone, use o Safari.';
const LIMITE_MS = 15000;
const OUTRAS_SECOES = [
  ['palavras', 'Palavras', 'Fale normalmente, sem separar.'],
  ['sons', 'Sons das letras', 'Opcional. Fale o som, não o nome da letra. Cada letra entra no jogo Som a partir do grupo em que aparece, com 3 ou mais gravadas.'],
  ['instrucoes', 'Instruções', 'Opcional. Sem gravação, a voz do tablet fala.'],
];
let itens = [], palavras = [], grupo,  gravador = null, pedindo = false, pendente = null;

const avisar = texto => { $('recado').textContent = texto; };

function criar(nome, classe, texto) {
  const e = document.createElement(nome);
  if (classe) e.className = classe;
  if (texto) e.textContent = texto;
  return e;
}

function atualizar() {
  for (const i of itens) {
    const gravado = temGravacao(i.id);
    i.linha.classList.toggle('gravado', gravado);
    i.ouvir.disabled = !gravado;
    i.gravar.textContent = gravador?.item === i ? 'Parar' : gravado ? 'Regravar' : 'Gravar';
    i.gravar.classList.toggle('gravando', gravador?.item === i);
  }
  const daVez = silabasDe(palavras.filter(p => p.nivel === grupo())).map(x => x.audio);
  $('contagem').textContent = `Grupo ${grupo()}: ${daVez.filter(temGravacao).length} de ${daVez.length} sílabas gravadas. Total: ${itens.filter(i => temGravacao(i.id)).length} de ${itens.length}.`;
  for (const b of $('grupos').children) {
    const escolhido = Number(b.dataset.grupo) === grupo();
    b.classList.toggle('claro', !escolhido);
    b.setAttribute('aria-pressed', escolhido);
  }
  $('salvar-backup').disabled = !todasGravacoes().length;
}

// As sílabas novas de cada grupo. As que vêm de grupos anteriores são citadas, para as contas fecharem.
function secaoDeSilabas(n) {
  const novas = itens.filter(i => i.grupo === `silabas-${n}`);
  const doGrupo = palavras.filter(p => p.nivel === n);
  const usadas = silabasDe(doGrupo);
  const deAntes = usadas.filter(s => !novas.some(i => i.id === s.audio))
    .map(s => `${s.texto} de ${doGrupo.find(p => p.silabas.some(x => x.audio === s.audio)).palavra}`);
  const conta = deAntes.length
    ? `${novas.length} novas. O grupo usa ${usadas.length}: ${deAntes.join(', ')} ${deAntes.length > 1 ? 'vêm' : 'vem'} de grupos anteriores.`
    : `${novas.length} novas.`;
  return [`silabas-${n}`, `Sílabas do grupo ${n}`, `${conta} Fale cada uma como ela soa dentro da palavra.`];
}

function montarLista(niveis) {
  $('gravacoes').replaceChildren(...[...niveis.map(secaoDeSilabas), ...OUTRAS_SECOES].map(([grupo, titulo, dica]) => {
    const s = criar('section');
    s.append(criar('h2', '', titulo), criar('p', '', dica));
    for (const i of itens.filter(x => x.grupo === grupo)) {
      i.linha = criar('div', 'linha-audio');
      const nome = criar('div', 'nome');
      nome.append(criar('strong', '', i.titulo));
      if (i.em) nome.append(criar('span', '', ` de ${i.em.join(', ')}`));
      if (i.soa) nome.append(criar('span', '', `${i.em ? ',' : ''} soa "${i.soa}"`));
      i.gravar = criar('button', 'texto');
      i.ouvir = criar('button', 'texto claro', 'Ouvir');
      i.gravar.addEventListener('click', () => alternar(i));
      i.ouvir.addEventListener('click', () => { if (!gravador) tocar([{ audio: i.id }]); });
      i.linha.append(nome, i.gravar, i.ouvir);
      s.append(i.linha);
    }
    return s;
  }));
}

async function alternar(item) {
  if (gravador) { if (gravador.item === item) terminarGravacao(); return; }
  if (pedindo) return;
  if (!formatoDeGravacao()) return avisar(SEM_GRAVACAO);
  calar();
  pedindo = true;
  let g;
  try {
    g = await comecarGravacao();
  } catch (e) {
    return avisar(e.name === 'NotFoundError' ? 'Não encontrei um microfone.'
      : e.name === 'NotAllowedError' ? 'O microfone não foi liberado. Permita o microfone para este site nas configurações do navegador.'
        : `Não consegui começar a gravar. Tente de novo. (código: ${e.name})`);
  } finally { pedindo = false; }
  if ($('pais').hidden || document.hidden) return g.cancelar();
  gravador = { item, ...g, limite: setTimeout(terminarGravacao, LIMITE_MS) };
  avisar(`Gravando ${item.titulo.length > 12 ? 'a instrução' : item.titulo}. Fale e toque em Parar.`);
  atualizar();
}

function largarGravador() {
  const g = gravador;
  gravador = null;
  if (g) clearTimeout(g.limite);
  atualizar();
  return g;
}
function cancelarGravacao() { largarGravador()?.cancelar(); }

async function terminarGravacao() {
  const g = largarGravador();
  if (!g) return;
  let etapa = 'gravar';
  try {
    const blob = await g.parar();
    etapa = 'abrir';
    const { pico } = await analisar(blob);
    if (pico < 0.01) return avisar('Não ouvi nada. Chegue mais perto do microfone e grave de novo.');
    etapa = 'guardar';
    await salvarAudios([{ id: g.item.id, blob }]);
    guardarNaMemoria(g.item.id, blob);
    avisar('Gravado. Confira se ficou bom.');
    atualizar();
    tocar([{ audio: g.item.id }]);
  } catch (e) {
    avisar(`Não consegui salvar esta gravação. Tente de novo. (código: ${etapa}, ${e?.name ?? 'sem nome'})`);
  }
}

const paraBase64 = blob => new Promise((ok, erro) => {
  const l = new FileReader();
  l.onload = () => ok(l.result.slice(l.result.indexOf(',') + 1));
  l.onerror = () => erro(l.error);
  l.readAsDataURL(blob);
});
const deBase64 = (dados, tipo) => new Blob([Uint8Array.from(atob(dados), c => c.charCodeAt(0))], { type: tipo });

async function salvarBackup() {
  const audios = [];
  for (const { id, blob } of todasGravacoes()) audios.push({ id, tipo: blob.type, dados: await paraBase64(blob) });
  const h = new Date();
  const dia = [h.getFullYear(), h.getMonth() + 1, h.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  const a = criar('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'ler-palavras', versao: 1, audios })], { type: 'application/json' }));
  a.download = `ler-palavras-backup-${dia}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  avisar(`Backup com ${audios.length} gravações enviado para a pasta Downloads deste aparelho.`);
}

async function escolherBackup(arquivo) {
  const d = lerBackup(await arquivo.text());
  try { pendente = d && d.audios.map(a => ({ id: a.id, blob: deBase64(a.dados, a.tipo) })); } catch { pendente = null; }
  if (!pendente) return avisar('Este arquivo não é um backup deste app.');
  const trocas = pendente.filter(a => temGravacao(a.id)).length;
  $('texto-confirmar').textContent = `Gravações no arquivo: ${pendente.length}. Substituem as que já existem aqui: ${trocas}. Novas neste aparelho: ${pendente.length - trocas}. As outras ficam como estão.`;
  $('confirmar').hidden = false;
}

async function restaurar() {
  $('confirmar').hidden = true;
  try {
    await salvarAudios(pendente);
    for (const a of pendente) guardarNaMemoria(a.id, a.blob);
    avisar('Backup restaurado.');
  } catch { avisar('Não consegui restaurar. Nada foi alterado.'); }
  pendente = null;
  atualizar();
}

function fecharAviso() {
  $('aviso-ordem').hidden = true;
  try { localStorage.removeItem(CHAVES.aviso); } catch { /* nada a apagar */ }
}

export function prepararPais({ conteudo, tela, aoTocar, irParaInicio, lerGrupo, mudarGrupo }) {
  palavras = conteudo.palavras;
  grupo = lerGrupo;
  const niveis = niveisDe(conteudo);
  $('grupos').replaceChildren(...niveis.map(n => {
    const b = criar('button', 'texto', palavras.filter(p => p.nivel === n).map(p => p.palavra).join(', '));
    b.dataset.grupo = n;
    b.addEventListener('click', () => { mudarGrupo(n); fecharAviso(); atualizar(); });
    return b;
  }));
  itens = listaDeGravacoes(conteudo);
  montarLista(niveis);
  atualizar();
  const sair = () => { cancelarGravacao(); calar(); irParaInicio(); };
  aoTocar('abrir-pais', () => { tela('conta'); abrirPorta(); });
  aoTocar('trocar-senha', () => { cancelarGravacao(); calar(); tela('conta'); trocarSenha(); });
  prepararPorta(() => {
    const f = formatoDeGravacao();
    avisar(f ? `Este aparelho grava em ${f}.` : SEM_GRAVACAO);
    tela('pais');
    $('pais').scrollTop = 0;
  });
  try { $('aviso-ordem').hidden = localStorage.getItem(CHAVES.aviso) === null; } catch { /* sem aviso */ }
  aoTocar('fechar-aviso', fecharAviso);
  aoTocar('sair-conta', sair);
  aoTocar('sair-pais', sair);
  aoTocar('salvar-backup', salvarBackup);
  aoTocar('abrir-backup', () => $('arquivo').click());
  $('arquivo').addEventListener('change', async () => {
    const f = $('arquivo').files[0];
    if (f) await escolherBackup(f);
    $('arquivo').value = '';
  });
  aoTocar('sim-restaurar', restaurar);
  aoTocar('nao-restaurar', () => { pendente = null; $('confirmar').hidden = true; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelarGravacao(); });
}
