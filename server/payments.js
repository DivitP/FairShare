// [GenAI Use] Context: This was a follow-up in chat. The agent read the existing Express server, PostgreSQL setup, session middleware and group-membership tables before implementing this task.
// [GenAI Use] Prompt: "Add payment storage and an authenticated endpoint. Validate sender, recipient, group membership, amount, and date."
// [GenAI Use] LLM Response Start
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
  await pool.query('ALTER TABLE payments ADD COLUMN IF NOT EXISTS request_id UUID')
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS payments_request_id_idx ON payments(sender_id, request_id)')
  await pool.query('CREATE INDEX IF NOT EXISTS payments_group_id_idx ON payments(group_id)')
}

function validDate(value) {
  if (typeof value !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function registerPaymentRoutes(app, pool, requireSession) {
  app.get('/api/groups/:groupId/payments', requireSession(pool), async (req, res) => {
    const groupId = Number(req.params.groupId)
    if (!Number.isSafeInteger(groupId) || groupId <= 0 || groupId > 2147483647) return res.status(400).json({message:'Invalid group ID.'})
    const members = await pool.query('SELECT u.id,u.username FROM users u JOIN group_members m ON m.user_id=u.id WHERE m.group_id=$1 ORDER BY u.username', [groupId])
    if (!members.rows.some(m => m.id === req.user.id)) return res.status(404).json({message:'Group not found.'})
    const payments = await pool.query(`SELECT p.id,p.sender_id,p.recipient_id,p.amount_cents,
      s.username AS sender, r.username AS recipient, to_char(p.payment_date,'YYYY-MM-DD') AS payment_date
      FROM payments p JOIN users s ON s.id=p.sender_id JOIN users r ON r.id=p.recipient_id
      WHERE p.group_id=$1 ORDER BY p.id DESC`, [groupId])
    res.json({members:members.rows,payments:payments.rows})
  })
  app.post('/api/groups/:groupId/payments', requireSession(pool), async (req, res) => {
    const groupId = Number(req.params.groupId)
    const { recipientId, amountCents, paymentDate, requestId } = req.body || {}
    const senderId = req.user.id
    if (requestId !== undefined && (typeof requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId))) {
      return res.status(400).json({message:'Invalid payment request ID.'})
    }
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
        `INSERT INTO payments(group_id,sender_id,recipient_id,amount_cents,payment_date,request_id)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (sender_id,request_id) DO NOTHING
         RETURNING id,group_id,sender_id,recipient_id,amount_cents,
         to_char(payment_date, 'YYYY-MM-DD') AS payment_date`,
        [groupId,senderId,recipientId,amountCents,paymentDate,requestId || null])
      if (!rows.length) {
        const previous = await pool.query(`SELECT id,group_id,sender_id,recipient_id,amount_cents,to_char(payment_date,'YYYY-MM-DD') AS payment_date FROM payments WHERE sender_id=$1 AND request_id=$2`, [senderId,requestId])
        const payment = previous.rows[0]
        if (payment.group_id !== groupId || payment.recipient_id !== recipientId || payment.amount_cents !== amountCents || payment.payment_date !== paymentDate) return res.status(409).json({message:'This request ID was already used for a different payment.'})
        return res.json({success:true,payment})
      }
      res.status(201).json({ success: true, payment: rows[0] })
    } catch (err) {
      if (err.code === '23503') return res.status(409).json({ message: 'Group membership changed. Please reload and try again.' })
      throw err
    }
  })
}
// [GenAI Use] LLM Response End
// [GenAI Use] Reflection: Taking the sender from the session avoids trusting a sender ID in the form. Temporary API tests checked outsiders, self-payments, bad amounts/dates, and concurrent retries; the same request was saved only once.

module.exports = { initializePayments, registerPaymentRoutes }
