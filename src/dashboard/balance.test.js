import { test } from 'node:test'
import assert from 'node:assert/strict'
import { splitAmount, getExpenseShare, calculateBalances } from './balance.js'

test('splits an expense equally among roommates', () => {
  const roommates = ['user1', 'user2', 'user3']
  const expenses = [{ payer: 'user1', amount: 6000 }]

  const balances = calculateBalances(expenses, roommates)

  assert.equal(balances['user1'].share, 2000)
  assert.equal(balances['user2'].share, 2000)
  assert.equal(balances['user3'].share, 2000)
  assert.equal(balances['user1'].net, 4000)
  assert.equal(balances['user2'].net, -2000)
  assert.equal(balances['user3'].net, -2000)
})

test('calculates balances across multiple expenses', () => {
  const roommates = ['user1', 'user2']
  const expenses = [
    { payer: 'user1', amount: 4000 },
    { payer: 'user2', amount: 2000 }
  ]

  const balances = calculateBalances(expenses, roommates)

  assert.equal(balances['user1'].paid, 4000)
  assert.equal(balances['user1'].share, 3000)
  assert.equal(balances['user1'].net, 1000)
  assert.equal(balances['user2'].net, -1000)
})

test('returns zero balances when there are no expenses', () => {
  const balances = calculateBalances([], ['user1', 'user2'])

  assert.equal(balances['user1'].net, 0)
  assert.equal(balances['user2'].net, 0)
})

test('gets lent and borrowed share for an expense', () => {
  const expense = { payer: 'user1', amount: 3000 }

  const payerShare = getExpenseShare(expense, 'user1', 3)
  assert.equal(payerShare.direction, 'lent')
  assert.equal(payerShare.amount, 2000)

  const otherShare = getExpenseShare(expense, 'user2', 3)
  assert.equal(otherShare.direction, 'borrowed')
  assert.equal(otherShare.amount, 1000)
})

test('throws when roommate count is zero or negative', () => {
  assert.throws(() => splitAmount(1000, 0))
  assert.throws(() => splitAmount(1000, -2))
})

test('every cent appears in the balances and expense rows', () => {
  const members = ['Amy', 'Ben', 'Cam']
  for (const amount of [1, 2, 1000, 1001]) {
    const expense = { amount, payer: 'Ben' }
    const balances = calculateBalances([expense], members)
    assert.equal(Object.values(balances).reduce((sum, b) => sum + b.net, 0), 0)
    for (const [index, member] of members.entries()) {
      const row = getExpenseShare(expense, member, members.length, index)
      assert.equal(row.amount, Math.abs(balances[member].net))
    }
  }
})
