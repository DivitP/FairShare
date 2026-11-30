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

// Ranks the group's current members by how much they've paid for shared
// expenses. Members who haven't paid anything are included with 0, and
// members with the same total share a rank (1, 1, 3) and are listed by name.
async function getContributionLeaderboard(pool, groupId) {
  const { rows } = await pool.query(
    `SELECT u.id, u.username,
            coalesce(sum(e.amount), 0)::float8 AS total,
            count(e.id)::int AS count,
            rank() OVER (ORDER BY coalesce(sum(e.amount), 0) DESC)::int AS rank
     FROM group_members m
     JOIN users u ON u.id = m.user_id
     LEFT JOIN expenses e ON e.group_id = m.group_id AND e.payer = u.username
     WHERE m.group_id = $1
     GROUP BY u.id, u.username
     ORDER BY total DESC, u.username, u.id`,
    [groupId]
  )
  return { members: rows }
}

function registerInsightsRoutes(app, pool, guards) {
  app.get('/api/groups/:groupId/insights/spending', ...guards, async (req, res) => {
    res.json(await getSpendingSummary(pool, req.groupId))
  })
  app.get('/api/groups/:groupId/insights/leaderboard', ...guards, async (req, res) => {
    res.json(await getContributionLeaderboard(pool, req.groupId))
  })
}

module.exports = { getSpendingSummary, getContributionLeaderboard, registerInsightsRoutes }
