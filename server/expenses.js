const MAX_FILTER_LENGTH = 100
async function attachExpenseParticipants(pool, expenses) {
  if (expenses.length === 0) return []

  const expenseIds = expenses.map(expense => expense.id)
  const { rows } = await pool.query(
    `SELECT es.expense_id, es.user_id, u.username, es.share_amount
     FROM expense_splits es
     JOIN users u ON u.id = es.user_id
     WHERE es.expense_id = ANY($1::int[])
     ORDER BY es.expense_id, es.user_id`,
    [expenseIds]
  )

  for (const expense of expenses) {
    expense.participants = rows.filter(row => row.expense_id === expense.id)
    .map(row => ({
        user_id: row.user_id,
        username: row.username,
        share_amount: row.share_amount
      }))
  }
  return expenses
}

  return expenses.map(expense => ({
    ...expense,
    participants: participantsByExpense.get(expense.id) || []
  }))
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
  const conditions = ['group_id = $1']
  if (q) {
    params.push('%' + escapeLike(q) + '%')
    conditions.push(`description ILIKE $${params.length} ESCAPE '\\'`)
  }
  if (category) {
    params.push(category)
    conditions.push(`category = $${params.length}`)
  }
  const text = `SELECT expenses.*, to_char(expense_date, 'YYYY-MM-DD') AS expense_date
     FROM expenses WHERE ${conditions.join(' AND ')}
     ORDER BY expenses.expense_date DESC NULLS LAST, expenses.id DESC`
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
    expenses: await attachExpenseParticipants(pool, expenses.rows),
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
  parseHistoryFilters,
  escapeLike,
  buildHistoryQuery,
  getExpenseHistory,
  registerExpenseHistoryRoute
}
