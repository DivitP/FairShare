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

// [GenAI Use] Prompt: "Role: backend engineer proficient in NodeJS, Express and PostgreSQL. Context: My app stores shared group expenses in Postgres, and the expense history endpoint needs optional search and category filters. Task: Write functions that validate the q and category query parameters and build a parameterized SQL query for them. Criteria: Case-insensitive description search, exact category match, combine filters with AND, treat % and _ literally, reject repeated or overly long values, and keep sorting newest first."
// [GenAI Use] LLM Response Start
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

function escapeLike(value) {
  return value.replace(/[\\%_]/g, '\\$&')
}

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
// [GenAI Use] LLM Response End
// [GenAI Use] Reflection: I don't know SQL, but this AI response taught me some intuitions related to SQL including how to parameter and making search case-insesntitive. Also learned that % and __ means something in SQL so we have to look at those symbols literally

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
  attachExpenseParticipants,
  parseHistoryFilters,
  escapeLike,
  buildHistoryQuery,
  getExpenseHistory,
  registerExpenseHistoryRoute
}
