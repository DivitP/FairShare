const { initializePayments, registerPaymentRoutes } = require('./payments')
const { normalizeGroupName, createGroup, requireGroupMember } = require('./groups')
const { registerExpenseHistoryRoute, attachExpenseParticipants } = require('./expenses')
const { registerInsightsRoutes } = require('./insights')
const express = require('express')
const cors = require('cors')
const { Pool } = require('pg')
const { LIMITS, validateLength } = require('./lengthvalidation');

const { hashPassword, verifyPassword, initializeUsers } = require('./passwords')

const { initializeSessions, issueSession, registerSessionRoutes, requireSession } = require('./sessions')

const app = express()
app.use(cors())
app.use(express.json())

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgresql://localhost:5432/fairshare'
})

registerSessionRoutes(app, pool)

app.post('/api/signup', async (req, res) => {
  const { username, password } = req.body || {}

  if (typeof username !== 'string' || !username.trim() || typeof password !== 'string' || !password.length) {
    return res.status(400).json({ success: false, message: 'Username and password are required' })
  }

  if (!validateLength(username, LIMITS.username)) {
    return res.status(400).json({ sucesss:false, 
      message: `Username must be between ${LIMITS.username.min} and ${LIMITS.username.max} characters`});
  }

  if (!validateLength(password, LIMITS.password)) {
  return res.status(400).json({ success: false,
    message: `Password must be between ${LIMITS.password.min} and ${LIMITS.password.max} characters`});
  }

  try {
    const hash = await hashPassword(password)
    await pool.query('INSERT INTO users (username, password_hash) VALUES ($1, $2)', [username, hash])
    res.json({ success: true, message: 'Account created successfully!' })
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ success: false, message: 'Username already taken' })
    res.status(500).json({ success: false, message: 'Could not create account' })
  }
})

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body || {}

  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ success: false, message: 'Invalid username or password' })
  }

  try {
    const { rows } = await pool.query(
      'SELECT id, username, password_hash FROM users WHERE username = $1',
      [username]
    )

    if (!rows.length || !(await verifyPassword(password, rows[0].password_hash))) {
      return res.status(400).json({ success: false, message: 'Invalid username or password' })
    }

    await issueSession(pool, req, res, rows[0].id)
    res.json({ success: true, message: 'Logged in successfully!', username: rows[0].username })
  } catch (err) {
    res.status(500).json({ success: false, message: 'Database error' })
  }
})

const requireGroup = requireGroupMember(pool)

registerExpenseHistoryRoute(app, pool, [requireSession(pool), requireGroup])
registerInsightsRoutes(app, pool, [requireSession(pool), requireGroup])

app.get('/api/expenses', requireSession(pool), requireGroup, async (req, res) => {
  const { rows } = await pool.query(`SELECT expenses.*, to_char(expense_date, 'YYYY-MM-DD') AS expense_date FROM expenses WHERE group_id=$1 ORDER BY id DESC`, [req.groupId])
  res.json({ expenses: await attachExpenseParticipants(pool, rows) })
})

app.post('/api/expenses', requireSession(pool), requireGroup, async (req, res) => {
  const { description, amount, category, expenseDate } = req.body || {}
  const parsedDate = typeof expenseDate === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(expenseDate)
    ? new Date(expenseDate + 'T00:00:00Z') : null
  if (!parsedDate || !Number.isFinite(parsedDate.getTime()) || expenseDate.startsWith('0000')
      || parsedDate.toISOString().slice(0, 10) !== expenseDate) {
    return res.status(400).json({ message: 'Enter a valid expense date (YYYY-MM-DD).' })
  }
  const cents = Math.round(Number(amount) * 100)
  if (![description, category].every(v => typeof v === 'string' && v.trim())
      || !Number.isSafeInteger(cents) || cents <= 0 || cents > 2147483647) {
    return res.status(400).json({ message: 'Invalid or missing expense details.' })
  }
//[GenAI Use] Prompt:"Modify the POST /api/expenses endpoint to insert a new expense and 
// automatically save each current group member's share in the expense_splits table. 
// Divide the expense equally among the group members, distribute leftover cents, 
// use a single PostgreSQL query"
//Context: Given index.js file
// [GenAI Use] LLM Response Start
const { rows } = await pool.query(
  `WITH new_expense AS (
     INSERT INTO expenses
       (description, amount, category, payer, group_id, expense_date)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *
   ),
   members AS (
     SELECT user_id,
            ROW_NUMBER() OVER (ORDER BY user_id) AS member_number,
            COUNT(*) OVER () AS member_count
     FROM group_members
     WHERE group_id = $5
   ),
   saved_splits AS (
     INSERT INTO expense_splits (expense_id, user_id, share_amount)
     SELECT
       e.id,
       m.user_id,
       ($2 / m.member_count) +
       CASE WHEN m.member_number <= ($2 % m.member_count)
            THEN 1 ELSE 0 END
     FROM new_expense e
     CROSS JOIN members m
     RETURNING expense_id
   )
   SELECT e.*, to_char(e.expense_date, 'YYYY-MM-DD') AS expense_date
   FROM new_expense e`,
//[GenAI Use] LLM Response End
//[GenAI Use] Reflection: I believe the code does what it is intended, which is to insert a new expense,
//retrieve and number group members, and properly calculate and insert each member's expense share. 
  [
    description.trim(),
    cents,
    category.trim(),
    req.user.username,
    req.groupId,
    expenseDate
  ]
)

res.json({ success: true, expense: rows[0] })
})

// [GenAI Use] Prompt: "Join groups by code. Associate expenses with a group. Restrict expense access to that group’s members."
// [GenAI Use] LLM Response Start
app.post('/api/groups/join', requireSession(pool), async (req, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : ''
  if (!/^[A-Z0-9]{6}$/.test(code)) return res.status(400).json({ message: 'Enter a six-character invite code.' })
  const { rows } = await pool.query('SELECT id,name,invite_code FROM roommate_groups WHERE invite_code=$1', [code])
  if (!rows.length) return res.status(404).json({ message: 'Invite code not found.' })
  await pool.query('INSERT INTO group_members (group_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [rows[0].id, req.user.id])
  res.json({ success: true, group: rows[0] })
})
// [GenAI Use] LLM Response End
// [GenAI Use] Reflection: Using ON CONFLICT makes joining twice safe. Tests checked valid, invalid and unknown codes, plus repeated joins without duplicate membership.

// [GenAI Use] Prompt: "Add an authenticated GET /api/groups endpoint returning only groups the user belongs to."
// [GenAI Use] LLM Response Start
app.get('/api/groups', requireSession(pool), async (req, res) => {
  try {
    // [GenAI Use] Prompt: "Update this PostgreSQL query so each group also returns an array of its member usernames."
    // [GenAI Use] LLM Response Start
    const { rows } = await pool.query(
      `SELECT g.id, g.name, g.invite_code,
              ARRAY(
                SELECT u.username
                FROM group_members gm
                JOIN users u ON u.id = gm.user_id
                WHERE gm.group_id = g.id
                ORDER BY u.username
              ) AS members
       FROM roommate_groups g
       JOIN group_members m ON m.group_id = g.id
       WHERE m.user_id = $1 ORDER BY g.id DESC`, [req.user.id])
    // [GenAI Use] LLM Response End
    // [GenAI Use] Reflection: Went over the SQL query and confirmed it returns what we need. I tested it in the browser by joining a group with two accounts and checking that both usernames showed up in the balances.
    res.json({ groups: rows })
  } catch {
    res.status(500).json({ success: false, message: 'Could not load your groups.' })
  }
})
// [GenAI Use] LLM Response End
// [GenAI Use] Reflection: The membership join returns only the signed-in user's groups. Tests checked two users could not list each other's private groups. The member-name aggregation was added later.

app.post('/api/groups', requireSession(pool), async (req, res) => {
  const name = normalizeGroupName(req.body?.name)
  if (!name) {
    return res.status(400).json({ success: false, message: 'Group name must be between 1 and 100 characters.' })
  }

  try {
    const group = await createGroup(pool, name, req.user.id)
    res.status(201).json({ success: true, group })
  } catch (err) {
    if (err.code === 'INVITE_CODE_EXHAUSTED') {
      return res.status(503).json({ success: false, message: 'Could not generate an invite code. Please try again.' })
    }
    res.status(500).json({ success: false, message: 'Could not create group. Please try again.' })
  }
})

app.patch('/api/expenses/:id', requireSession(pool), requireGroup, async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: 'Invalid expense ID.' })
  }

  const description = req.body.description
  const amount = req.body.amount
  const category = req.body.category
  const expenseDate = req.body.expenseDate
  const cents = Math.round(Number(amount) * 100)

  if (!description || !category || !expenseDate || isNaN(cents) || cents <= 0) {
    return res.status(400).json({ message: 'Invalid or missing expense details.' })
  }

  const result = await pool.query('SELECT * FROM expenses WHERE id = $1 AND group_id = $2', [id, req.groupId])
  if (result.rows.length === 0) {
    return res.status(404).json({ message: 'Expense not found.' })
  }
  if (result.rows[0].payer !== req.user.username) {
    return res.status(403).json({ message: 'You can only edit your own expenses.' })
  }

  await pool.query(
    'UPDATE expenses SET description = $1, amount = $2, category = $3, expense_date = $4 WHERE id = $5 AND group_id = $6',
    [description.trim(), cents, category.trim(), expenseDate, id, req.groupId]
  )
  res.json({ success: true })
})

app.delete('/api/expenses/:id', requireSession(pool), requireGroup, async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: 'Invalid expense ID.' })
  }
  const result = await pool.query('SELECT * FROM expenses WHERE id = $1 AND group_id = $2', [id, req.groupId])
  if (result.rows.length === 0) {
    return res.status(404).json({ message: 'Expense not found.' })
  }
  if (result.rows[0].payer !== req.user.username) {
    return res.status(403).json({ message: 'You can only delete your own expenses.' })
  }
  await pool.query('DELETE FROM expenses WHERE id = $1 AND group_id = $2', [id, req.groupId])
  res.json({ success: true })
})

registerPaymentRoutes(app, pool, requireSession)

app.use((err, req, res, next) => {
  res.status(500).json({ message: 'Server error. Please try again.' })
})

const PORT = process.env.PORT || 5001
async function start() {
  await initializeUsers(pool)
  await initializeSessions(pool)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS expenses (
      id SERIAL PRIMARY KEY,
      description TEXT,
      amount INTEGER,
      category TEXT,
      payer TEXT
    )
  `)

  //[GenAI Use] Prompt: Create the database tables needed for roommate groups. 
  // Each group should have an ID, name, unique invite code, and user that created the group. 
  // Create a group_members table that associates users with groups and make sure each user
  // can only be added once to one specific group.
  //[GenAI Use] LLM Response Start
  await pool.query(`
    CREATE TABLE IF NOT EXISTS roommate_groups (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    invite_code TEXT UNIQUE NOT NULL,
    created_by INTEGER REFERENCES users(id))`)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS group_members (
    group_id INTEGER REFERENCES roommate_groups(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (group_id, user_id))`)
// [GenAI Use] LLM Response End
// [GenAI Use] It seems to properly initialize
// the roommate group databases and the necessary associations for group_members. 

  await pool.query('ALTER TABLE expenses ADD COLUMN IF NOT EXISTS group_id INTEGER REFERENCES roommate_groups(id)')
  await pool.query('ALTER TABLE expenses ADD COLUMN IF NOT EXISTS expense_date DATE')
  await pool.query('CREATE INDEX IF NOT EXISTS expenses_group_id_idx ON expenses(group_id)')
  await pool.query(`
  CREATE TABLE IF NOT EXISTS expense_splits (
    expense_id INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    share_amount INTEGER NOT NULL CHECK (share_amount >= 0),
    PRIMARY KEY (expense_id, user_id)
  )
`)
await pool.query(
  'CREATE INDEX IF NOT EXISTS expense_splits_user_id_idx ON expense_splits(user_id)'
)
  await initializePayments(pool)
  app.listen(PORT, () => console.log(`Server is running on port ${PORT}`))
}

start().catch(async err => {
  console.error('Database initialization failed:', err.code || err.name)
  await pool.end()
  process.exitCode = 1
})
