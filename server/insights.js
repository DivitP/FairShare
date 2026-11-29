// Spending totals for a group. Only rows in `expenses` are counted, so
// settle-up payments (stored separately in `payments`) never show up here.
async function getSpendingSummary(pool, groupId) {
  const [byCategory, byPayer] = await Promise.all([
    pool.query(
      `SELECT category, sum(amount)::float8 AS total, count(*)::int AS count
       FROM expenses WHERE group_id = $1
       GROUP BY category ORDER BY total DESC, category`,
      [groupId]
    ),
    pool.query(
      `SELECT payer, sum(amount)::float8 AS total, count(*)::int AS count
       FROM expenses WHERE group_id = $1
       GROUP BY payer ORDER BY total DESC, payer`,
      [groupId]
    )
  ])
  return {
    total: byCategory.rows.reduce((sum, row) => sum + row.total, 0),
    byCategory: byCategory.rows,
    byPayer: byPayer.rows
  }
}

function registerInsightsRoutes(app, pool, guards) {
  app.get('/api/groups/:groupId/insights/spending', ...guards, async (req, res) => {
    res.json(await getSpendingSummary(pool, req.groupId))
  })
}

module.exports = { getSpendingSummary, registerInsightsRoutes }
