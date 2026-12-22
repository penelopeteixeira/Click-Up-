// Onde as tarefas ficam guardadas. As duas opções têm as mesmas funções:
// bancoLocal (modo de teste, só neste navegador) e bancoSupabase (login Google + SQL).

function bancoLocal() {
  const CHAVE = 'click-upe';
  const vazio = { tarefas: [], historico: [], visualizacoes: [] };
  const ler = () => JSON.parse(localStorage.getItem(CHAVE)) || structuredClone(vazio);
  const gravar = (dados) => localStorage.setItem(CHAVE, JSON.stringify(dados));
  const alterar = (funcao) => {
    const dados = ler();
    const resultado = funcao(dados);
    gravar(dados);
    return resultado;
  };

  return {
    async carregar(dia) {
      const { tarefas, historico, visualizacoes } = ler();
      return {
        tarefas: tarefas.filter((t) => t.status !== 'feito'),
        feitas: historico.filter((h) => h.dia === dia && h.resultado === 'feita'),
        visualizacoes: visualizacoes.sort((a, b) => a.ordem - b.ordem),
      };
    },
    async criarTarefa(tarefa) {
      alterar((d) => d.tarefas.push(tarefa));
    },
    async alterarTarefa(id, mudancas) {
      alterar((d) => Object.assign(d.tarefas.find((t) => t.id === id) || {}, mudancas));
    },
    async excluirTarefa(id) {
      alterar((d) => { d.tarefas = d.tarefas.filter((t) => t.id !== id); });
    },
    async registrar(tarefa, proxima, resultado, dia) {
      return alterar((d) => {
        const t = d.tarefas.find((x) => x.id === tarefa.id);
        if (!t || t.status === 'feito' || t.data !== tarefa.data) return null;
        const registro = {
          id: crypto.randomUUID(), tarefa_id: t.id, titulo: t.titulo, status: t.status,
          resultado, data_prevista: t.data, dia, registrado_em: new Date().toISOString(),
        };
        if (proxima) t.data = proxima;
        else Object.assign(t, { status: 'feito', concluida_em: registro.registrado_em });
        d.historico.push(registro);
        return registro.id;
      });
    },
    async desfazer(id) {
      return alterar((d) => {
        const h = d.historico.find((x) => x.id === id);
        if (!h) return false;
        d.historico = d.historico.filter((x) => x.id !== id);
        const t = d.tarefas.find((x) => x.id === h.tarefa_id);
        if (t) {
          if (t.status === 'feito') t.status = h.status;
          t.data = h.data_prevista;
          t.concluida_em = null;
        }
        return true;
      });
    },
    async criarVisualizacoes(lista) {
      alterar((d) => d.visualizacoes.push(...lista));
    },
    async alterarVisualizacao(id, mudancas) {
      alterar((d) => Object.assign(d.visualizacoes.find((v) => v.id === id) || {}, mudancas));
    },
    async excluirVisualizacao(id) {
      alterar((d) => { d.visualizacoes = d.visualizacoes.filter((v) => v.id !== id); });
    },
    // Avisa quando outra aba deste navegador muda alguma coisa.
    ouvirMudancas(aoMudar) {
      const ouvinte = (e) => { if (e.key === CHAVE) aoMudar(); };
      window.addEventListener('storage', ouvinte);
      return () => window.removeEventListener('storage', ouvinte);
    },
  };
}

function bancoSupabase(cliente) {
  const conferir = ({ data, error }) => {
    if (error) throw error;
    return data;
  };

  // O Supabase devolve no máximo 1000 linhas por consulta.
  async function buscarTarefas() {
    const POR_PAGINA = 1000;
    const todas = [];
    for (let inicio = 0; ; inicio += POR_PAGINA) {
      const pagina = conferir(await cliente.from('tarefas')
        .select('id, titulo, descricao, status, prioridade, etiquetas, data, recorrencia, ordem, criada_em')
        .neq('status', 'feito')
        .order('ordem').order('id')
        .range(inicio, inicio + POR_PAGINA - 1));
      todas.push(...pagina);
      if (pagina.length < POR_PAGINA) return todas;
    }
  }

  return {
    async carregar(dia) {
      const [tarefas, feitas, visualizacoes] = await Promise.all([
        buscarTarefas(),
        cliente.from('historico').select('*').eq('dia', dia).eq('resultado', 'feita').order('registrado_em').then(conferir),
        cliente.from('visualizacoes').select('id, nome, tipo, filtros, ordem').order('ordem').then(conferir),
      ]);
      return { tarefas, feitas, visualizacoes };
    },
    async criarTarefa(tarefa) {
      conferir(await cliente.from('tarefas').insert(tarefa));
    },
    async alterarTarefa(id, mudancas) {
      conferir(await cliente.from('tarefas').update(mudancas).eq('id', id));
    },
    async excluirTarefa(id) {
      conferir(await cliente.from('tarefas').delete().eq('id', id));
    },
    async registrar(tarefa, proxima, resultado, dia) {
      return conferir(await cliente.rpc('registrar_ocorrencia', {
        p_tarefa: tarefa.id, p_data_prevista: tarefa.data, p_proxima: proxima,
        p_resultado: resultado, p_dia: dia,
      }));
    },
    async desfazer(id) {
      return conferir(await cliente.rpc('desfazer_conclusao', { p_historico: id }));
    },
    // Dois aparelhos podem entrar pela primeira vez juntos, então nome repetido é ignorado.
    async criarVisualizacoes(lista) {
      conferir(await cliente.from('visualizacoes')
        .upsert(lista, { onConflict: 'user_id,nome', ignoreDuplicates: true }));
    },
    async alterarVisualizacao(id, mudancas) {
      conferir(await cliente.from('visualizacoes').update(mudancas).eq('id', id));
    },
    async excluirVisualizacao(id) {
      conferir(await cliente.from('visualizacoes').delete().eq('id', id));
    },
    ouvirMudancas(aoMudar) {
      const canal = cliente.channel('mudancas');
      for (const table of ['tarefas', 'historico', 'visualizacoes']) {
        canal.on('postgres_changes', { event: '*', schema: 'public', table }, aoMudar);
      }
      canal.subscribe();
      return () => cliente.removeChannel(canal);
    },
  };
}
