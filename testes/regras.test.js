// Para rodar: node --test testes/regras.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/regras.js');

const DIARIA = { tipo: 'dias', intervalo: 1 };
const HOJE = '2026-12-22'; // terça-feira
const tarefa = (mais) => ({ titulo: 'x', status: 'diaria', data: HOJE, recorrencia: DIARIA, etiquetas: [], prioridade: null, ...mais });

test('diária concluída hoje volta amanhã', () => {
  assert.equal(R.proximaAoConcluir(tarefa(), HOJE), '2026-12-23');
});
test('diária que passou ontem, ou há dias, volta hoje', () => {
  assert.equal(R.proximaAoPassar(tarefa({ data: '2026-12-21' }), HOJE), HOJE);
  assert.equal(R.proximaAoPassar(tarefa({ data: '2026-12-15' }), HOJE), HOJE);
});
test('semanal que passou vai para a próxima semana', () => {
  const t = tarefa({ data: '2026-12-21', recorrencia: { tipo: 'semanas', intervalo: 1, dias: [1] } });
  assert.equal(R.proximaAoPassar(t, HOJE), '2026-12-28');
});
test('concluir antes da hora pula a data que estava marcada', () => {
  const t = tarefa({ data: '2026-12-24', recorrencia: { tipo: 'semanas', intervalo: 1, dias: [4] } });
  assert.equal(R.proximaAoConcluir(t, HOJE), '2026-12-31');
});
test('vários dias na semana, e domingo fecha a semana', () => {
  const r = { tipo: 'semanas', intervalo: 2, dias: [1, 0] };
  assert.equal(R.proximaData('2026-12-21', r, '2026-12-21'), '2026-12-27');
  assert.equal(R.proximaData('2026-12-27', r, '2026-12-27'), '2027-01-04');
});
test('quinzenal mantém o ritmo mesmo depois de muito tempo', () => {
  const r = { tipo: 'semanas', intervalo: 2, dias: [1] };
  assert.equal(R.proximaData('2026-12-07', r, '2027-01-05'), '2027-01-18');
});
test('mensal no dia 31 usa o último dia e depois volta para o 31', () => {
  const r = { tipo: 'meses', intervalo: 1, dia: 31 };
  assert.equal(R.proximaData('2027-01-31', r, '2027-01-31'), '2027-02-28');
  assert.equal(R.proximaData('2027-02-28', r, '2027-02-28'), '2027-03-31');
});
test('primeira terça e segunda quarta do mês', () => {
  const terca = { tipo: 'meses', intervalo: 1, semana: 1, diaSemana: 2 };
  assert.equal(R.proximaData('2027-01-05', terca, '2027-01-05'), '2027-02-02');
  const quarta = { tipo: 'meses', intervalo: 1, semana: 2, diaSemana: 3 };
  assert.equal(R.proximaData('2027-01-13', quarta, '2027-01-20'), '2027-02-10');
  assert.equal(R.proximaData('2027-12-08', quarta, '2027-12-08'), '2028-01-12');
});
test('última sexta do mês', () => {
  const r = { tipo: 'meses', intervalo: 1, semana: -1, diaSemana: 5 };
  assert.equal(R.proximaData('2027-01-29', r, '2027-01-29'), '2027-02-26');
});
test('último dia do mês a cada 2 meses', () => {
  const r = { tipo: 'meses', intervalo: 2, dia: 31 };
  assert.equal(R.proximaData('2026-12-31', r, '2026-12-31'), '2027-02-28');
  assert.equal(R.proximaData('2027-02-28', r, '2027-02-28'), '2027-04-30');
});
test('mensal não feita espera em atraso, sem pular o mês', () => {
  const t = tarefa({ status: 'programada', data: '2026-12-09', recorrencia: { tipo: 'meses', intervalo: 1, semana: 2, diaSemana: 3 } });
  assert.equal(R.passouDoDia(t, HOJE), false);
  assert.equal(R.passaNoFiltro(t, R.VISUALIZACOES_INICIAIS.find((v) => v.nome === 'To-day').filtros, HOJE), true);
  assert.equal(R.proximaAoConcluir(t, HOJE), '2027-01-13');
  assert.deepEqual(R.ajustarParaStatus(t, 'programada', HOJE), { data: t.data, recorrencia: t.recorrencia });
});
test('opções mensais de uma data', () => {
  const nomes = (d) => R.opcoesMensais(d).map(R.nomeDaOpcaoMensal);
  assert.deepEqual(nomes('2027-01-13'), ['no dia 13', 'na 2ª quarta']);
  assert.deepEqual(nomes('2027-02-28'), ['no dia 28', 'no último dia do mês', 'no 4º domingo', 'no último domingo']);
});
test('a cada 3 dias mantém o ritmo', () => {
  assert.equal(R.proximaData('2026-12-15', { tipo: 'dias', intervalo: 3 }, HOJE), '2026-12-24');
});
test('só rotina passa do dia', () => {
  assert.equal(R.passouDoDia(tarefa({ data: '2026-12-21' }), HOJE), true);
  assert.equal(R.passouDoDia(tarefa(), HOJE), false);
  assert.equal(R.passouDoDia(tarefa({ status: 'prioridades', data: '2026-12-01' }), HOJE), false);
});
test('hora da virada adia a troca de dia', () => {
  const madrugada = new Date(2026, 11, 23, 1, 30);
  assert.equal(R.hoje(madrugada, 0), '2026-12-23');
  assert.equal(R.hoje(madrugada, 4), '2026-12-22');
});
test('entrar em rotina ganha data e recorrência', () => {
  const nova = tarefa({ data: null, recorrencia: null });
  assert.deepEqual(R.ajustarParaStatus(nova, 'diaria', HOJE), { data: HOJE, recorrencia: DIARIA });
  assert.deepEqual(R.ajustarParaStatus(nova, 'programada', HOJE).recorrencia, { tipo: 'semanas', intervalo: 1, dias: [2] });
  assert.deepEqual(R.ajustarParaStatus(nova, 'backlog', HOJE), {});
});
test('filtro To-day', () => {
  const { filtros } = R.VISUALIZACOES_INICIAIS.find((v) => v.nome === 'To-day');
  const passa = (mais) => R.passaNoFiltro(tarefa(mais), filtros, HOJE);
  assert.equal(passa(), true);
  assert.equal(passa({ data: '2026-12-23' }), false);
  assert.equal(passa({ status: 'prioridades', data: null }), true);
  assert.equal(passa({ status: 'backlog', data: null }), false);
  assert.equal(passa({ etiquetas: ['suspenso'] }), false);
  assert.equal(passa({ etiquetas: ['meta global 🌎', 'noite'] }), false);
  assert.deepEqual(R.statusVisiveis(filtros).map((s) => s.id),
    ['diaria', 'programada', 'prioridades', 'tempo_livre', 'dependencia']);
});
