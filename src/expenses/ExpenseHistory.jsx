import { useEffect, useRef, useState } from 'react'
import { formatUSD } from '../dashboard/dashboardPreviewData'
import { SEARCH_DEBOUNCE_MS, buildHistoryUrl, describeMatches, hasActiveFilters } from './historyFilters'

const emptyHistory = { groupId: null, expenses: [], categories: [], total: 0 }

export default function ExpenseHistory({ groupId, groupsLoading, groupsError }) {
  const [search, setSearch] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [category, setCategory] = useState('')
  const [history, setHistory] = useState(emptyHistory)
  const [loading, setLoading] = useState(Boolean(groupId))
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const latestRequest = useRef(0)

  useEffect(() => {
    const timer = setTimeout(() => setAppliedSearch(search.trim()), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [search])

  const filters = { q: appliedSearch, category }
  const requestKey = groupId + '|' + appliedSearch + '|' + category

// [GenAI Use] Prompt: "Role: senior React developer. Context: My roommate expense app has an expense history page where users can search expenses by description, filter by category, and switch between groups. Task: Write the useEffect that fetches the filtered history from /api/groups/:groupId/expenses whenever the group or filters change. Criteria: Cancel outdated requests and make sure a slow older response can never overwrite newer results or show another group's expenses."
// [GenAI Use] LLM Response Start
  useEffect(() => {
    if (!groupId) return
    const requestId = ++latestRequest.current
    const controller = new AbortController()
    const isCurrent = () => !controller.signal.aborted && requestId === latestRequest.current
    setLoading(true)
    setError('')
    async function load() {
      try {
        const response = await fetch(buildHistoryUrl(groupId, filters), { signal: controller.signal })
        const data = await response.json()
        if (!response.ok) throw new Error(data.message || 'Could not load expense history.')
        if (!Array.isArray(data.expenses)) throw new Error('Unexpected history response.')
        if (isCurrent()) {
          setHistory({
            groupId,
            expenses: data.expenses,
            categories: Array.isArray(data.categories) ? data.categories : [],
            total: Number.isInteger(data.total) ? data.total : data.expenses.length
          })
        }
      } catch (err) {
        if (isCurrent()) setError(err.message || 'Could not load expense history.')
      } finally {
        if (isCurrent()) setLoading(false)
      }
    }
    load()
    return () => controller.abort()
  }, [requestKey, retry])
// [GenAI Use] LLM Response End
// [GenAI Use] Reflection: I learned how to properly fetch the history from the endpoint, while filtering so slower older responses dont overwrite new ones

  function clearFilters() {
    setSearch('')
    setAppliedSearch('')
    setCategory('')
  }

  const filtered = hasActiveFilters(filters)
  const controlsActive = hasActiveFilters({ q: search, category })
  const hasGroupData = Boolean(groupId) && history.groupId === groupId
  const showInitialLoading = groupsLoading || (loading && !hasGroupData)
  const { expenses, total } = hasGroupData ? history : emptyHistory
  const categoryOptions = category && !history.categories.includes(category)
    ? [...history.categories, category] : history.categories
  const ready = !showInitialLoading && !groupsError && groupId && !error && hasGroupData

  return (
    <>
      <section className="dashboard-welcome">
        <div>
          <h1 id="dashboard-heading">Expense history</h1>
          <p>All saved expenses for your selected group, newest first.</p>
        </div>
      </section>
      <section className="dashboard-expenses" aria-labelledby="history-heading" aria-busy={loading}>
        <div className="dashboard-expenses-header">
          <h2 id="history-heading">Expenses</h2>
        </div>
        {groupId && !groupsError && (
          <div className="history-filters" role="search" aria-label="Filter expense history">
            <label className="history-filter">
              <span>Search descriptions</span>
              <input
                type="search"
                value={search}
                maxLength={100}
                placeholder="e.g. groceries"
                onChange={e => setSearch(e.target.value)}
              />
            </label>
            <label className="history-filter">
              <span>Category</span>
              <select value={category} onChange={e => setCategory(e.target.value)}>
                <option value="">All categories</option>
                {categoryOptions.map(name => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <button type="button" className="history-clear" onClick={clearFilters} disabled={!controlsActive}>
              Clear filters
            </button>
          </div>
        )}
        <div className="history-status">
          {showInitialLoading ? <p role="status">Loading expenses…</p>
            : groupsError ? <p>Choose Retry in the sidebar to reload your groups.</p>
            : !groupId ? <p>Create or join a group to view its history.</p>
            : error ? <p role="alert">{error} <button onClick={() => setRetry(n => n + 1)}>Retry</button></p>
            : !total ? <p>No expenses in this group yet.</p>
            : <p role="status" className="history-count">
                {loading ? 'Updating…' : describeMatches(expenses.length, total, filtered)}
              </p>}
          {ready && total > 0 && filtered && !expenses.length && !loading && (
            <p className="history-empty">
              No expenses match your filters. <button type="button" onClick={clearFilters}>Clear filters</button>
            </p>
          )}
        </div>
        {ready && expenses.length > 0 && (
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
