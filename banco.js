// Gravações guardadas só neste aparelho (IndexedDB).
let abertura;
function abrir() {
  return abertura ??= new Promise((ok, erro) => {
    const p = indexedDB.open('ler-palavras', 1);
    p.onupgradeneeded = () => p.result.createObjectStore('audios', { keyPath: 'id' });
    p.onsuccess = () => ok(p.result);
    p.onerror = () => erro(p.error);
  });
}

export async function lerAudios() {
  const db = await abrir();
  return new Promise((ok, erro) => {
    const p = db.transaction('audios').objectStore('audios').getAll();
    p.onsuccess = () => ok(p.result);
    p.onerror = () => erro(p.error);
  });
}

// Salva todos ou nenhum. Cada item: { id, blob }.
export async function salvarAudios(itens) {
  const db = await abrir();
  await new Promise((ok, erro) => {
    const t = db.transaction('audios', 'readwrite');
    for (const i of itens) t.objectStore('audios').put(i);
    t.oncomplete = ok;
    t.onerror = t.onabort = () => erro(t.error);
  });
  // Pede ao navegador para não apagar os dados quando faltar espaço.
  navigator.storage?.persist?.().catch(() => {});
}
