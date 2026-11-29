import { useEffect, useState } from 'react'
import { formatUSD } from '../dashboard/dashboardPreviewData'

export default function ExpenseHistory({ groupId, groupsLoading, groupsError }) {
  const [expenses, setExpenses] = useState([])
  const [loading, setLoading] = useState(Boolean(groupId))
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (!groupId) return
    const controller = new AbortController()
    setLoading(true)
    setError('')
    async function load() {
      try {
        const response = await fetch('/api/groups/' + groupId + '/expenses', { signal: controller.signal })
        const data = await response.json()
        if (!response.ok) throw new Error(data.message || 'Could not load expense history.')
        if (!Array.isArray(data.expenses)) throw new Error('Unexpected history response.')
        if (!controller.signal.aborted) setExpenses(data.expenses)
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message || 'Could not load expense history.')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    load()
    return () => controller.abort()
  }, [groupId, retry])

  return (
    <>
      <section className="dashboard-welcome">
        <div>
          <h1 id="dashboard-heading">Expense history</h1>
          <p>All saved expenses for your selected group, newest first.</p>
        </div>
      </section>
      <section className="dashboard-expenses" aria-labelledby="history-heading">
        <div className="dashboard-expenses-header">
          <h2 id="history-heading">Expenses {!loading && !error && groupId && <span className="dashboard-expense-count">{expenses.length}</span>}</h2>
        </div>
        <div className="history-status">
          {groupsLoading || loading ? <p role="status">Loading expenses…</p>
            : groupsError ? <p>Choose Retry in the sidebar to reload your groups.</p>
            : !groupId ? <p>Create or join a group to view its history.</p>
            : error ? <p role="alert">{error} <button onClick={() => setRetry(n => n + 1)}>Retry</button></p>
            : !expenses.length ? <p>No expenses in this group yet.</p> : null}
        </div>
        {!loading && !error && groupId && (
          <ul className="dashboard-expense-list">
            {expenses.map(expense => (
              <li className="dashboard-expense-row history-row" key={expense.id}>
                <div className="dashboard-expense-copy">
                  <h3>{expense.description}</h3>
                  <p>{expense.category} · Paid by {expense.payer}</p>
                </div>
                <span className="dashboard-expense-date">{expense.expense_date || 'Date unknown'}</span>
                <div className="dashboard-expense-share">
                  <span>Full amount</span>
                  <strong>{formatUSD(expense.amount)}</strong>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}
