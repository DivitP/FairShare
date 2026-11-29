async function initializePayments(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS payments (
    id SERIAL PRIMARY KEY,
    group_id INTEGER NOT NULL REFERENCES roommate_groups(id),
    sender_id INTEGER NOT NULL REFERENCES users(id),
    recipient_id INTEGER NOT NULL REFERENCES users(id),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    payment_date DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (sender_id <> recipient_id),
    FOREIGN KEY (group_id, sender_id) REFERENCES group_members(group_id, user_id),
    FOREIGN KEY (group_id, recipient_id) REFERENCES group_members(group_id, user_id)
  )`)
  await pool.query('CREATE INDEX IF NOT EXISTS payments_group_id_idx ON payments(group_id)')
}

function validDate(value) {
  if (typeof value !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function registerPaymentRoutes(app, pool, requireSession) {
  app.post('/api/groups/:groupId/payments', requireSession(pool), async (req, res) => {
    const groupId = Number(req.params.groupId)
    const { recipientId, amountCents, paymentDate } = req.body || {}
    const senderId = req.user.id
    if (!/^[1-9][0-9]*$/.test(req.params.groupId) || !Number.isSafeInteger(groupId) || groupId > 2147483647) {
      return res.status(400).json({ message: 'Invalid group ID.' })
    }
    if (!Number.isInteger(recipientId) || recipientId <= 0 || recipientId > 2147483647 || recipientId === senderId) {
      return res.status(400).json({ message: 'Choose another group member as the recipient.' })
    }
    if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > 2147483647) {
      return res.status(400).json({ message: 'Amount must be a positive integer number of cents.' })
    }
    if (!validDate(paymentDate)) {
      return res.status(400).json({ message: 'Enter a valid payment date (YYYY-MM-DD).' })
    }
    const members = await pool.query(
      'SELECT user_id FROM group_members WHERE group_id=$1 AND user_id IN ($2,$3)',
      [groupId, senderId, recipientId])
    if (!members.rows.some(member => member.user_id === senderId)) {
      return res.status(404).json({ message: 'Group not found.' })
    }
    if (!members.rows.some(member => member.user_id === recipientId)) {
      return res.status(400).json({ message: 'Recipient must belong to this group.' })
    }
    try {
      const { rows } = await pool.query(
        `INSERT INTO payments(group_id,sender_id,recipient_id,amount_cents,payment_date)
         VALUES ($1,$2,$3,$4,$5)
         RETURNING id,group_id,sender_id,recipient_id,amount_cents,
         to_char(payment_date, 'YYYY-MM-DD') AS payment_date`,
        [groupId,senderId,recipientId,amountCents,paymentDate])
      res.status(201).json({ success: true, payment: rows[0] })
    } catch (err) {
      if (err.code === '23503') return res.status(409).json({ message: 'Group membership changed. Please reload and try again.' })
      throw err
    }
  })
}

module.exports = { initializePayments, registerPaymentRoutes }
