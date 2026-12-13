'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluate, record, WEEK } = require('../src/lib/auto-report');

const day = Date.parse('2026-12-13T12:00:00.000Z');

function input(extra) {
  return Object.assign({
    domain: 'wsj.com',
    url: 'https://www.wsj.com/tech/a',
    now: day,
    hardPaywall: false
  }, extra || {});
}

test('permite el primer aviso y bloquea la misma URL', () => {
  const first = evaluate(null, input());
  assert.equal(first.allow, true);
  const saved = record(first.state, input());
  const again = evaluate(saved, input());
  assert.equal(again.allow, false);
  assert.ok(again.reasons.indexOf('url') !== -1);
  const other = evaluate(saved, input({ url: 'https://www.wsj.com/tech/b' }));
  assert.equal(other.allow, false);
  assert.ok(other.reasons.indexOf('domain-week') !== -1);
});

test('el mismo dominio puede repetirse pasados 7 días si la URL es nueva', () => {
  const saved = record(evaluate(null, input()).state, input());
  const later = evaluate(saved, input({
    url: 'https://www.wsj.com/tech/c',
    now: day + WEEK + 1000
  }));
  assert.equal(later.allow, true);
});

test('como máximo cinco avisos al día', () => {
  let state = null;
  for (let i = 0; i < 5; i += 1) {
    const item = input({ domain: 'site' + i + '.test', url: 'https://site' + i + '.test/a' });
    const decision = evaluate(state, item);
    assert.equal(decision.allow, true);
    state = record(decision.state, item);
  }
  const sixth = evaluate(state, input({ domain: 'otro.test', url: 'https://otro.test/a' }));
  assert.equal(sixth.allow, false);
  assert.ok(sixth.reasons.indexOf('daily') !== -1);
});

test('un muro de servidor se envía una sola vez por dominio', () => {
  const first = evaluate(null, input({ hardPaywall: true }));
  assert.equal(first.allow, true);
  const saved = record(first.state, input({ hardPaywall: true }));
  const again = evaluate(saved, input({
    hardPaywall: true,
    url: 'https://www.wsj.com/tech/otro',
    now: day + WEEK + 5000
  }));
  assert.equal(again.allow, false);
  assert.ok(again.reasons.indexOf('hard-domain') !== -1);
});
