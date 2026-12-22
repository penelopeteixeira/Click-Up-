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
  const { filtros } = R.VISUALIZACOES_INICIAIS[0];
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
