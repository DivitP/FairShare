import { useEffect, useState } from 'react'
import { formatUSD } from '../dashboard/dashboardPreviewData'

export default function ContributionLeaderboard({ groupId, refresh, currentUserId }) {
  const [members, setMembers] = useState(null)
  const [unranked, setUnranked] = useState(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (!groupId) return
    const controller = new AbortController()
    setError('')
    fetch('/api/groups/' + groupId + '/insights/leaderboard', { signal: controller.signal })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.message || 'Could not load the leaderboard.')
        return data
      })
      .then(data => {
        if (controller.signal.aborted) return
        setMembers(data.members)
        setUnranked(data.unranked?.count ? data.unranked : null)
      })
      .catch(err => { if (!controller.signal.aborted) setError(err.message || 'Could not load the leaderboard.') })
    return () => controller.abort()
  }, [groupId, refresh, retry])

  return (
    <section className="dashboard-expenses insights-card" aria-labelledby="leaderboard-heading">
      <div className="dashboard-expenses-header">
        <h2 id="leaderboard-heading">Contribution leaderboard</h2>
      </div>
      <div className="insights-status">
        {error ? <p role="alert">{error} <button onClick={() => setRetry(n => n + 1)}>Retry</button></p>
          : !members ? <p role="status">Loading leaderboard…</p>
          : !members.length ? <p>No members in this group yet.</p> : null}
      </div>
      {!error && members?.length > 0 && (
        <ol className="leaderboard-list">
          {members.map(member => (
            <li key={member.id} className={'leaderboard-row' + (member.id === currentUserId ? ' leaderboard-me' : '')}>
              <span className="leaderboard-rank" aria-label={'Rank ' + member.rank}>#{member.rank}</span>
              <span className="insights-label">{member.username}{member.id === currentUserId && ' (you)'}</span>
              <span className="insights-meta">{member.count} {member.count === 1 ? 'expense' : 'expenses'}</span>
              <strong>{formatUSD(member.total)}</strong>
            </li>
          ))}
        </ol>
      )}
      {!error && unranked && (
        <p className="payer-review-note leaderboard-unranked" role="note">
          {unranked.count === 1 ? '1 expense' : unranked.count + ' expenses'} ({formatUSD(unranked.total)}) {unranked.count === 1 ? "isn't" : "aren't"} ranked
          because the payer isn't a current group member.
        </p>
      )}
    </section>
  )
}
