import { test } from 'node:test'
import assert from 'node:assert/strict'
import { splitAmount, getExpenseShare, calculateBalances, hasKnownPayer } from './balance.js'

const user1 = { id: 1, username: 'user1' }
const user2 = { id: 2, username: 'user2' }
const user3 = { id: 3, username: 'user3' }

test('splits an expense equally among roommates', () => {
  const roommates = [user1, user2, user3]
  const expenses = [{ payer_id: 1, amount: 6000 }]

  const balances = calculateBalances(expenses, roommates)

  assert.equal(balances[1].share, 2000)
  assert.equal(balances[2].share, 2000)
  assert.equal(balances[3].share, 2000)
  assert.equal(balances[1].net, 4000)
  assert.equal(balances[2].net, -2000)
  assert.equal(balances[3].net, -2000)
})

test('calculates balances across multiple expenses', () => {
  const roommates = [user1, user2]
  const expenses = [
    { payer_id: 1, amount: 4000 },
    { payer_id: 2, amount: 2000 }
  ]

  const balances = calculateBalances(expenses, roommates)

  assert.equal(balances[1].paid, 4000)
  assert.equal(balances[1].share, 3000)
  assert.equal(balances[1].net, 1000)
  assert.equal(balances[2].net, -1000)
})

test('returns zero balances when there are no expenses', () => {
  const balances = calculateBalances([], [user1, user2])

  assert.equal(balances[1].net, 0)
  assert.equal(balances[2].net, 0)
})

test('gets lent and borrowed share for an expense', () => {
  const expense = { payer_id: 1, amount: 3000 }

  const payerShare = getExpenseShare(expense, 1, 3)
  assert.equal(payerShare.direction, 'lent')
  assert.equal(payerShare.amount, 2000)

  const otherShare = getExpenseShare(expense, 2, 3)
  assert.equal(otherShare.direction, 'borrowed')
  assert.equal(otherShare.amount, 1000)
})

test('throws when roommate count is zero or negative', () => {
  assert.throws(() => splitAmount(1000, 0))
  assert.throws(() => splitAmount(1000, -2))
})

test('every cent appears in the balances and expense rows', () => {
  const members = [{ id: 10, username: 'Amy' }, { id: 11, username: 'Ben' }, { id: 12, username: 'Cam' }]
  for (const amount of [1, 2, 1000, 1001]) {
    const expense = { amount, payer_id: 11 }
    const balances = calculateBalances([expense], members)
    assert.equal(Object.values(balances).reduce((sum, b) => sum + b.net, 0), 0)
    for (const [index, member] of members.entries()) {
      const row = getExpenseShare(expense, member.id, members.length, index)
      assert.equal(row.amount, Math.abs(balances[member.id].net))
    }
  }
})

test('payers are matched by id, not by the name text', () => {
  // Older rows may carry a differently-cased name; the id is what counts.
  const balances = calculateBalances([{ payer_id: 1, payer: 'USER1', amount: 3000 }], [user1, user2, user3])
  assert.equal(balances[1].paid, 3000)
  assert.equal(getExpenseShare({ payer_id: 1, payer: 'USER1', amount: 3000 }, 1, 3).direction, 'lent')
})

test('unknown, missing or former-member payers do not crash and are left out', () => {
  const members = [user1, user2, user3]
  const expenses = [
    { payer_id: null, payer: 'user1e', amount: 3000 },
    { payer_id: undefined, payer: null, amount: 1500 },
    { payer_id: 99, payer: 'former roommate', amount: 900 },
    { payer_id: 2, payer: 'user2', amount: 300 },
  ]
  const balances = calculateBalances(expenses, members)
  assert.deepEqual(balances[1], { paid: 0, share: 100, net: -100 })
  assert.deepEqual(balances[2], { paid: 300, share: 100, net: 200 })
  assert.equal(Object.values(balances).reduce((sum, b) => sum + b.net, 0), 0)

  const ids = new Set(members.map(m => m.id))
  assert.deepEqual(expenses.map(e => hasKnownPayer(e, ids)), [false, false, false, true])
  assert.equal(getExpenseShare(expenses[0], null, 3).direction, 'borrowed')
})

test('payments adjust balances by sender and recipient id', () => {
  const balances = calculateBalances(
    [{ payer_id: 1, amount: 6000 }],
    [user1, user2, user3],
    [{ sender_id: 2, recipient_id: 1, amount_cents: 2000 }, { sender_id: 50, recipient_id: 51, amount_cents: 10 }]
  )
  assert.equal(balances[1].net, 2000)
  assert.equal(balances[2].net, 0)
})
