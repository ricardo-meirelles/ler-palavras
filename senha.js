import { numeroPorExtenso } from './logica.js?v=c3';

// Porta da área dos pais. Primeira vez ou senha esquecida: um número por extenso
// e, depois, criar a senha. As gravações nunca são apagadas por causa da senha.
const CHAVE = 'ler-palavras:senha';
const MAX_ERROS = 5, CASTIGO_MS = 60000;
const $ = id => document.getElementById(id);
let modo, desafio, nova, erros = 0, bloqueadoAte = 0, aoEntrar;

const ler = () => { try { return localStorage.getItem(CHAVE); } catch { return null; } };
async function resumo(senha) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`ler-palavras:${senha}`));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

const PERGUNTAS = {
  senha: () => 'Senha dos pais',
  extenso: () => { desafio = numeroPorExtenso(); return `Escreva em algarismos: ${desafio.texto}`; },
  nova: () => 'Crie uma senha de 4 números',
  repita: () => 'Repita a senha',
};

function mudar(m, aviso = '') {
  modo = m;
  $('pergunta').textContent = PERGUNTAS[m]();
  $('aviso-senha').textContent = aviso;
  $('resposta').value = '';
  $('resposta').classList.toggle('oculta', m !== 'extenso');
  $('esqueci').hidden = m !== 'senha';
  $('resposta').focus();
}

async function enviar() {
  const v = $('resposta').value.trim();
  const falta = Math.ceil((bloqueadoAte - Date.now()) / 1000);
  if (falta > 0) return mudar(modo, `Muitas tentativas. Espere ${falta} segundos.`);
  const errar = texto => {
    if (++erros >= MAX_ERROS) { erros = 0; bloqueadoAte = Date.now() + CASTIGO_MS; texto = 'Muitas tentativas. Espere 1 minuto.'; }
    mudar(modo, texto);
  };
  if (modo === 'senha') {
    if (await resumo(v) !== ler()) return errar('Senha errada.');
    erros = 0;
    return aoEntrar();
  }
  if (modo === 'extenso') {
    if (v.replace(/\D/g, '') !== desafio.numero) return errar('Não é esse número. Tente este outro.');
    erros = 0;
    return mudar('nova');
  }
  if (modo === 'nova') {
    if (!/^\d{4}$/.test(v)) return mudar('nova', 'Use exatamente 4 números.');
    if (/^(\d)\1{3}$/.test(v) || '0123456789 9876543210'.includes(v)) return mudar('nova', 'Muito fácil de adivinhar. Escolha outra.');
    nova = v;
    return mudar('repita');
  }
  if (v !== nova) return mudar('nova', 'As senhas não ficaram iguais. Comece de novo.');
  try { localStorage.setItem(CHAVE, await resumo(nova)); } catch { /* sem espaço: pede o número por extenso da próxima vez */ }
  aoEntrar();
}

export function abrirPorta() { mudar(ler() ? 'senha' : 'extenso'); }
export function trocarSenha() { mudar('nova'); }
export function prepararPorta(entrar) {
  aoEntrar = entrar;
  $('conta').addEventListener('submit', e => { e.preventDefault(); enviar(); });
  $('esqueci').addEventListener('click', () => mudar('extenso'));
}
