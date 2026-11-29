export function splitAmount(amount, count) {
  if (count <= 0) throw new Error('Roommate count must be positive')
  return Math.round(amount / count)
}

export function getExpenseShare(expense, username, roommateCount) {
  const share = splitAmount(expense.amount, roommateCount)
  const isPayer = expense.payer === username
  return {
    direction: isPayer ? 'lent' : 'borrowed',
    amount: isPayer ? expense.amount - share : share,
  }
}

export function calculateBalances(expenses, roommates, payments = []) {
  const balances = Object.fromEntries(
    roommates.map(person => [person, { paid: 0, share: 0, net: 0 }])
  )

  for (const expense of expenses) {
    const share = splitAmount(expense.amount, roommates.length)
    balances[expense.payer].paid += expense.amount
    for (const person of roommates) {
      balances[person].share += share
    }
  }

  for (const person of Object.values(balances)) {
    person.net = person.paid - person.share
  }

  for (const payment of payments) {
    if (balances[payment.sender]) balances[payment.sender].net += payment.amount_cents
    if (balances[payment.recipient]) balances[payment.recipient].net -= payment.amount_cents
  }

  return balances
}
