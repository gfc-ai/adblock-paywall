'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { tabIdFromMatch, countMatchesForTab } = require('../src/lib/blocked-count');

test('lee el tab id del request o del propio match', () => {
  assert.equal(tabIdFromMatch({ request: { tabId: 4 } }), 4);
  assert.equal(tabIdFromMatch({ tabId: 9 }), 9);
  assert.equal(tabIdFromMatch({ request: {} }), null);
});

test('cuenta solo la pestaña pedida y, si la consulta ya iba filtrada, acepta registros sin id', () => {
  const list = [
    { tabId: 3 },
    { request: { tabId: 3 } },
    { tabId: 8 },
    { rule: { ruleId: 1 } }
  ];
  assert.equal(countMatchesForTab(list, 3, false), 2);
  assert.equal(countMatchesForTab([{ rule: { ruleId: 1 } }, { rule: { ruleId: 2 } }], 3, true), 2);
});
