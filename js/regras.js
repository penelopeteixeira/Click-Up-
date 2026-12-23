// Regras do sistema, sem nada de tela ou banco: status, datas, recorrência e filtros.
const Regras = (() => {
  const STATUS = [
    { id: 'backlog', nome: 'Backlog & Vontades', cor: '#8a8a8a' },
    { id: 'transacoes', nome: 'Transações', cor: '#1f9d57' },
    { id: 'diaria', nome: 'Daily Routine', cor: '#ff6b1a', rotina: true },
    { id: 'programada', nome: 'Scheduled Routine', cor: '#c800e0', rotina: true },
    { id: 'prioridades', nome: 'Prioridades Sprint', cor: '#3f8cff' },
    { id: 'tempo_livre', nome: 'Tempo Livre', cor: '#b5b5b5' },
    { id: 'dependencia', nome: 'Dependência Externa', cor: '#5c5c66' },
  ];
  const PRIORIDADES = [
    { id: 'urgente', nome: 'Urgente', cor: '#ff5c5c' },
    { id: 'alta', nome: 'Alta', cor: '#ffc53d' },
    { id: 'normal', nome: 'Normal', cor: '#6ea8ff' },
    { id: 'baixa', nome: 'Baixa', cor: '#9a9a9a' },
  ];
  const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

  const ehRotina = (status) => STATUS.some((s) => s.id === status && s.rotina);

  // ---------- Datas: sempre texto AAAA-MM-DD ----------

  const DIA_MS = 86400000;
  const paraNumero = (data) => Math.round(Date.parse(data + 'T00:00:00Z') / DIA_MS);
  const paraTexto = (numero) => new Date(numero * DIA_MS).toISOString().slice(0, 10);
  const somarDias = (data, dias) => paraTexto(paraNumero(data) + dias);
  const diaDaSemana = (data) => new Date(data + 'T00:00:00Z').getUTCDay();

  function hoje(agora = new Date(), horaDaVirada = 0) {
    const d = new Date(agora);
    d.setHours(d.getHours() - horaDaVirada);
    const doisDigitos = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
  }

  function nomeDaData(data, dataDeHoje) {
    const distancia = paraNumero(data) - paraNumero(dataDeHoje);
    if (distancia === 0) return 'hoje';
    if (distancia === 1) return 'amanhã';
    if (distancia === -1) return 'ontem';
    const [ano, mes, dia] = data.split('-');
    const curto = `${DIAS[diaDaSemana(data)]}, ${dia}/${mes}`;
    return ano === dataDeHoje.slice(0, 4) ? curto : `${curto}/${ano}`;
  }

  // ---------- Recorrência ----------
  // { tipo: 'dias',    intervalo: 1 }
  // { tipo: 'semanas', intervalo: 1, dias: [1, 3, 5] }   0 = domingo
  // { tipo: 'meses',   intervalo: 1, dia: 31 }           mês curto usa o último dia
  // { tipo: 'meses',   intervalo: 1, semana: 2, diaSemana: 3 }   segunda quarta; semana -1 = última

  const ultimoDiaDoMes = (ano, mes) => new Date(Date.UTC(ano, mes, 0)).getUTCDate(); // mes de 1 a 12, ou além

  // Número do dia em que a recorrência mensal cai naquele mês.
  function ocorrenciaNoMes(ano, mes, recorrencia, diaPadrao) {
    const ultimo = ultimoDiaDoMes(ano, mes);
    const numero = (dia) => Math.round(Date.UTC(ano, mes - 1, dia) / DIA_MS);
    if (!recorrencia.semana) return numero(Math.min(recorrencia.dia || diaPadrao, ultimo));
    if (recorrencia.semana === -1) {
      return numero(ultimo - ((diaDaSemana(paraTexto(numero(ultimo))) - recorrencia.diaSemana + 7) % 7));
    }
    const primeiro = 1 + ((recorrencia.diaSemana - diaDaSemana(paraTexto(numero(1))) + 7) % 7);
    return numero(primeiro + (recorrencia.semana - 1) * 7);
  }

  // Jeitos de repetir por mês que combinam com a data: "no dia 13", "na 2ª quarta"...
  function opcoesMensais(data) {
    const [ano, mes, dia] = data.split('-').map(Number);
    const ultimo = ultimoDiaDoMes(ano, mes);
    const semana = Math.ceil(dia / 7);
    return [
      { dia },
      dia === ultimo && dia < 31 && { dia: 31 },
      semana < 5 && { semana, diaSemana: diaDaSemana(data) },
      dia + 7 > ultimo && { semana: -1, diaSemana: diaDaSemana(data) },
    ].filter(Boolean);
  }

  function nomeDaOpcaoMensal({ dia, semana, diaSemana }) {
    if (!semana) return dia === 31 ? 'no último dia do mês' : `no dia ${dia}`;
    const masculino = diaSemana === 0 || diaSemana === 6;
    const nome = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][diaSemana];
    if (semana === -1) return masculino ? `no último ${nome}` : `na última ${nome}`;
    return masculino ? `no ${semana}º ${nome}` : `na ${semana}ª ${nome}`;
  }

  // Primeira ocorrência depois de `limite`, seguindo o ritmo que começa em `data`.
  function proximaData(data, recorrencia, limite) {
    const inicio = paraNumero(data);
    const fim = Math.max(paraNumero(limite), inicio - 1);
    const intervalo = Math.max(1, recorrencia.intervalo || 1);

    if (recorrencia.tipo === 'semanas') {
      const dias = recorrencia.dias?.length ? recorrencia.dias : [diaDaSemana(data)];
      const segundaDaSemana = (n) => n - ((diaDaSemana(paraTexto(n)) + 6) % 7);
      const base = segundaDaSemana(inicio);
      for (let n = fim + 1; ; n++) {
        const semanas = (segundaDaSemana(n) - base) / 7;
        if (semanas % intervalo === 0 && dias.includes(diaDaSemana(paraTexto(n)))) return paraTexto(n);
      }
    }

    if (recorrencia.tipo === 'meses') {
      const [ano, mes, dia] = data.split('-').map(Number);
      for (let k = 0; ; k += intervalo) {
        const n = ocorrenciaNoMes(ano, mes + k, recorrencia, dia);
        if (n > fim) return paraTexto(n);
      }
    }

    const passos = Math.floor((fim - inicio) / intervalo) + 1;
    return paraTexto(inicio + passos * intervalo);
  }

  // Concluiu: a próxima é sempre depois de hoje e depois da data que estava marcada.
  const proximaAoConcluir = (tarefa, dataDeHoje) =>
    proximaData(tarefa.data, tarefa.recorrencia, tarefa.data > dataDeHoje ? tarefa.data : dataDeHoje);

  // O dia virou sem fazer: a próxima pode ser hoje mesmo.
  const proximaAoPassar = (tarefa, dataDeHoje) =>
    proximaData(tarefa.data, tarefa.recorrencia, somarDias(dataDeHoje, -1));

  // As mensais não pulam: ficam em atraso até serem feitas, senão só voltariam no mês seguinte.
  const passouDoDia = (tarefa, dataDeHoje) =>
    ehRotina(tarefa.status) && Boolean(tarefa.data) && tarefa.data < dataDeHoje
    && tarefa.recorrencia?.tipo !== 'meses';

  function nomeDaRecorrencia(r) {
    if (!r) return '';
    const n = r.intervalo || 1;
    if (r.tipo === 'dias') return n === 1 ? 'todo dia' : `a cada ${n} dias`;
    if (r.tipo === 'meses') return `${n === 1 ? 'todo mês' : `a cada ${n} meses`}, ${nomeDaOpcaoMensal(r)}`;
    const dias = (r.dias || []).map((d) => DIAS[d]).join(', ');
    return `${n === 1 ? 'toda semana' : `a cada ${n} semanas`}${dias ? ` (${dias})` : ''}`;
  }

  // Data e recorrência que uma tarefa precisa ter ao entrar em um status de rotina.
  function ajustarParaStatus(tarefa, status, dataDeHoje) {
    if (!ehRotina(status)) return {};
    if (tarefa.status === status && tarefa.data && tarefa.recorrencia) {
      return { data: tarefa.data, recorrencia: tarefa.recorrencia };
    }
    let recorrencia = tarefa.recorrencia;
    const eraDiaria = recorrencia?.tipo === 'dias' && recorrencia.intervalo === 1;
    if (status === 'diaria' && !recorrencia) recorrencia = { tipo: 'dias', intervalo: 1 };
    if (status === 'programada' && (!recorrencia || eraDiaria)) {
      recorrencia = { tipo: 'semanas', intervalo: 1, dias: [diaDaSemana(dataDeHoje)] };
    }
    let data = tarefa.data || dataDeHoje;
    if (data < dataDeHoje) data = proximaData(data, recorrencia, somarDias(dataDeHoje, -1));
    return { data, recorrencia };
  }

  // ---------- Filtros ----------
  // { juncao: 'e', grupos: [{ juncao: 'ou', regras: [{ campo, op, valor: [...] }] }] }

  const OPCOES_DE_DATA = [
    { id: 'hoje', nome: 'Hoje' },
    { id: 'atraso', nome: 'Em atraso' },
    { id: 'amanha', nome: 'Amanhã' },
    { id: 'semana', nome: 'Próximos 7 dias' },
    { id: 'sem_data', nome: 'Sem data' },
  ];

  function dataCombina(data, opcao, dataDeHoje) {
    if (opcao === 'sem_data') return !data;
    if (!data) return false;
    const distancia = paraNumero(data) - paraNumero(dataDeHoje);
    if (opcao === 'hoje') return distancia === 0;
    if (opcao === 'atraso') return distancia < 0;
    if (opcao === 'amanha') return distancia === 1;
    return distancia >= 0 && distancia <= 7;
  }

  function regraCombina(tarefa, regra, dataDeHoje) {
    const valores = regra.valor || [];
    if (!valores.length) return true; // regra ainda não preenchida não esconde nada
    let combina;
    if (regra.campo === 'data') {
      const data = ehRotina(tarefa.status) ? tarefa.data : null;
      combina = valores.some((v) => dataCombina(data, v, dataDeHoje));
    } else if (regra.campo === 'etiquetas') {
      combina = valores.some((v) => tarefa.etiquetas.includes(v));
    } else if (regra.campo === 'prioridade') {
      combina = valores.includes(tarefa.prioridade || 'nenhuma');
    } else if (regra.campo === 'titulo') {
      combina = valores.some((v) => semAcento(tarefa.titulo).includes(semAcento(v)));
    } else {
      combina = valores.includes(tarefa.status);
    }
    return regra.op === 'nao' ? !combina : combina;
  }

  const semAcento = (texto) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  const juntar = (juncao, itens, teste) =>
    !itens.length || (juncao === 'ou' ? itens.some(teste) : itens.every(teste));

  const passaNoFiltro = (tarefa, filtros, dataDeHoje) =>
    juntar(filtros.juncao, filtros.grupos, (g) =>
      juntar(g.juncao, g.regras, (r) => regraCombina(tarefa, r, dataDeHoje)));

  // Esconde as colunas que o filtro de status nunca deixaria preencher.
  function statusVisiveis(filtros) {
    const soDeStatus = filtros.grupos.filter(
      (g) => g.regras.length && g.regras.every((r) => r.campo === 'status'));
    if (!soDeStatus.length || (filtros.juncao === 'ou' && soDeStatus.length < filtros.grupos.length)) {
      return STATUS;
    }
    return STATUS.filter((s) => passaNoFiltro({ status: s.id }, { juncao: filtros.juncao, grupos: soDeStatus }));
  }

  const contarRegras = (filtros) => filtros.grupos.reduce((n, g) => n + g.regras.length, 0);

  const VISUALIZACOES_INICIAIS = [
    {
      nome: 'To-day',
      tipo: 'quadro',
      ordem: 1,
      filtros: {
        juncao: 'e',
        grupos: [
          { juncao: 'ou', regras: [
            { campo: 'data', op: 'e', valor: ['hoje'] },
            { campo: 'data', op: 'e', valor: ['atraso'] },
            { campo: 'data', op: 'e', valor: ['sem_data'] },
          ] },
          { juncao: 'e', regras: [
            { campo: 'status', op: 'e', valor: ['diaria', 'programada', 'prioridades', 'tempo_livre', 'dependencia'] },
          ] },
          { juncao: 'e', regras: [
            { campo: 'etiquetas', op: 'nao', valor: ['suspenso'] },
            { campo: 'etiquetas', op: 'nao', valor: ['meta global 🌎'] },
          ] },
        ],
      },
    },
    { nome: 'Tudo', tipo: 'lista', ordem: 2, filtros: { juncao: 'e', grupos: [] } },
  ];

  return {
    STATUS, PRIORIDADES, DIAS, OPCOES_DE_DATA, VISUALIZACOES_INICIAIS,
    ehRotina, hoje, somarDias, diaDaSemana, nomeDaData,
    proximaData, proximaAoConcluir, proximaAoPassar, passouDoDia, nomeDaRecorrencia, opcoesMensais, nomeDaOpcaoMensal, ajustarParaStatus,
    passaNoFiltro, statusVisiveis, contarRegras, semAcento,
  };
})();

if (typeof module !== 'undefined') module.exports = Regras;
