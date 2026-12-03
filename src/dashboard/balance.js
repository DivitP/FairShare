export function splitAmount(amount, count, index = 0) {
  if (count <= 0) throw new Error('Roommate count must be positive')
  const cents = Math.floor(amount / count)
  return index < amount % count ? cents + 1 : cents
}

export function getExpenseShare(expense, username, roommateCount, index = 0) {
  const share = splitAmount(expense.amount, roommateCount, index)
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
    balances[expense.payer].paid += expense.amount
    for (const [index, person] of roommates.entries()) {
      balances[person].share += splitAmount(expense.amount, roommates.length, index)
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
