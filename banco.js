// Gravações guardadas só neste aparelho (IndexedDB).
let abertura;
function abrir() {
  return abertura ??= new Promise((ok, erro) => {
    const p = indexedDB.open('ler-palavras', 1);
    p.onupgradeneeded = () => p.result.createObjectStore('audios', { keyPath: 'id' });
    p.onsuccess = () => {
      p.result.onclose = () => { abertura = undefined; }; // o iPhone pode fechar o banco sozinho
      ok(p.result);
    };
    p.onerror = () => { abertura = undefined; erro(p.error); };
  });
}

// Cada item guardado é { id, tipo, dados }. Os mais antigos são { id, blob }.
export async function lerAudios() {
  const db = await abrir();
  return new Promise((ok, erro) => {
    const p = db.transaction('audios').objectStore('audios').getAll();
    p.onsuccess = () => ok(p.result.map(a => ({ id: a.id, blob: a.blob ?? new Blob([a.dados], { type: a.tipo }) })));
    p.onerror = () => erro(p.error);
  });
}

// Salva todos ou nenhum. Cada item: { id, blob }.
export async function salvarAudios(itens) {
  // Bytes em vez de Blob: o Safari já teve falhas ao guardar Blob.
  const linhas = await Promise.all(itens.map(async i => ({ id: i.id, tipo: i.blob.type, dados: await i.blob.arrayBuffer() })));
  const db = await abrir();
  await new Promise((ok, erro) => {
    const t = db.transaction('audios', 'readwrite');
    for (const l of linhas) t.objectStore('audios').put(l);
    t.oncomplete = ok;
    t.onerror = t.onabort = () => erro(t.error);
  });
  // Pede ao navegador para não apagar os dados quando faltar espaço.
  navigator.storage?.persist?.().catch(() => {});
}
