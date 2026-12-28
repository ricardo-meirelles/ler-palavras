// Roda no motor de áudio do navegador: entrega o som do microfone sem compressão.
class CapturaPCM extends AudioWorkletProcessor {
  process(entradas) {
    const canal = entradas[0]?.[0];
    if (canal?.length) this.port.postMessage(canal.slice());
    return true;
  }
}
registerProcessor('captura-pcm', CapturaPCM);
