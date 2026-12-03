export function splitAmount(amount, count, index = 0) {
  if (count <= 0) throw new Error('Roommate count must be positive')
  const cents = Math.floor(amount / count)
  return index < amount % count ? cents + 1 : cents
}

// True when the expense's payer is a current member of the group. Expenses
// whose payer couldn't be matched to an account (or who left the group) can't
// be attributed to anyone, so they're kept out of balances and flagged instead.
export function hasKnownPayer(expense, memberIds) {
  return expense.payer_id != null && memberIds.has(expense.payer_id)
}

export function getExpenseShare(expense, userId, roommateCount, index = 0) {
  const share = splitAmount(expense.amount, roommateCount, index)
  const isPayer = expense.payer_id != null && expense.payer_id === userId
  return {
    direction: isPayer ? 'lent' : 'borrowed',
    amount: isPayer ? expense.amount - share : share,
  }
}

// members: [{ id, username }]. Balances are keyed by user ID.
export function calculateBalances(expenses, members, payments = []) {
  const memberIds = new Set(members.map(member => member.id))
  const balances = Object.fromEntries(
    members.map(member => [member.id, { paid: 0, share: 0, net: 0 }])
  )

  for (const expense of expenses) {
    if (!hasKnownPayer(expense, memberIds)) continue
    balances[expense.payer_id].paid += expense.amount
    for (const [index, member] of members.entries()) {
      balances[member.id].share += splitAmount(expense.amount, members.length, index)
    }
  }

  for (const person of Object.values(balances)) {
    person.net = person.paid - person.share
  }

  for (const payment of payments) {
    if (balances[payment.sender_id]) balances[payment.sender_id].net += payment.amount_cents
    if (balances[payment.recipient_id]) balances[payment.recipient_id].net -= payment.amount_cents
  }

  return balances
}
