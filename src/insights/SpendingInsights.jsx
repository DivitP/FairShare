import { useEffect, useState } from 'react'
import { formatUSD } from '../dashboard/dashboardPreviewData'
import ContributionLeaderboard from './ContributionLeaderboard'

function Breakdown({ title, rows, labelKey, total }) {
  return (
    <section className="dashboard-expenses insights-card" aria-labelledby={'insights-' + labelKey}>
      <div className="dashboard-expenses-header">
        <h2 id={'insights-' + labelKey}>{title}</h2>
      </div>
      <ul className="insights-list">
        {rows.map(row => {
          const share = total ? Math.round((row.total / total) * 100) : 0
          return (
            <li key={row[labelKey]} className="insights-row">
              <div className="insights-row-top">
                <span className="insights-label">{row[labelKey]}</span>
                <strong>{formatUSD(row.total)}</strong>
              </div>
              <div className="insights-bar" aria-hidden="true"><span style={{ width: share + '%' }} /></div>
              <span className="insights-meta">{share}% · {row.count} {row.count === 1 ? 'expense' : 'expenses'}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export default function SpendingInsights({ groupId, groupsLoading, groupsError, username }) {
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(Boolean(groupId))
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [refresh, setRefresh] = useState(0)

  // Expenses can change in another tab, so reload when the page comes back into view.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') setRefresh(n => n + 1) }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  useEffect(() => {
    if (!groupId) return
    const controller = new AbortController()
    if (!summary) setLoading(true)
    setError('')
    fetch('/api/groups/' + groupId + '/insights/spending', { signal: controller.signal })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.message || 'Could not load spending insights.')
        return data
      })
      .then(data => { if (!controller.signal.aborted) setSummary(data) })
      .catch(err => { if (!controller.signal.aborted) setError(err.message || 'Could not load spending insights.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
    // summary is only read to skip the spinner on background refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId, retry, refresh])

  let status = null
  if (groupsLoading || loading) status = <p role="status">Loading insights…</p>
  else if (groupsError) status = <p>Choose Retry in the sidebar to reload your groups.</p>
  else if (!groupId) status = <p>Create or join a group to see where the money goes.</p>
  else if (error) status = <p role="alert">{error} <button onClick={() => setRetry(n => n + 1)}>Retry</button></p>
  else if (!summary?.total) status = <p>No expenses in this group yet. Add one to see a breakdown.</p>

  return (
    <>
      <section className="dashboard-welcome">
        <div>
          <h1 id="dashboard-heading">Insights</h1>
          <p>Where your group's money is going.{!status && <> Total spent: <strong>{formatUSD(summary.total)}</strong></>}</p>
        </div>
      </section>
      {status ? <div className="insights-status">{status}</div> : (
        <>
          <div className="insights-grid">
            <Breakdown title="By category" rows={summary.byCategory} labelKey="category" total={summary.total} />
            <Breakdown title="By payer" rows={summary.byPayer} labelKey="payer" total={summary.total} />
          </div>
          <ContributionLeaderboard groupId={groupId} refresh={refresh} currentUser={username} />
        </>
      )}
    </>
  )
}
