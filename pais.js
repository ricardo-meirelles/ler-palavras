import { listaDeGravacoes, lerBackup } from './logica.js';
import { analisar, calar, guardarNaMemoria, temGravacao, tocar, todasGravacoes } from './som.js';
import { salvarAudios } from './banco.js';

const $ = id => document.getElementById(id);
const FORMATOS = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
const LIMITE_MS = 15000;
const GRUPOS = [
  ['silabas', 'Sílabas (grave estas primeiro)', 'Fale cada uma como ela soa dentro da palavra.'],
  ['palavras', 'Palavras', 'Fale normalmente, sem separar.'],
  ['instrucoes', 'Instruções', 'Opcional. Sem gravação, a voz do tablet fala.'],
];
let itens = [], gravador = null, pedindo = false, resultado = 0, pendente = null;

const formato = () => window.MediaRecorder && FORMATOS.find(f => MediaRecorder.isTypeSupported(f));
const avisar = texto => { $('recado').textContent = texto; };

function criar(nome, classe, texto) {
  const e = document.createElement(nome);
  if (classe) e.className = classe;
  if (texto) e.textContent = texto;
  return e;
}

function novaConta() {
  const n = () => 6 + Math.floor(Math.random() * 4);
  const a = n(), b = n();
  resultado = a + b;
  $('pergunta').textContent = `Quanto é ${a} + ${b}?`;
  $('resposta').value = '';
}

function atualizar() {
  for (const i of itens) {
    const gravado = temGravacao(i.id);
    i.linha.classList.toggle('gravado', gravado);
    i.ouvir.disabled = !gravado;
    i.gravar.textContent = gravador?.item === i ? 'Parar' : gravado ? 'Regravar' : 'Gravar';
    i.gravar.classList.toggle('gravando', gravador?.item === i);
  }
  const silabas = itens.filter(i => i.grupo === 'silabas');
  const n = l => l.filter(i => temGravacao(i.id)).length;
  $('contagem').textContent = `Sílabas: ${n(silabas)} de ${silabas.length}. Total: ${n(itens)} de ${itens.length}.`;
  $('salvar-backup').disabled = !todasGravacoes().length;
}

function montarLista() {
  $('gravacoes').replaceChildren(...GRUPOS.map(([grupo, titulo, dica]) => {
    const s = criar('section');
    s.append(criar('h2', '', titulo), criar('p', '', dica));
    for (const i of itens.filter(x => x.grupo === grupo)) {
      i.linha = criar('div', 'linha-audio');
      const nome = criar('div', 'nome');
      nome.append(criar('strong', '', i.titulo));
      if (i.em) nome.append(criar('span', '', ` de ${i.em.join(' e ')}${i.soa ? `, soa "${i.soa}"` : ''}`));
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
  if (gravador) { if (gravador.item === item) gravador.parar(); return; }
  if (pedindo) return;
  const tipo = formato();
  if (!tipo || !navigator.mediaDevices) return avisar('Este navegador não grava áudio. Abra o app no Chrome.');
  calar();
  pedindo = true;
  let mic;
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    return avisar(e.name === 'NotFoundError' ? 'Não encontrei um microfone.'
      : 'O microfone não foi liberado. No Chrome, toque no ícone ao lado do endereço, abra Permissões e permita o microfone.');
  } finally { pedindo = false; }
  if ($('pais').hidden) return mic.getTracks().forEach(t => t.stop());

  const partes = [];
  const r = new MediaRecorder(mic, { mimeType: tipo });
  let descartar = false;
  const limite = setTimeout(() => gravador?.parar(), LIMITE_MS);
  gravador = {
    item,
    parar: () => { if (r.state !== 'inactive') r.stop(); },
    cancelar: () => { descartar = true; if (r.state !== 'inactive') r.stop(); },
  };
  r.ondataavailable = e => { if (e.data.size) partes.push(e.data); };
  r.onstop = async () => {
    clearTimeout(limite);
    mic.getTracks().forEach(t => t.stop());
    gravador = null;
    atualizar();
    if (!descartar) await guardar(item, new Blob(partes, { type: r.mimeType || tipo }));
  };
  r.start();
  avisar(`Gravando ${item.titulo.length > 12 ? 'a instrução' : item.titulo}. Fale e toque em Parar.`);
  atualizar();
}

async function guardar(item, blob) {
  try {
    const { pico } = await analisar(blob);
    if (pico < 0.01) return avisar('Não ouvi nada. Chegue mais perto do tablet e grave de novo.');
    await salvarAudios([{ id: item.id, blob }]);
    guardarNaMemoria(item.id, blob);
    avisar('Gravado. Confira se ficou bom.');
    atualizar();
    tocar([{ audio: item.id }]);
  } catch {
    avisar('Não consegui salvar esta gravação. Tente de novo.');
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
  avisar(`Backup com ${audios.length} gravações enviado para a pasta Downloads do tablet.`);
}

async function escolherBackup(arquivo) {
  const d = lerBackup(await arquivo.text());
  try { pendente = d && d.audios.map(a => ({ id: a.id, blob: deBase64(a.dados, a.tipo) })); } catch { pendente = null; }
  if (!pendente) return avisar('Este arquivo não é um backup deste app.');
  const trocas = pendente.filter(a => temGravacao(a.id)).length;
  $('texto-confirmar').textContent = `O arquivo tem ${pendente.length} gravações. ${trocas} vão substituir as atuais.`;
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

export function prepararPais({ conteudo, tela, aoTocar }) {
  itens = listaDeGravacoes(conteudo);
  montarLista();
  atualizar();
  const sair = () => { gravador?.cancelar(); calar(); tela('inicio'); };
  aoTocar('abrir-pais', () => { novaConta(); tela('conta'); $('resposta').focus(); });
  $('conta').addEventListener('submit', e => {
    e.preventDefault();
    if (Number($('resposta').value) !== resultado) return novaConta();
    const f = formato();
    avisar(f ? `Este tablet grava em ${f}.` : 'Este navegador não grava áudio. Abra o app no Chrome.');
    tela('pais');
    $('pais').scrollTop = 0;
  });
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
  document.addEventListener('visibilitychange', () => { if (document.hidden) gravador?.cancelar(); });
}
