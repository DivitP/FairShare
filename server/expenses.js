const MAX_FILTER_LENGTH = 100

// Columns every expense response uses. `payer` is the payer's current username
// (looked up by payer_id), or the old text value when the payer couldn't be
// matched to an account. `payer_unresolved` flags those unmatched rows.
const EXPENSE_COLUMNS = `e.id, e.description, e.amount, e.category, e.group_id, e.payer_id,
       to_char(e.expense_date, 'YYYY-MM-DD') AS expense_date,
       coalesce(u.username, e.payer) AS payer,
       (e.payer_id IS NULL) AS payer_unresolved`
const EXPENSE_FROM = 'expenses e LEFT JOIN users u ON u.id = e.payer_id'

// Adds expenses.payer_id and fills it for older rows that only stored the
// payer's name. A row is only linked when the name matches exactly one member
// of the expense's group: first an exact username match, then a single
// case-insensitive match. Anything else keeps payer_id NULL (and its original
// text) so it can be reviewed instead of guessed.
async function migrateExpensePayers(pool) {
  await pool.query('ALTER TABLE expenses ADD COLUMN IF NOT EXISTS payer_id INTEGER REFERENCES users(id)')
  await pool.query('CREATE INDEX IF NOT EXISTS expenses_payer_id_idx ON expenses(payer_id)')
  await pool.query(`
    UPDATE expenses e SET payer_id = m.user_id
    FROM group_members m JOIN users u ON u.id = m.user_id
    WHERE e.payer_id IS NULL AND m.group_id = e.group_id AND u.username = e.payer`)
  await pool.query(`
    UPDATE expenses e SET payer_id = matches.user_id
    FROM (
      SELECT e2.id, min(m.user_id) AS user_id
      FROM expenses e2
      JOIN group_members m ON m.group_id = e2.group_id
      JOIN users u ON u.id = m.user_id
      WHERE e2.payer_id IS NULL AND lower(trim(u.username)) = lower(trim(e2.payer))
      GROUP BY e2.id
      HAVING count(*) = 1
    ) matches
    WHERE e.id = matches.id`)
  const { rows } = await pool.query('SELECT count(*)::int AS count FROM expenses WHERE payer_id IS NULL')
  if (rows[0].count) console.warn(`${rows[0].count} expense(s) have a payer that could not be matched to a group member.`)
}

// Reads the optional `q` (description search) and `category` filters from a
// query string. Blank values mean "no filter". Repeated or oversized values are
// rejected so the SQL below always receives a single short string.
function parseHistoryFilters(query = {}) {
  const filters = {}
  for (const name of ['q', 'category']) {
    const raw = query[name]
    if (raw === undefined) {
      filters[name] = ''
      continue
    }
    if (typeof raw !== 'string') return { error: `Use a single ${name} value.` }
    const value = raw.trim()
    if (value.length > MAX_FILTER_LENGTH) {
      return { error: `${name === 'q' ? 'Search' : 'Category'} must be ${MAX_FILTER_LENGTH} characters or fewer.` }
    }
    filters[name] = value
  }
  return { filters }
}

// Escapes LIKE wildcards so a search for "50%" matches the literal text.
function escapeLike(value) {
  return value.replace(/[\\%_]/g, '\\$&')
}

// Builds the history query for one group. Filters are combined with AND:
// a case-insensitive substring match on description and an exact category match.
function buildHistoryQuery(groupId, { q = '', category = '' } = {}) {
  const params = [groupId]
  const conditions = ['e.group_id = $1']
  if (q) {
    params.push('%' + escapeLike(q) + '%')
    conditions.push(`e.description ILIKE $${params.length} ESCAPE '\\'`)
  }
  if (category) {
    params.push(category)
    conditions.push(`e.category = $${params.length}`)
  }
  const text = `SELECT ${EXPENSE_COLUMNS}
     FROM ${EXPENSE_FROM} WHERE ${conditions.join(' AND ')}
     ORDER BY e.expense_date DESC NULLS LAST, e.id DESC`
  return { text, params }
}

// Returns the filtered expenses plus the group's unfiltered category list and
// total, so the UI can fill the category dropdown and show "x of y" counts.
async function getExpenseHistory(pool, groupId, filters) {
  const query = buildHistoryQuery(groupId, filters)
  const [expenses, summary] = await Promise.all([
    pool.query(query.text, query.params),
    pool.query(
      `SELECT category, count(*)::int AS count FROM expenses
       WHERE group_id = $1 GROUP BY category ORDER BY category`,
      [groupId]
    )
  ])
  return {
    expenses: expenses.rows,
    categories: summary.rows.map(row => row.category).filter(Boolean),
    total: summary.rows.reduce((sum, row) => sum + row.count, 0)
  }
}

function registerExpenseHistoryRoute(app, pool, guards) {
  app.get('/api/groups/:groupId/expenses', ...guards, async (req, res) => {
    const { filters, error } = parseHistoryFilters(req.query)
    if (error) return res.status(400).json({ message: error })
    res.json(await getExpenseHistory(pool, req.groupId, filters))
  })
}

module.exports = {
  MAX_FILTER_LENGTH,
  EXPENSE_COLUMNS,
  EXPENSE_FROM,
  migrateExpensePayers,
  parseHistoryFilters,
  escapeLike,
  buildHistoryQuery,
  getExpenseHistory,
  registerExpenseHistoryRoute
}
