// A tela: junta as regras, os dados e a festa.
(() => {
  const { STATUS, PRIORIDADES, DIAS, OPCOES_DE_DATA } = Regras;
  const $ = (seletor) => document.querySelector(seletor);
  const telaPequena = matchMedia('(max-width: 700px)');
  const hoje = () => Regras.hoje(new Date(), CONFIG.horaDaVirada);

  // Cria um elemento. Textos entram sempre como texto, nunca como HTML.
  function el(tag, atributos = {}, ...filhos) {
    const no = document.createElement(tag);
    for (const [nome, valor] of Object.entries(atributos)) {
      if (nome.startsWith('on')) no.addEventListener(nome.slice(2), valor);
      else if (nome in no && nome !== 'list') no[nome] = valor;
      else if (valor !== null && valor !== false) no.setAttribute(nome, valor === true ? '' : valor);
    }
    no.append(...filhos.filter((f) => f !== null && f !== undefined && f !== false));
    return no;
  }

  let banco = null;
  let pararDeOuvir = null;
  let conta = null;
  const estado = {
    tarefas: [], feitas: [], visualizacoes: [],
    abaAtual: localStorage.getItem('click-upe-aba'),
    busca: '',
    novaEm: null,  // status com o campo de tarefa rápida aberto no topo da coluna
    rascunhos: {}, // texto que ainda não virou tarefa, por campo: 'backlog-topo', 'backlog-fim'...
    dia: null,
  };

  // ---------- Recados ----------

  let relogioDoRecado;
  function avisar(texto, acao) {
    clearTimeout(relogioDoRecado);
    const recado = $('#recado');
    recado.replaceChildren(texto, acao
      ? el('button', { type: 'button', textContent: acao.nome, onclick: () => { recado.hidden = true; acao.fazer(); } })
      : '');
    recado.hidden = false;
    relogioDoRecado = setTimeout(() => { recado.hidden = true; }, acao ? 7000 : 4500);
  }

  // ---------- Carregar e salvar ----------

  let gravando = 0;
  let gravacoes = 0;
  let arrastando = false;
  let recarregarDepois = false;

  // Mostra a mudança na hora e grava em seguida. Se a gravação falhar, volta ao que está no banco.
  // O que roda sozinho ao carregar passa `recarregarSeFalhar: false`, para não ficar tentando sem parar.
  async function gravar(funcao, { recarregarSeFalhar = true } = {}) {
    gravando++;
    gravacoes++;
    try {
      return { ok: true, valor: await funcao() };
    } catch (erro) {
      console.error(erro);
      recarregarDepois ||= recarregarSeFalhar;
      avisar(erro.code === '23505'
        ? 'Já existe uma visualização com esse nome.'
        : 'Não consegui salvar. Confira a internet e tente de novo.');
      return { ok: false };
    } finally {
      gravando--;
      if (!gravando && recarregarDepois) recarregar();
    }
  }

  async function recarregar() {
    if (!banco) return;
    if (gravando || arrastando) { recarregarDepois = true; return; }
    recarregarDepois = false;
    const bancoUsado = banco;
    const antes = gravacoes;
    const dia = hoje();
    let dados;
    try {
      dados = await banco.carregar(dia);
    } catch (erro) {
      console.error(erro);
      avisar('Sem conexão com o banco. O que você acabou de mudar pode não ter sido salvo.', { nome: 'Tentar de novo', fazer: recarregar });
      return;
    }
    if (banco !== bancoUsado) return;
    // Algo foi gravado enquanto a resposta vinha: ela pode estar velha.
    if (antes !== gravacoes || arrastando) { recarregarDepois = true; if (!gravando && !arrastando) recarregar(); return; }

    if (!dados.visualizacoes.length) {
      const novas = Regras.VISUALIZACOES_INICIAIS.map((v) => ({ id: crypto.randomUUID(), ...v }));
      const { ok } = await gravar(() => banco.criarVisualizacoes(novas), { recarregarSeFalhar: false });
      if (ok) recarregar();
      return;
    }
    Object.assign(estado, dados, { dia });
    desenhar();
    await virarODia(dia);
  }

  let relogioDeMudancas;
  const aoMudarEmOutroLugar = () => {
    clearTimeout(relogioDeMudancas);
    relogioDeMudancas = setTimeout(recarregar, 700);
  };

  // Rotina que ficou para trás fecha sem festa e vai para a próxima data.
  async function virarODia(dia) {
    const atrasadas = estado.tarefas.filter((t) => Regras.passouDoDia(t, dia));
    if (!atrasadas.length) return;
    const { ok } = await gravar(() => Promise.all(atrasadas.map((t) =>
      banco.registrar(t, Regras.proximaAoPassar(t, dia), 'passou', t.data))), { recarregarSeFalhar: false });
    if (ok) recarregar();
  }

  // ---------- Ações nas tarefas ----------

  const tarefaPorId = (id) => estado.tarefas.find((t) => t.id === id);
  const doStatus = (status) => estado.tarefas.filter((t) => t.status === status).sort((a, b) => a.ordem - b.ordem);
  const ordemNoFim = (status) => (doStatus(status).at(-1)?.ordem ?? 0) + 1;
  const ordemNoComeco = (status) => (doStatus(status)[0]?.ordem ?? 2) - 1;

  async function criar(campos) {
    const tarefa = {
      id: crypto.randomUUID(), descricao: '', prioridade: null, etiquetas: [], data: null, recorrencia: null,
      ordem: ordemNoFim(campos.status), criada_em: new Date().toISOString(), ...campos,
    };
    Object.assign(tarefa, Regras.ajustarParaStatus(tarefa, tarefa.status, hoje()));
    estado.tarefas.push(tarefa);
    desenhar();
    if (!aparece(tarefa)) {
      avisar(`Tarefa criada em ${nomeDoStatus(tarefa.status)}, mas os filtros desta aba estão escondendo ela.`);
    }
    const { ok } = await gravar(() => banco.criarTarefa(tarefa));
    return ok ? tarefa : null;
  }

  async function alterar(tarefa, mudancas) {
    if (!Object.keys(mudancas).length) return { ok: true };
    Object.assign(tarefa, mudancas);
    desenhar();
    return gravar(() => banco.alterarTarefa(tarefa.id, mudancas));
  }

  async function mover(tarefa, status, ordem) {
    const mudouDeStatus = tarefa.status !== status;
    const ritmoAntes = JSON.stringify(tarefa.recorrencia);
    const mudancas = { ordem, ...(mudouDeStatus && { status, ...Regras.ajustarParaStatus(tarefa, status, hoje()) }) };
    await alterar(tarefa, mudancas);
    // Entrou em Scheduled com um ritmo que eu escolhi: abre para a pessoa ajustar.
    if (mudouDeStatus && status === 'programada' && JSON.stringify(tarefa.recorrencia) !== ritmoAntes) {
      ajustarFrequencia(tarefa.id);
    }
  }

  function ajustarFrequencia(id) {
    const tarefa = tarefaPorId(id);
    if (tarefa) abrirEditor(tarefa);
  }

  const concluindo = new Set();
  async function concluir(tarefa, elemento) {
    if (concluindo.has(tarefa.id)) return;
    concluindo.add(tarefa.id);
    const dia = hoje();
    const proxima = Regras.ehRotina(tarefa.status) ? Regras.proximaAoConcluir(tarefa, dia) : null;
    const cartao = elemento?.closest('.cartao');
    const frase = Festa.comemorar(cartao || elemento);
    cartao?.classList.add('saindo');

    const [{ ok, valor: registro }] = await Promise.all([
      gravar(() => banco.registrar(tarefa, proxima, 'feita', dia)),
      new Promise((pronto) => setTimeout(pronto, 550)),
    ]);
    concluindo.delete(tarefa.id);
    if (ok && registro) {
      // Já mostra o resultado, sem esperar o banco responder de novo.
      const atual = tarefaPorId(tarefa.id);
      if (atual && proxima) atual.data = proxima;
      else estado.tarefas = estado.tarefas.filter((t) => t.id !== tarefa.id);
      if (!estado.feitas.some((h) => h.id === registro)) {
        estado.feitas.push({ id: registro, tarefa_id: tarefa.id, titulo: tarefa.titulo });
      }
      const volta = proxima ? ` Volta ${Regras.nomeDaData(proxima, dia)}.` : '';
      avisar(frase + volta, { nome: 'Desfazer', fazer: () => desfazer(registro) });
    } else if (ok) {
      avisar('Essa tarefa já tinha mudado em outro aparelho. Atualizei a tela.');
    }
    desenhar();
    recarregar();
    if (ok && registro) seguirSeAcabou(tarefa.status);
  }

  async function desfazer(registro) {
    await gravar(() => banco.desfazer(registro));
    recarregar();
  }

  async function excluir(tarefa) {
    estado.tarefas = estado.tarefas.filter((t) => t !== tarefa);
    desenhar();
    await gravar(() => banco.excluirTarefa(tarefa.id));
  }

  // ---------- Visualizações ----------

  const visualizacao = () =>
    estado.visualizacoes.find((v) => v.id === estado.abaAtual) || estado.visualizacoes[0];

  // O formato é lembrado por aparelho. No celular começa em quadro, com um status ao lado do outro.
  const chaveDoFormato = () => `click-upe-formato-${visualizacao().id}`;
  const formato = () =>
    localStorage.getItem(chaveDoFormato()) || (telaPequena.matches ? 'quadro' : visualizacao().tipo);

  const aparece = (t) =>
    Regras.passaNoFiltro(t, visualizacao().filtros, hoje()) &&
    Regras.semAcento(`${t.titulo} ${t.descricao} ${t.etiquetas.join(' ')}`).includes(Regras.semAcento(estado.busca));

  const nomeDoStatus = (id) => STATUS.find((s) => s.id === id)?.nome || id;

  function novaVisualizacao() {
    pedirNome('Nova visualização', '', 'Criar', async (nome) => {
      const nova = {
        id: crypto.randomUUID(), nome, tipo: 'quadro',
        ordem: Math.max(0, ...estado.visualizacoes.map((v) => v.ordem)) + 1,
        filtros: { juncao: 'e', grupos: [] },
      };
      estado.visualizacoes.push(nova);
      abrirAba(nova.id);
      $('#painel-filtros').hidden = false; // o próximo passo costuma ser filtrar
      desenhar();
      await gravar(() => banco.criarVisualizacoes([nova]));
    });
  }

  function renomearVisualizacao(id) {
    const { nome: atual } = estado.visualizacoes.find((v) => v.id === id);
    pedirNome('Renomear visualização', atual, 'Salvar', (nome) => {
      const v = estado.visualizacoes.find((x) => x.id === id); // pode ter recarregado enquanto a janela estava aberta
      if (!v || nome === v.nome) return;
      v.nome = nome;
      desenharAbas();
      gravar(() => banco.alterarVisualizacao(id, { nome }));
    }, id);
  }

  function excluirVisualizacao(id) {
    estado.visualizacoes = estado.visualizacoes.filter((v) => v.id !== id);
    desenhar();
    gravar(() => banco.excluirVisualizacao(id));
  }

  // Janela com um campo só, para criar e para renomear.
  function pedirNome(titulo, valor, acao, fazer, id = null) {
    const janela = $('#janela-nome');
    const campo = janela.querySelector('input');
    const conferir = () => {
      const nome = campo.value.trim();
      const repetido = estado.visualizacoes.some((v) => v.id !== id && v.nome === nome);
      campo.setCustomValidity(!nome ? 'Escreva um nome.' : repetido ? 'Já existe uma visualização com esse nome.' : '');
    };
    janela.querySelector('h2').textContent = titulo;
    janela.querySelector('.principal').textContent = acao;
    campo.value = valor;
    campo.oninput = conferir;
    conferir();
    janela.querySelector('form').onsubmit = () => fazer(campo.value.trim());
    janela.querySelector('.cancelar').onclick = () => janela.close();
    janela.showModal();
    campo.select();
  }

  // Renomear e excluir, a partir do botão ⋯ ao lado do nome.
  function abrirMenuDaView(id, botao) {
    const r = botao.getBoundingClientRect();
    const menu = $('#menu-da-view');
    const { nome } = estado.visualizacoes.find((v) => v.id === id);
    const excluir = estado.visualizacoes.length > 1 && botaoComConfirmacao('Excluir', () => { menu.hidePopover(); excluirVisualizacao(id); });
    menu.replaceChildren(...[
      el('p', { textContent: nome }),
      el('button', { type: 'button', textContent: 'Renomear', onclick: () => { menu.hidePopover(); renomearVisualizacao(id); } }),
      excluir,
    ].filter(Boolean));
    menu.showPopover();
    const embaixo = r.bottom + 6 + menu.offsetHeight <= innerHeight - 8;
    menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${embaixo ? r.bottom + 6 : r.top - menu.offsetHeight - 6}px`;
  }

  function abrirAba(id) {
    estado.abaAtual = id;
    localStorage.setItem('click-upe-aba', id);
    desenhar();
  }

  function mudarFiltros(funcao) {
    const v = visualizacao();
    funcao(v.filtros);
    desenhar();
    gravar(() => banco.alterarVisualizacao(v.id, { filtros: v.filtros }));
  }

  // ---------- Desenho ----------

  function desenhar() {
    if (!estado.visualizacoes.length || arrastando) return;
    desenharAbas();
    desenharFerramentas();
    desenharFiltros();
    desenharGrupos();
  }

  let abaMostrada = '';

  function desenharAbas() {
    const abas = $('#abas');
    const rolagem = abas.scrollLeft;
    const atual = visualizacao();
    const botaoDaView = (v, aoEscolher) => el('button', {
      type: 'button', textContent: v.nome, title: v.nome, 'aria-current': v === atual && 'page', onclick: aoEscolher,
    });
    const botaoDeOpcoes = (v) => el('button', {
      type: 'button', className: 'opcoes-da-view', textContent: '⋯', title: 'Renomear ou excluir', 'aria-label': `Opções de ${v.nome}`,
      onclick: (e) => abrirMenuDaView(v.id, e.currentTarget),
    });
    const botaoDeNova = (rotulo, aoEscolher) => el('button', {
      type: 'button', className: 'nova-aba', textContent: rotulo, title: 'Nova visualização', 'aria-label': 'Nova visualização', onclick: aoEscolher,
    });

    // No computador, só a aba aberta mostra as opções.
    abas.replaceChildren(
      ...estado.visualizacoes.map((v) => (v === atual
        ? el('span', { className: 'aba-atual', ondblclick: () => renomearVisualizacao(v.id) }, botaoDaView(v), botaoDeOpcoes(v))
        : botaoDaView(v, () => abrirAba(v.id)))),
      botaoDeNova('+', novaVisualizacao),
    );
    // No celular, as mesmas ações ficam em um menu que abre a partir da barra de baixo.
    const menu = $('#menu-views');
    menu.replaceChildren(
      ...estado.visualizacoes.map((v) => el('div', {},
        botaoDaView(v, () => { menu.hidePopover(); abrirAba(v.id); }), botaoDeOpcoes(v))),
      botaoDeNova('+ Nova visualização', () => { menu.hidePopover(); novaVisualizacao(); }),
    );
    $('#botao-views span').textContent = atual.nome;
    $('#botao-views').setAttribute('aria-label', `Visualização: ${atual.nome}`);
    abas.scrollLeft = rolagem;
    // Só ao trocar ou renomear a aba, para não desfazer a rolagem de quem está procurando outra.
    const aberta = `${visualizacao().id} ${visualizacao().nome}`;
    if (aberta !== abaMostrada && abas.clientWidth) {
      abaMostrada = aberta;
      abas.querySelector('.aba-atual').scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    marcarAbasEscondidas();
  }

  // As pontas da faixa esmaecem quando há mais abas para aquele lado.
  function marcarAbasEscondidas() {
    const abas = $('#abas');
    abas.classList.toggle('mais-antes', abas.scrollLeft > 1);
    abas.classList.toggle('mais-depois', abas.scrollLeft + abas.clientWidth < abas.scrollWidth - 1);
  }

  $('#abas').addEventListener('scroll', marcarAbasEscondidas, { passive: true });
  window.addEventListener('resize', marcarAbasEscondidas);
  // A roda comum do mouse só rola na vertical; sobre as abas, ela anda para os lados.
  $('#abas').addEventListener('wheel', (e) => {
    const abas = e.currentTarget;
    if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || abas.scrollWidth <= abas.clientWidth) return;
    e.preventDefault();
    abas.scrollLeft += e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
  }, { passive: false });

  function desenharFerramentas() {
    const quadro = formato() === 'quadro';
    const nomear = (botao, nome) => { botao.title = nome; botao.setAttribute('aria-label', nome); };
    const formatoAoClicar = quadro ? 'lista' : 'quadro';
    nomear($('#botao-formato'), `Ver como ${formatoAoClicar}`);
    $('#botao-formato').dataset.para = formatoAoClicar;
    $('#botao-formato span').textContent = quadro ? 'Lista' : 'Quadro';
    const n = Regras.contarRegras(visualizacao().filtros);
    nomear($('#botao-filtros'), n === 1 ? '1 filtro' : `${n || 'Sem'} filtros`);
    $('#botao-filtros b').textContent = n || '';
    $('#botao-filtros span').textContent = n === 1 ? 'filtro' : 'filtros';
    $('#botao-filtros').setAttribute('aria-expanded', String(!$('#painel-filtros').hidden));
  }

  const etiquetasConhecidas = () => {
    const todas = new Set(estado.tarefas.flatMap((t) => t.etiquetas));
    for (const v of estado.visualizacoes) {
      for (const r of v.filtros.grupos.flatMap((g) => g.regras)) {
        if (r.campo === 'etiquetas') r.valor.forEach((e) => todas.add(e));
      }
    }
    return [...todas].sort((a, b) => a.localeCompare(b));
  };

  const CAMPOS = {
    data: { nome: 'Data', opcoes: () => OPCOES_DE_DATA },
    status: { nome: 'Status', plural: 'status', opcoes: () => STATUS, marca: (o) => el('i', { className: 'amostra', style: `background: ${o.cor}` }) },
    etiquetas: { nome: 'Etiquetas', opcoes: () => etiquetasConhecidas().map((e) => ({ id: e, nome: e })) },
    prioridade: {
      nome: 'Prioridade', plural: 'prioridades', opcoes: () => [...PRIORIDADES, { id: 'nenhuma', nome: 'Sem prioridade', cor: '#777' }],
      marca: (o) => el('i', { style: `color: ${o.cor}`, textContent: '⚑' }),
    },
    titulo: { nome: 'Título' },
  };

  const seletor = (rotulo, valor, opcoes, aoMudar) => el('select', {
    'aria-label': rotulo, onchange: (e) => aoMudar(e.target.value),
  }, ...opcoes.map(([id, nome]) => el('option', { value: id, textContent: nome, selected: id === valor })));

  // A coluna da esquerda, como em uma frase: "Onde", depois um E/OU que se escolhe uma vez e vale para os seguintes.
  function desenharJuncao(posicao, rotulo, valor, aoMudar) {
    if (posicao === 0) return el('span', { className: 'juncao onde', textContent: 'Onde' });
    if (posicao > 1) return el('span', { className: 'juncao', textContent: valor === 'ou' ? 'OU' : 'E' });
    return el('span', { className: 'juncao' }, seletor(rotulo, valor, [['e', 'E'], ['ou', 'OU']], aoMudar));
  }

  // O que já foi escolhido, resumido para caber no botão.
  function resumirValor(regra) {
    const campo = CAMPOS[regra.campo];
    const escolhidas = campo.opcoes().filter((o) => regra.valor.includes(o.id));
    if (!escolhidas.length) return [el('span', { className: 'vazio', textContent: 'Selecionar…' })];
    if (regra.campo === 'data') return [escolhidas.map((o) => o.nome).join(', ')];
    if (regra.campo === 'etiquetas') {
      const resto = escolhidas.length - 2;
      return [
        ...escolhidas.slice(0, 2).map((o) => el('span', { className: 'etiqueta', textContent: o.nome })),
        resto > 0 && `+${resto}`,
      ].filter(Boolean);
    }
    if (escolhidas.length > 2) return [...escolhidas.map(campo.marca), `${escolhidas.length} ${campo.plural}`];
    return escolhidas.map((o) => el('span', { className: 'escolhida' }, campo.marca(o), o.nome));
  }

  function desenharFiltros() {
    const painel = $('#painel-filtros');
    if (painel.hidden) return painel.replaceChildren();
    // Não apaga um texto que está sendo digitado.
    if (painel.contains(document.activeElement) && document.activeElement.matches('input')) return;

    const v = visualizacao();
    const { filtros } = v;
    const rolagem = painel.scrollTop;

    const desenharRegra = (grupo, regra, g, r) => {
      const ehTexto = regra.campo === 'titulo';
      const nomes = ehTexto ? '' : CAMPOS[regra.campo].opcoes().filter((o) => regra.valor.includes(o.id)).map((o) => o.nome).join(', ');
      return el('div', { className: 'regra' },
        grupo.regras.length > 1 && desenharJuncao(r, 'Dentro do grupo', grupo.juncao,
          (valor) => mudarFiltros(() => { grupo.juncao = valor; })),
        seletor('Campo', regra.campo, Object.entries(CAMPOS).map(([id, c]) => [id, c.nome]),
          (valor) => mudarFiltros(() => Object.assign(regra, { campo: valor, valor: [] }))),
        seletor('Condição', regra.op, ehTexto ? [['e', 'contém'], ['nao', 'não contém']] : [['e', 'é'], ['nao', 'não é']],
          (valor) => mudarFiltros(() => { regra.op = valor; })),
        ehTexto
          ? el('input', {
              className: 'valor', 'aria-label': 'Texto', placeholder: 'Digite um texto', value: regra.valor[0] || '',
              onchange: (e) => { const texto = e.target.value.trim(); mudarFiltros(() => { regra.valor = texto ? [texto] : []; }); },
            })
          : el('button', {
              type: 'button', className: 'valor', title: nomes, 'data-regra': `${g}-${r}`,
              'aria-label': `Valores: ${nomes || 'nenhum'}`, 'aria-haspopup': 'true',
              onclick: () => abrirValores(g, r),
            }, el('span', {}, ...resumirValor(regra))),
        el('button', {
          type: 'button', className: 'lixeira', title: 'Remover filtro', 'aria-label': 'Remover filtro',
          onclick: () => mudarFiltros((f) => {
            grupo.regras = grupo.regras.filter((x) => x !== regra);
            f.grupos = f.grupos.filter((x) => x.regras.length);
          }),
        }),
      );
    };

    const regraNova = () => ({ campo: 'status', op: 'e', valor: [] });
    painel.replaceChildren(
      el('div', { className: 'filtros-topo' },
        el('h2', { textContent: 'Filtros' }),
        el('button', { type: 'button', textContent: '✕', 'aria-label': 'Fechar filtros', onclick: fecharFiltros })),
      ...filtros.grupos.map((grupo, g) => el('div', { className: 'linha-de-grupo' },
        filtros.grupos.length > 1 && desenharJuncao(g, 'Entre os grupos', filtros.juncao,
          (valor) => mudarFiltros((f) => { f.juncao = valor; })),
        el('div', { className: 'grupo-filtro' },
          ...grupo.regras.map((regra, r) => desenharRegra(grupo, regra, g, r)),
          el('button', {
            type: 'button', className: 'discreto', textContent: '+ Adicionar filtro agrupado',
            onclick: () => mudarFiltros(() => { grupo.regras.push(regraNova()); }),
          })),
      )),
      filtros.grupos.length ? '' : el('p', { className: 'vazio', textContent: 'Sem filtros: esta visualização mostra todas as tarefas.' }),
      el('div', { className: 'filtros-acoes' },
        el('button', {
          type: 'button', textContent: '+ Adicionar filtro',
          onclick: () => mudarFiltros((f) => { f.grupos.push({ juncao: 'e', regras: [regraNova()] }); }),
        }),
        filtros.grupos.length > 0 && botaoComConfirmacao('Apagar filtros', () => mudarFiltros((f) => { f.grupos = []; }), 'Apagar os filtros?')),
    );
    posicionarFiltros();
    painel.scrollTop = rolagem;
    desenharValores();
  }

  // No computador o painel flutua embaixo do botão. No celular o estilo o prende acima da barra.
  function posicionarFiltros() {
    const painel = $('#painel-filtros');
    if (painel.hidden) return;
    const r = $('#botao-filtros').getBoundingClientRect();
    painel.style.setProperty('--x', `${Math.max(12, Math.min(r.left, innerWidth - painel.offsetWidth - 12))}px`);
    painel.style.setProperty('--y', `${r.bottom + 8}px`);
  }

  function fecharFiltros() {
    const painel = $('#painel-filtros');
    // Sair do campo salva o que foi digitado nele.
    if (painel.contains(document.activeElement)) document.activeElement.blur();
    $('#menu-valores').hidePopover();
    painel.hidden = true;
    desenharFerramentas();
    desenharFiltros();
  }

  // ---------- Menu com os valores de um filtro ----------

  // Guarda a posição, e não a regra: ao recarregar do banco, as regras viram outros objetos.
  let valores = null; // { view, g, r, campo }
  let valoresAoTocar = '';

  const regraDosValores = () => {
    const v = visualizacao();
    const regra = v.id === valores?.view && v.filtros.grupos[valores.g]?.regras[valores.r];
    return regra && regra.campo === valores.campo ? regra : null;
  };

  function abrirValores(g, r) {
    if (valoresAoTocar === `${g}-${r}`) return; // tocar de novo no mesmo botão só fecha
    const v = visualizacao();
    valores = { view: v.id, g, r, campo: v.filtros.grupos[g].regras[r].campo };
    $('#menu-valores').replaceChildren();
    $('#menu-valores').showPopover();
    desenharValores();
  }

  function desenharValores() {
    const menu = $('#menu-valores');
    if (!menu.matches(':popover-open')) return;
    const regra = regraDosValores();
    const botao = regra && $(`#painel-filtros [data-regra="${valores.g}-${valores.r}"]`);
    if (!botao) { menu.hidePopover(); return; }

    const campo = CAMPOS[regra.campo];
    const opcoes = campo.opcoes();
    const caixas = [...menu.querySelectorAll('input')];
    if (caixas.length && caixas.length === opcoes.length && caixas.every((c, i) => c.value === opcoes[i].id)) {
      caixas.forEach((c) => { c.checked = regra.valor.includes(c.value); }); // mantém o foco e a rolagem
    } else {
      menu.replaceChildren(...opcoes.map((o) => el('label', {},
        el('input', {
          type: 'checkbox', value: o.id, checked: regra.valor.includes(o.id),
          onchange: (e) => {
            const atual = regraDosValores();
            if (!atual) return;
            mudarFiltros(() => {
              atual.valor = e.target.checked ? [...atual.valor, o.id] : atual.valor.filter((x) => x !== o.id);
            });
          },
        }),
        campo.marca?.(o), regra.campo === 'etiquetas' ? el('span', { className: 'etiqueta', textContent: o.nome }) : o.nome)),
      opcoes.length ? '' : el('p', { className: 'vazio', textContent: 'Nenhuma etiqueta criada ainda.' }));
    }
    posicionarValores(botao);
  }

  function posicionarValores(botao) {
    const menu = $('#menu-valores');
    const r = botao.getBoundingClientRect();
    menu.style.width = `${Math.max(r.width, 230)}px`;
    menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
    const cabeEmbaixo = r.bottom + 4 + menu.offsetHeight <= innerHeight - 8;
    menu.style.top = `${cabeEmbaixo ? r.bottom + 4 : Math.max(8, r.top - menu.offsetHeight - 4)}px`;
  }

  // Primeiro clique pede confirmação no próprio botão, o segundo executa.
  function botaoComConfirmacao(nome, fazer, pergunta) {
    const botao = el('button', { type: 'button', className: 'perigo', textContent: nome });
    armarConfirmacao(botao, nome, fazer, pergunta);
    return botao;
  }
  function armarConfirmacao(botao, nome, fazer, pergunta = 'Excluir mesmo?') {
    let relogio;
    const desarmar = () => { clearTimeout(relogio); relogio = null; botao.textContent = nome; };
    botao.addEventListener('click', () => {
      if (relogio) { desarmar(); fazer(); return; }
      botao.textContent = pergunta;
      relogio = setTimeout(desarmar, 4000);
    });
  }

  function desenharGrupos() {
    const area = $('#grupos');
    const rolagem = { x: area.scrollLeft, y: area.scrollTop };
    const rolagens = new Map([...area.querySelectorAll('.cartoes')].map((c) => [c.dataset.status, c.scrollTop]));
    const foco = document.activeElement;
    const digitando = foco?.closest?.('.nova-rapida') && {
      campo: foco.dataset.campo, inicio: foco.selectionStart, fim: foco.selectionEnd,
    };
    esconderPrevia();

    area.className = formato();
    const grupos = Regras.statusVisiveis(visualizacao().filtros).map((s) => {
      const tarefas = doStatus(s.id).filter(aparece);
      return montarGrupo(s, tarefas.map(montarCartao), true);
    });
    const feito = { id: 'feito', nome: 'Feito', cor: '#1fbf6b' };
    area.replaceChildren(...grupos, montarGrupo(feito, estado.feitas.map(montarFeita)));

    for (const lista of area.querySelectorAll('.cartoes')) {
      lista.scrollTop = rolagens.get(lista.dataset.status) || 0;
      permitirArrastar(lista);
    }
    area.scrollLeft = rolagem.x;
    area.scrollTop = rolagem.y;
    if (digitando) {
      const campo = campoRapido(digitando.campo);
      campo?.focus({ preventScroll: true });
      campo?.setSelectionRange(digitando.inicio, digitando.fim);
    }
    if (destino) rolarAteDestino(); // o desenho novo interrompe a rolagem, então retoma
  }

  // ---------- Celular: acabou a coluna, vai para a próxima ----------

  let destino = null;
  let relogioDoDestino;
  const colunas = () => [...document.querySelectorAll('#grupos .cartoes')];
  const colunaNaTela = () => colunas().find((c) => {
    const r = c.getBoundingClientRect();
    return r.left < innerWidth / 2 && r.right > innerWidth / 2;
  });

  function seguirSeAcabou(status) {
    if (!telaPequena.matches || formato() !== 'quadro') return;
    // Um respiro para o confete. Se nesse tempo a pessoa saiu da coluna, não mexe na tela.
    setTimeout(() => {
      const atual = colunaNaTela();
      if (editor.open || arrastando || atual?.dataset.status !== status || atual.children.length) return;
      const seguintes = colunas().slice(colunas().indexOf(atual) + 1);
      const proxima = seguintes.find((c) => c.dataset.status !== 'feito' && c.children.length) || seguintes.at(-1);
      destino = proxima.dataset.status;
      rolarAteDestino();
      clearTimeout(relogioDoDestino);
      relogioDoDestino = setTimeout(largarDestino, 1500);
    }, 600);
  }

  function rolarAteDestino() {
    const area = $('#grupos');
    const coluna = colunas().find((c) => c.dataset.status === destino)?.closest('.grupo');
    if (!coluna) return;
    const r = coluna.getBoundingClientRect();
    // scrollTo, e não scrollBy: o relativo para em cada coluna do caminho, mesmo vazia.
    area.scrollTo({ left: area.scrollLeft + r.left + r.width / 2 - innerWidth / 2, behavior: 'smooth' });
  }
  function largarDestino() { destino = null; }

  function montarGrupo(status, cartoes, aceitaNova) {
    const lista = el('div', { className: 'cartoes' }, ...cartoes);
    lista.dataset.status = status.id;
    const grupo = el('section', { className: 'grupo', 'aria-label': status.nome },
      el('div', { className: 'topo' },
        el('h2', {}, status.nome, el('span', { textContent: cartoes.length })),
        aceitaNova && el('button', {
          type: 'button', className: 'mais', textContent: '+', title: 'Nova tarefa aqui', 'aria-label': `Nova tarefa em ${status.nome}`,
          onclick: () => abrirNovaRapida(status.id),
        })),
      aceitaNova && (estado.novaEm === status.id || estado.rascunhos[`${status.id}-topo`]) && montarNovaRapida(status, 'topo'),
      lista,
      // No celular o espaço é das tarefas: lá, só o + do topo.
      aceitaNova && !telaPequena.matches && montarNovaRapida(status, 'fim'));
    grupo.style.setProperty('--cor', status.cor);
    return grupo;
  }

  function montarCartao(t) {
    const prioridade = PRIORIDADES.find((p) => p.id === t.prioridade);
    const cartao = el('article', { className: 'cartao' },
      el('div', { className: 'miolo', onclick: () => abrirEditor(t) },
        el('button', { type: 'button', className: 'titulo', textContent: t.titulo }),
        el('div', { className: 'detalhes' },
          Regras.ehRotina(t.status) && t.data && el('span', { title: Regras.nomeDaRecorrencia(t.recorrencia) },
            `↻ ${Regras.nomeDaData(t.data, hoje())}`),
          prioridade && el('span', { style: `color: ${prioridade.cor}` }, `⚑ ${prioridade.nome}`),
          ...t.etiquetas.map((e) => el('span', { className: 'etiqueta', textContent: e })),
          t.descricao && el('button', {
            type: 'button', className: 'ver-descricao', textContent: '≡', 'aria-label': 'Ver descrição',
            onpointerenter: (e) => { if (e.pointerType === 'mouse') mostrarPrevia(e.currentTarget, t.descricao); },
            onpointerleave: (e) => { if (e.pointerType === 'mouse') esconderPrevia(); },
            onfocus: (e) => { if (e.currentTarget.matches(':focus-visible')) mostrarPrevia(e.currentTarget, t.descricao); },
            onblur: esconderPrevia,
            onclick: (e) => { e.stopPropagation(); mostrarPrevia(e.currentTarget, t.descricao); },
          }),
          el('button', {
            type: 'button', className: 'done', textContent: 'Done ✅', 'aria-label': `Done: ${t.titulo}`,
            onclick: (e) => { e.stopPropagation(); concluir(t, e.currentTarget); },
          }),
        ),
      ),
    );
    cartao.dataset.id = t.id;
    return cartao;
  }

  const montarFeita = (h) => el('article', { className: 'cartao feita' },
    el('span', { className: 'titulo', textContent: h.titulo }),
    el('button', { type: 'button', textContent: 'Desfazer', onclick: () => desfazer(h.id) }));

  const campoRapido = (nome) => $(`.nova-rapida input[data-campo="${nome}"]`);

  function abrirNovaRapida(status) {
    estado.novaEm = status;
    desenharGrupos();
    campoRapido(`${status}-topo`)?.focus();
  }

  // Cada campo cria a tarefa do seu lado: o do topo põe em cima, o do fim põe embaixo.
  function montarNovaRapida(status, lugar) {
    const noTopo = lugar === 'topo';
    const nome = `${status.id}-${lugar}`;
    const campo = el('input', {
      placeholder: noTopo ? 'Título da tarefa' : '+ tarefa', 'aria-label': `Nova tarefa no ${lugar} de ${status.nome}`,
      maxLength: 300, enterKeyHint: 'done', value: estado.rascunhos[nome] || '',
      oninput: (e) => { estado.rascunhos[nome] = e.target.value; },
      onkeydown: (e) => { if (e.key === 'Escape') { delete estado.rascunhos[nome]; e.target.value = ''; e.target.blur(); } },
      // Vazio, o campo do topo se fecha ao sair dele. O desenho da tela também tira o foco, mas o devolve em seguida.
      onblur: () => noTopo && setTimeout(() => {
        if (estado.novaEm !== status.id || estado.rascunhos[nome] || document.activeElement === campoRapido(nome)) return;
        estado.novaEm = null;
        campoRapido(nome)?.form.remove();
      }),
    });
    campo.dataset.campo = nome;
    return el('form', {
      className: `nova-rapida ${lugar}`,
      onsubmit: async (e) => {
        e.preventDefault();
        const titulo = campo.value.trim();
        if (!titulo) return;
        delete estado.rascunhos[nome];
        campo.value = '';
        const ordem = (noTopo ? ordemNoComeco : ordemNoFim)(status.id);
        const tarefa = await criar({ titulo, status: status.id, ordem });
        if (!tarefa) { // não salvou: devolve o texto para tentar de novo
          estado.rascunhos[nome] ||= titulo;
          desenhar();
          return;
        }
        if (status.id === 'programada') ajustarFrequencia(tarefa.id);
      },
    }, campo);
  }

  // ---------- Prévia da descrição ----------

  function mostrarPrevia(botao, texto) {
    const previa = $('#previa');
    previa.textContent = texto;
    previa.hidden = false;
    const r = botao.getBoundingClientRect();
    const esquerda = Math.min(r.left, innerWidth - previa.offsetWidth - 8);
    const cabeEmbaixo = r.bottom + 6 + previa.offsetHeight < innerHeight;
    previa.style.left = `${Math.max(8, esquerda)}px`;
    previa.style.top = `${cabeEmbaixo ? r.bottom + 6 : Math.max(8, r.top - previa.offsetHeight - 6)}px`;
  }
  function esconderPrevia() { $('#previa').hidden = true; }

  // ---------- Arrastar ----------

  function permitirArrastar(lista) {
    const ehFeito = lista.dataset.status === 'feito';
    Sortable.create(lista, {
      group: { name: 'tarefas', pull: !ehFeito, put: true },
      sort: !ehFeito,
      draggable: '.cartao:not(.feita)',
      animation: 150,
      // No celular, segurar o dedo arrasta e deslizar rola a tela.
      delay: 220, delayOnTouchOnly: true, touchStartThreshold: 6,
      scrollSensitivity: 60, bubbleScroll: true,
      onStart: () => { arrastando = true; esconderPrevia(); $('#grupos').classList.add('arrastando'); },
      onEnd: soltar,
    });
  }

  function soltar({ item, from, to, oldIndex, newIndex }) {
    arrastando = false;
    $('#grupos').classList.remove('arrastando');
    const tarefa = tarefaPorId(item.dataset.id);
    const status = to.dataset.status;
    if (!tarefa || (from === to && oldIndex === newIndex)) {
      if (recarregarDepois) recarregar();
      return;
    }
    if (status === 'feito') { concluir(tarefa, item); return; }

    const ordemDe = (cartao) => tarefaPorId(cartao?.dataset.id)?.ordem;
    const antes = ordemDe(item.previousElementSibling);
    const depois = ordemDe(item.nextElementSibling);
    let ordem;
    if (antes === undefined && depois === undefined) ordem = ordemNoFim(status);
    else if (antes === undefined) ordem = depois - 1;
    else if (depois === undefined) ordem = antes + 1;
    else ordem = (antes + depois) / 2;
    if (ordem <= antes || ordem >= depois) ordem = abrirEspaco(status, tarefa, depois);
    mover(tarefa, status, ordem);
  }

  // Duas vizinhas com a mesma posição: numera a coluna de novo e devolve a vaga antes de `depois`.
  function abrirEspaco(status, tarefa, depois) {
    const outras = doStatus(status).filter((t) => t !== tarefa);
    const vaga = outras.findIndex((t) => t.ordem === depois) + 1;
    const mudadas = outras.map((t, i) => [t, i < vaga ? i + 1 : i + 2]);
    for (const [t, ordem] of mudadas) t.ordem = ordem;
    gravar(() => Promise.all(mudadas.map(([t, ordem]) => banco.alterarTarefa(t.id, { ordem }))));
    return vaga + 1;
  }

  // ---------- Editor ----------

  const editor = $('#editor');
  const form = editor.querySelector('form');
  const campos = form.elements;
  let editando = null; // tarefa aberta, ou null quando é nova

  campos.status.append(...STATUS.map((s) => el('option', { value: s.id, textContent: s.nome })));
  campos.prioridade.append(el('option', { value: '', textContent: 'Sem prioridade' }),
    ...PRIORIDADES.map((p) => el('option', { value: p.id, textContent: p.nome })));
  $('#dias-da-semana').append(...[1, 2, 3, 4, 5, 6, 0].map((d) =>
    el('label', {}, el('input', { type: 'checkbox', name: 'dias', value: String(d) }), DIAS[d])));

  function mostrarRotina(tarefa, status) {
    const { data, recorrencia } = { data: null, recorrencia: null, ...Regras.ajustarParaStatus(tarefa, status, hoje()) };
    const ehRotina = Boolean(recorrencia);
    $('#campos-rotina').hidden = !ehRotina;
    $('#campos-rotina').disabled = !ehRotina;
    campos.data.required = ehRotina;
    campos.intervalo.required = ehRotina;
    if (!ehRotina) return;
    campos.data.min = data < hoje() ? data : hoje(); // mensal em atraso pode ser editada
    campos.data.value = data;
    campos.intervalo.value = recorrencia.intervalo;
    campos.tipo.value = recorrencia.tipo;
    for (const caixa of campos.dias) caixa.checked = (recorrencia.dias || [Regras.diaDaSemana(data)]).includes(Number(caixa.value));
    mostrarMensal(recorrencia);
    mostrarDias();
  }
  function mostrarDias() {
    $('#dias-da-semana').hidden = campos.tipo.value !== 'semanas';
    $('#campo-mensal').hidden = campos.tipo.value !== 'meses';
  }

  // As opções dependem da data escolhida: dia 13 pode ser "no dia 13" ou "na 2ª quarta".
  function mostrarMensal(recorrencia) {
    if (!campos.data.value) return;
    const opcoes = Regras.opcoesMensais(campos.data.value);
    let escolhida = 0;
    if (recorrencia?.tipo === 'meses') {
      const { dia, semana, diaSemana } = recorrencia;
      const atual = semana ? { semana, diaSemana } : { dia };
      escolhida = opcoes.findIndex((o) => igual(o, atual));
      if (escolhida < 0) { opcoes.unshift(atual); escolhida = 0; } // ex.: dia 30 em fevereiro
    }
    campos.mensal.replaceChildren(...opcoes.map((o) =>
      el('option', { value: JSON.stringify(o), textContent: Regras.nomeDaOpcaoMensal(o) })));
    campos.mensal.selectedIndex = escolhida;
  }

  const lerEtiquetas = () =>
    [...new Set(campos.etiquetas.value.split(',').map((e) => e.trim()).filter(Boolean))];

  function sugerirEtiquetas() {
    const usadas = lerEtiquetas();
    $('#sugestoes-etiquetas').replaceChildren(...etiquetasConhecidas().filter((e) => !usadas.includes(e)).map((e) =>
      el('button', {
        type: 'button', textContent: `+ ${e}`,
        onclick: () => { campos.etiquetas.value = [...lerEtiquetas(), e].join(', '); sugerirEtiquetas(); },
      })));
  }

  function abrirEditor(tarefa) {
    if (editor.open) return;
    editando = tarefa || null;
    const t = tarefa || { titulo: '', descricao: '', status: 'backlog', prioridade: null, etiquetas: [] };
    campos.titulo.value = t.titulo;
    campos.status.value = t.status;
    campos.prioridade.value = t.prioridade || '';
    campos.etiquetas.value = t.etiquetas.join(', ');
    campos.descricao.value = t.descricao;
    mostrarRotina(t, t.status);
    sugerirEtiquetas();
    $('#editor-excluir').hidden = !tarefa;
    $('#editor-concluir').hidden = !tarefa;
    editor.showModal();
    if (!tarefa) campos.titulo.focus();
  }

  function lerEditor() {
    const status = campos.status.value;
    const lido = {
      titulo: campos.titulo.value.trim(),
      descricao: campos.descricao.value.trim(),
      status,
      prioridade: campos.prioridade.value || null,
      etiquetas: lerEtiquetas(),
    };
    if (!Regras.ehRotina(status)) return lido;

    let data = campos.data.value;
    const recorrencia = { tipo: campos.tipo.value, intervalo: Number(campos.intervalo.value) };
    if (recorrencia.tipo === 'semanas') {
      const dias = [...campos.dias].filter((c) => c.checked).map((c) => Number(c.value));
      recorrencia.dias = dias.length ? dias : [Regras.diaDaSemana(data)];
      // A data precisa cair em um dos dias escolhidos.
      while (!recorrencia.dias.includes(Regras.diaDaSemana(data))) data = Regras.somarDias(data, 1);
    }
    if (recorrencia.tipo === 'meses') Object.assign(recorrencia, JSON.parse(campos.mensal.value));
    // Deixou de ser mensal com a data em atraso: vai para a próxima data do novo ritmo.
    else if (data < hoje()) data = Regras.proximaData(data, recorrencia, Regras.somarDias(hoje(), -1));
    return { ...lido, data, recorrencia };
  }

  // O banco devolve as chaves da recorrência em outra ordem, então compara sem depender dela.
  const igual = (a, b) => {
    const texto = (v) => JSON.stringify(v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).sort() : v);
    return texto(a) === texto(b);
  };

  // Salva só o que mudou, para não apagar algo alterado em outro aparelho. Devolve a tarefa.
  async function salvarEditor() {
    if (!campos.titulo.value.trim()) campos.titulo.value = '';
    if (!form.reportValidity()) return null;
    const lido = lerEditor();
    const aberta = editando;
    editor.close();
    if (!aberta) return criar(lido);
    const atual = tarefaPorId(aberta.id);
    if (!atual) { avisar('Essa tarefa foi concluída ou excluída em outro aparelho.'); return null; }
    const mudancas = Object.fromEntries(Object.entries(lido)
      .filter(([campo, valor]) => !igual(valor, aberta[campo])));
    if (mudancas.status) mudancas.ordem = ordemNoFim(mudancas.status);
    const { ok } = await alterar(atual, mudancas);
    return ok ? atual : null;
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); salvarEditor(); });
  campos.status.addEventListener('change', () => mostrarRotina(editando || {}, campos.status.value));
  campos.tipo.addEventListener('change', mostrarDias);
  campos.data.addEventListener('change', () => mostrarMensal());
  campos.etiquetas.addEventListener('input', sugerirEtiquetas);
  $('#editor-cancelar').addEventListener('click', () => editor.close());
  $('#editor-concluir').addEventListener('click', async () => {
    const tarefa = await salvarEditor();
    if (tarefa) concluir(tarefa, document.querySelector(`.cartao[data-id="${tarefa.id}"]`));
  });
  armarConfirmacao($('#editor-excluir'), 'Excluir', () => {
    const tarefa = tarefaPorId(editando.id);
    editor.close();
    if (tarefa) excluir(tarefa);
  });

  // ---------- Botões fixos ----------

  $('#botao-nova').addEventListener('click', () => abrirEditor());
  $('#busca').addEventListener('input', (e) => { estado.busca = e.target.value.trim(); desenhar(); });
  $('#botao-formato').addEventListener('click', () => {
    localStorage.setItem(chaveDoFormato(), formato() === 'quadro' ? 'lista' : 'quadro');
    desenhar();
  });
  $('#botao-filtros').addEventListener('click', () => {
    if (!$('#painel-filtros').hidden) { fecharFiltros(); return; }
    $('#painel-filtros').hidden = false;
    desenhar();
  });
  $('#painel-filtros').addEventListener('scroll', desenharValores, { passive: true });
  window.addEventListener('resize', () => { posicionarFiltros(); desenharValores(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#painel-filtros').hidden && !editor.open && !$('#menu-valores').matches(':popover-open')) fecharFiltros();
  });

  // Tocar fora fecha o que estiver aberto. Se o toque caiu em uma tarefa, ele só fecha: não abre nem conclui nada.
  let soFechar = false;
  document.addEventListener('pointerdown', (e) => {
    const menuAberto = $('#menu-views').matches(':popover-open') || $('#menu-da-view').matches(':popover-open') || $('#menu-valores').matches(':popover-open');
    valoresAoTocar = $('#menu-valores').matches(':popover-open') ? `${valores.g}-${valores.r}` : '';
    const foraDosFiltros = !$('#painel-filtros').hidden && !e.target.closest('#painel-filtros, #menu-valores, #botao-filtros, #recado');
    soFechar = (menuAberto || foraDosFiltros) && Boolean(e.target.closest('#grupos'));
    if (foraDosFiltros) fecharFiltros();
  }, true);
  document.addEventListener('click', (e) => {
    if (soFechar && e.target.closest('#grupos')) { e.preventDefault(); e.stopPropagation(); }
    soFechar = false;
  }, true);
  document.addEventListener('scroll', esconderPrevia, true);
  document.addEventListener('pointerdown', () => { esconderPrevia(); largarDestino(); });
  telaPequena.addEventListener('change', () => { $('#menu-views').hidePopover(); $('#menu-da-view').hidePopover(); desenhar(); });

  // Ao voltar para a página ou virar a meia-noite com ela aberta, atualiza tudo.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) recarregar(); });
  window.addEventListener('online', recarregar);
  setInterval(() => { if (estado.dia && estado.dia !== hoje()) recarregar(); }, 30000);

  // ---------- Entrada ----------

  function abrirApp(novoBanco) {
    banco = novoBanco;
    $('#tela-entrar').hidden = true;
    $('#tela-app').hidden = false;
    pararDeOuvir = banco.ouvirMudancas(aoMudarEmOutroLugar);
    recarregar();
  }

  function mostrarEntrada(erro = '') {
    pararDeOuvir?.();
    pararDeOuvir = null;
    banco = null;
    Object.assign(estado, { tarefas: [], feitas: [], visualizacoes: [], rascunhos: {}, dia: null });
    $('#grupos').replaceChildren();
    if (editor.open) editor.close();
    $('#menu').open = false;
    $('#tela-app').hidden = true;
    $('#tela-entrar').hidden = false;
    $('#erro-entrar').textContent = erro;
  }

  function iniciar() {
    // O login do Google só funciona em um endereço da web, não em um arquivo aberto do computador.
    if (!CONFIG.supabaseUrl || !CONFIG.supabaseChave || location.protocol === 'file:') {
      $('#aviso-teste').hidden = false;
      abrirApp(bancoLocal());
      return;
    }

    const parametros = new URLSearchParams(location.search);
    const erroDoLogin = parametros.get('error_description')
      || new URLSearchParams(location.hash.slice(1)).get('error_description');
    const cliente = supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseChave, { auth: { flowType: 'pkce' } });

    $('#botao-entrar').addEventListener('click', async () => {
      const { error } = await cliente.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: location.origin + location.pathname },
      });
      if (error) $('#erro-entrar').textContent = 'Não consegui abrir o login do Google. Tente de novo.';
    });
    $('#menu').hidden = false;
    $('#botao-sair').addEventListener('click', () => cliente.auth.signOut({ scope: 'local' }));

    // Chamar o Supabase dentro deste aviso trava a biblioteca, por isso o setTimeout.
    cliente.auth.onAuthStateChange((_evento, sessao) => setTimeout(() => {
      const novaConta = sessao?.user.id || null;
      if (novaConta && novaConta === conta) return;
      if (conta || !novaConta) mostrarEntrada(erroDoLogin ? `O login não foi concluído: ${erroDoLogin}` : '');
      conta = novaConta;
      if (conta) abrirApp(bancoSupabase(cliente));
    }, 0));
  }

  iniciar();
})();
