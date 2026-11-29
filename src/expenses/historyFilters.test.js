import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildHistoryUrl, describeMatches, hasActiveFilters } from './historyFilters.js'

test('history URL only includes filters that are set', () => {
  assert.equal(buildHistoryUrl(4), '/api/groups/4/expenses')
  assert.equal(buildHistoryUrl(4, { q: '   ', category: '' }), '/api/groups/4/expenses')
  assert.equal(buildHistoryUrl(4, { q: ' Rent ' }), '/api/groups/4/expenses?q=Rent')
  assert.equal(buildHistoryUrl(4, { category: 'Food & Drink' }), '/api/groups/4/expenses?category=Food+%26+Drink')
  assert.equal(buildHistoryUrl(4, { q: '50%', category: 'Food' }), '/api/groups/4/expenses?q=50%25&category=Food')
})

test('switching groups changes the URL but keeps the same filters', () => {
  const filters = { q: 'pizza', category: 'Food' }
  assert.equal(buildHistoryUrl(1, filters), '/api/groups/1/expenses?q=pizza&category=Food')
  assert.equal(buildHistoryUrl(2, filters), '/api/groups/2/expenses?q=pizza&category=Food')
})

test('filters are active when search or category is set', () => {
  assert.equal(hasActiveFilters({}), false)
  assert.equal(hasActiveFilters({ q: '  ', category: '' }), false)
  assert.equal(hasActiveFilters({ q: 'a' }), true)
  assert.equal(hasActiveFilters({ category: 'Food' }), true)
})

test('match counts read naturally', () => {
  assert.equal(describeMatches(5, 5, false), '5 expenses')
  assert.equal(describeMatches(1, 1, false), '1 expense')
  assert.equal(describeMatches(2, 6, true), '2 of 6 expenses match')
  assert.equal(describeMatches(0, 6, true), '0 of 6 expenses match')
})
