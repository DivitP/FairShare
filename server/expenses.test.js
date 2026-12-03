const { test } = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const express = require('express')
const { Pool } = require('pg')
const { parseHistoryFilters, escapeLike, buildHistoryQuery, registerExpenseHistoryRoute } = require('./expenses')
const { requireGroupMember } = require('./groups')
const { requireSession } = require('./sessions')

const digest = token => crypto.createHash('sha256').update(token).digest('hex')

// Starts the real history route (with the real session and membership guards)
// on a random port and returns a fetch helper for it.
async function startApp(pool) {
  const app = express()
  registerExpenseHistoryRoute(app, pool, [requireSession(pool), requireGroupMember(pool)])
  app.use((err, req, res, next) => res.status(500).json({ message: 'Server error. Please try again.' }))
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)) })
  const base = `http://127.0.0.1:${server.address().port}`
  const get = async (path, token) => {
    const response = await fetch(base + path, { headers: token ? { cookie: 'fairshare_session=' + token } : {} })
    return { status: response.status, body: await response.json() }
  }
  return { get, close: () => new Promise(resolve => server.close(resolve)) }
}

test('filters default to empty and are trimmed', () => {
  assert.deepEqual(parseHistoryFilters({}), { filters: { q: '', category: '' } })
  assert.deepEqual(parseHistoryFilters(), { filters: { q: '', category: '' } })
  assert.deepEqual(parseHistoryFilters({ q: '  rent ', category: ' Utilities ' }), { filters: { q: 'rent', category: 'Utilities' } })
  assert.deepEqual(parseHistoryFilters({ q: '   ', category: '' }), { filters: { q: '', category: '' } })
})

test('repeated or oversized filters are rejected', () => {
  assert.match(parseHistoryFilters({ q: ['a', 'b'] }).error, /single q/)
  assert.match(parseHistoryFilters({ category: ['a', 'b'] }).error, /single category/)
  assert.match(parseHistoryFilters({ q: { nested: 'x' } }).error, /single q/)
  assert.match(parseHistoryFilters({ q: 'a'.repeat(101) }).error, /100 characters/)
  assert.match(parseHistoryFilters({ category: 'a'.repeat(101) }).error, /100 characters/)
  assert.deepEqual(parseHistoryFilters({ q: 'a'.repeat(100) }).filters.q, 'a'.repeat(100))
})

test('LIKE wildcards in a search are matched literally', () => {
  assert.equal(escapeLike('50% off_now\\'), '50\\% off\\_now\\\\')
})

test('history query adds filters with AND and keeps group scope and date order', () => {
  const none = buildHistoryQuery(7)
  assert.deepEqual(none.params, [7])
  assert.match(none.text, /WHERE e\.group_id = \$1\s+ORDER BY e\.expense_date DESC NULLS LAST, e\.id DESC/)

  const q = buildHistoryQuery(7, { q: 'Rent' })
  assert.deepEqual(q.params, [7, '%Rent%'])
  assert.match(q.text, /e\.group_id = \$1 AND e\.description ILIKE \$2 ESCAPE/)

  const category = buildHistoryQuery(7, { category: 'Food' })
  assert.deepEqual(category.params, [7, 'Food'])
  assert.match(category.text, /e\.group_id = \$1 AND e\.category = \$2/)

  const both = buildHistoryQuery(7, { q: 'pizza', category: 'Food' })
  assert.deepEqual(both.params, [7, '%pizza%', 'Food'])
  assert.match(both.text, /e\.group_id = \$1 AND e\.description ILIKE \$2 ESCAPE '\\' AND e\.category = \$3/)
})

test('history route enforces sign-in and membership before filtering', async () => {
  const sessions = { [digest('a'.repeat(64))]: { id: 1, username: 'alice' } }
  const members = new Set(['10:1', '11:1'])
  const historyCalls = []
  const pool = {
    async query(text, params) {
      if (text.includes('login_sessions')) {
        const user = sessions[params[0]]
        return { rows: user ? [user] : [], rowCount: user ? 1 : 0 }
      }
      if (text.includes('group_members')) {
        const ok = members.has(params[0] + ':' + params[1])
        return { rows: ok ? [{}] : [], rowCount: ok ? 1 : 0 }
      }
      if (text.includes('GROUP BY category')) {
        return { rows: [{ category: 'Food', count: 2 }, { category: null, count: 1 }] }
      }
      historyCalls.push({ text, params })
      return { rows: [{ id: params[0], description: 'for group ' + params[0] }] }
    }
  }
  const app = await startApp(pool)
  const alice = 'a'.repeat(64)
  try {
    assert.equal((await app.get('/api/groups/10/expenses?q=x')).status, 401)
    assert.equal((await app.get('/api/groups/10/expenses?q=x', 'b'.repeat(64))).status, 401)
    assert.equal((await app.get('/api/groups/12/expenses?q=x', alice)).status, 404)
    assert.equal((await app.get('/api/groups/abc/expenses', alice)).status, 400)
    assert.equal(historyCalls.length, 0, 'no history query runs for rejected requests')

    const bad = await app.get('/api/groups/10/expenses?q=a&q=b', alice)
    assert.equal(bad.status, 400)
    assert.equal(historyCalls.length, 0)

    const first = await app.get('/api/groups/10/expenses?q=pizza&category=Food', alice)
    assert.equal(first.status, 200)
    assert.deepEqual(first.body.categories, ['Food'])
    assert.equal(first.body.total, 3)
    assert.deepEqual(historyCalls.at(-1).params, [10, '%pizza%', 'Food'])

    // Switching groups scopes the same filters to the new group.
    const second = await app.get('/api/groups/11/expenses?q=pizza&category=Food', alice)
    assert.equal(second.status, 200)
    assert.equal(second.body.expenses[0].description, 'for group 11')
    assert.deepEqual(historyCalls.at(-1).params, [11, '%pizza%', 'Food'])
  } finally {
    await app.close()
  }
})

// Run with TEST_DATABASE_URL pointing to a disposable PostgreSQL database.
// All test tables live in an isolated schema that is removed afterward.
test('history filters against PostgreSQL', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL })
  const schema = 'history_test_' + crypto.randomBytes(8).toString('hex')
  let pool
  let app
  try {
    await admin.query('CREATE SCHEMA ' + schema)
    pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL })
    pool.on('connect', client => client.query('SET search_path TO ' + schema))
    await pool.query(`
      CREATE TABLE users (id SERIAL PRIMARY KEY, username TEXT UNIQUE);
      CREATE TABLE login_sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id), expires_at TIMESTAMPTZ);
      CREATE TABLE roommate_groups (id SERIAL PRIMARY KEY, name TEXT);
      CREATE TABLE group_members (group_id INTEGER REFERENCES roommate_groups(id), user_id INTEGER REFERENCES users(id));
      CREATE TABLE expenses (id SERIAL PRIMARY KEY, description TEXT, amount INTEGER, category TEXT, payer TEXT, payer_id INTEGER REFERENCES users(id),
        group_id INTEGER REFERENCES roommate_groups(id), expense_date DATE);
      INSERT INTO users (username) VALUES ('alice'), ('bob');
      INSERT INTO roommate_groups (name) VALUES ('Dorm'), ('Trip');
      INSERT INTO group_members VALUES (1, 1), (2, 1), (2, 2);
      INSERT INTO expenses (description, amount, category, payer, group_id, expense_date) VALUES
        ('Costco groceries', 8250, 'Groceries', 'alice', 1, '2026-11-01'),
        ('Electric bill', 6000, 'Utilities', 'alice', 1, '2026-11-05'),
        ('Trader Joe''s GROCERIES', 3000, 'Groceries', 'alice', 1, '2026-11-10'),
        ('50% off pizza', 1200, 'Food', 'alice', 1, '2026-11-12'),
        ('500 off pizza', 1200, 'Food', 'alice', 1, '2026-11-11'),
        ('Undated groceries', 500, 'Groceries', 'alice', 1, NULL),
        ('Gas and groceries', 4000, 'Groceries', 'bob', 2, '2026-11-03')`)
    const alice = 'a'.repeat(64)
    const bob = 'b'.repeat(64)
    await pool.query(`INSERT INTO login_sessions VALUES ($1, 1, now() + interval '1 day'), ($2, 2, now() + interval '1 day')`,
      [digest(alice), digest(bob)])
    app = await startApp(pool)
    const names = async (path, token = alice) => {
      const { status, body } = await app.get(path, token)
      assert.equal(status, 200, JSON.stringify(body))
      return body.expenses.map(e => e.description)
    }

    // No filters: everything in the group, newest first, undated last.
    assert.deepEqual(await names('/api/groups/1/expenses'), [
      '50% off pizza', '500 off pizza', "Trader Joe's GROCERIES", 'Electric bill', 'Costco groceries', 'Undated groceries'])
    const full = await app.get('/api/groups/1/expenses?q=zzz', alice)
    assert.deepEqual(full.body.categories, ['Food', 'Groceries', 'Utilities'])
    assert.equal(full.body.total, 6)

    // Description search is case-insensitive and keeps date order.
    assert.deepEqual(await names('/api/groups/1/expenses?q=GROCER'),
      ["Trader Joe's GROCERIES", 'Costco groceries', 'Undated groceries'])
    // Wildcards are literal.
    assert.deepEqual(await names('/api/groups/1/expenses?q=50%25'), ['50% off pizza'])
    assert.deepEqual(await names('/api/groups/1/expenses?q=_'), [])

    // Category is an exact match.
    assert.deepEqual(await names('/api/groups/1/expenses?category=Utilities'), ['Electric bill'])
    assert.deepEqual(await names('/api/groups/1/expenses?category=utilities'), [])
    assert.deepEqual(await names('/api/groups/1/expenses?category=Util'), [])

    // Combined filters use AND.
    assert.deepEqual(await names('/api/groups/1/expenses?q=costco&category=Groceries'), ['Costco groceries'])
    assert.deepEqual(await names('/api/groups/1/expenses?q=pizza&category=Groceries'), [])

    // Blank filters are the same as clearing them.
    assert.equal((await names('/api/groups/1/expenses?q=%20&category=')).length, 6)

    // Switching groups only returns that group's expenses.
    assert.deepEqual(await names('/api/groups/2/expenses?q=groceries'), ['Gas and groceries'])
    assert.deepEqual(await names('/api/groups/2/expenses?q=groceries', bob), ['Gas and groceries'])

    // Unauthorized access.
    assert.equal((await app.get('/api/groups/1/expenses?q=groceries')).status, 401)
    assert.equal((await app.get('/api/groups/1/expenses?q=groceries', bob)).status, 404)
  } finally {
    if (app) await app.close()
    if (pool) await pool.end()
    await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE')
    await admin.end()
  }
})
