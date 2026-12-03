export function splitAmount(amount, count, index = 0) {
  if (count <= 0) throw new Error('Roommate count must be positive')
  const cents = Math.floor(amount / count)
  return index < amount % count ? cents + 1 : cents
}

export function getExpenseShare(expense, username, roommateCount, index = 0) {
 const hasParticipants = expense.participants?.length > 0
 const participant = expense.participants?.find(person => person.username === username)

  const share = hasParticipants
    ? (participant?.share_amount ?? 0)
    : splitAmount(expense.amount, roommateCount, index)

  const isPayer = expense.payer === username

  if (hasParticipants && !participant && !isPayer) {
    return { direction: 'not involved', amount: 0 }
  }

  return {
    direction: isPayer ? 'lent' : 'borrowed',
    amount: isPayer ? expense.amount - share : share
  }
}

export function calculateBalances(expenses, roommates, payments = []) {
  const balances = Object.fromEntries(
    roommates.map(person => [person, { paid: 0, share: 0, net: 0 }])
  )

 for (const expense of expenses) {
    if (balances[expense.payer]) { balances[expense.payer].paid += expense.amount }

    if (expense.participants?.length > 0) {
      for (const participant of expense.participants) {
        if (balances[participant.username]) { balances[participant.username].share += participant.share_amount}
      }
    } else {
      for (const [index, person] of roommates.entries()) {
        balances[person].share += splitAmount(
          expense.amount,
          roommates.length,
          index
        )
      }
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
