// A comemoração de cada tarefa concluída.
// Aparece mesmo com "remover animações" ou economia de bateria no celular: a festa é parte do site.
const Festa = (() => {
  const FRASES = [
    'Feito! 🎉',
    'Olha só, saiu do papel! ✨',
    'Mais uma conquista no caminho 🌱',
    'Curiosidade 1, chicote 0 😌',
    'Isso merece uma dancinha 💃',
    'Uma coisa a menos na cabeça 🧠',
    'Que delícia riscar isso da lista 💜',
  ];
  const CORES = ['#ff6b1a', '#c800e0', '#3f8cff', '#1fbf6b', '#ffc53d', '#ff5c9a'];
  const sortear = (lista) => lista[Math.floor(Math.random() * lista.length)];
  const base = { colors: CORES, zIndex: 9999 };

  const explosao = (origin) => {
    confetti({ ...base, origin, particleCount: 90, spread: 80, startVelocity: 38 });
  };
  const canhoes = () => {
    for (const lado of [0, 1]) {
      confetti({ ...base, particleCount: 70, angle: lado ? 120 : 60, spread: 60, startVelocity: 55, origin: { x: lado, y: 0.8 } });
    }
  };
  const estrelas = (origin) => {
    confetti({ ...base, origin, particleCount: 45, spread: 360, startVelocity: 25, gravity: 0.6, shapes: ['star'], scalar: 1.3 });
    explosao(origin);
  };
  const emojis = (origin) => {
    const shapes = ['🎉', '💜', '✨', '🌱'].map((text) => confetti.shapeFromText({ text, scalar: 2 }));
    confetti({ ...base, origin, shapes, scalar: 2, particleCount: 28, spread: 100, startVelocity: 35 });
    explosao(origin);
  };

  // Recebe o elemento que foi concluído para a festa sair dele. Devolve a frase sorteada.
  function comemorar(elemento) {
    const r = elemento?.isConnected ? elemento.getBoundingClientRect() : null;
    const limitar = (n) => Math.min(0.95, Math.max(0.05, n));
    const origem = r
      ? { x: limitar((r.left + r.width / 2) / innerWidth), y: limitar((r.top + r.height / 2) / innerHeight) }
      : { x: 0.5, y: 0.6 };
    try {
      sortear([explosao, canhoes, estrelas, emojis])(origem);
      navigator.vibrate?.(40);
    } catch (erro) {
      console.warn('A festa falhou, mas a tarefa é concluída do mesmo jeito.', erro);
    }
    return sortear(FRASES);
  }

  return { comemorar };
})();
