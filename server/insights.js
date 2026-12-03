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
    // Grouped by payer ID; the name is looked up for display. Rows whose payer
    // couldn't be matched keep their original text and are flagged.
    pool.query(
      `SELECT e.payer_id, coalesce(u.username, e.payer) AS payer,
              (e.payer_id IS NULL) AS unresolved,
              sum(e.amount)::float8 AS total, count(*)::int AS count
       FROM expenses e LEFT JOIN users u ON u.id = e.payer_id
       WHERE e.group_id = $1
       GROUP BY e.payer_id, coalesce(u.username, e.payer)
       ORDER BY total DESC, payer NULLS LAST`,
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
// Expenses are matched to members by payer_id. Expenses whose payer couldn't
// be matched, or who is no longer in the group, aren't ranked but are counted
// in `unranked` so the page can say so.
async function getContributionLeaderboard(pool, groupId) {
  const [ranked, unranked] = await Promise.all([
    pool.query(
      `SELECT u.id, u.username,
              coalesce(sum(e.amount), 0)::float8 AS total,
              count(e.id)::int AS count,
              rank() OVER (ORDER BY coalesce(sum(e.amount), 0) DESC)::int AS rank
       FROM group_members m
       JOIN users u ON u.id = m.user_id
       LEFT JOIN expenses e ON e.group_id = m.group_id AND e.payer_id = u.id
       WHERE m.group_id = $1
       GROUP BY u.id, u.username
       ORDER BY total DESC, u.username, u.id`,
      [groupId]
    ),
    pool.query(
      `SELECT count(*)::int AS count, coalesce(sum(e.amount), 0)::float8 AS total
       FROM expenses e
       LEFT JOIN group_members m ON m.group_id = e.group_id AND m.user_id = e.payer_id
       WHERE e.group_id = $1 AND m.user_id IS NULL`,
      [groupId]
    )
  ])
  return { members: ranked.rows, unranked: unranked.rows[0] }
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
