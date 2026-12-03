import { formatUSD } from './dashboardPreviewData'


export default function MemberBalances({ members, balances, username, loading, error, onRetry }) {
  return (
    <section className="dashboard-expenses member-balances" aria-labelledby="member-balances-heading" aria-busy={loading}>
      <div className="dashboard-expenses-header">
        <h2 id="member-balances-heading">Roommate balances</h2>
      </div>
      <p className="member-balances-description">Outstanding balances after shared expenses and recorded payments.</p>
      {loading ? <p className="member-balances-status" role="status">Loading roommate balances…</p>
        : error ? <p className="member-balances-status" role="alert">{error} <button onClick={onRetry}>Retry</button></p>
        : !members.length ? <p className="member-balances-status">Select or create a group to see roommate balances.</p>
        : <ul className="member-balances-list">
          {members.map(member => {
            const net = balances[member.username]?.net ?? 0
            const state = net > 0 ? 'credit' : net < 0 ? 'debt' : 'settled'
            return (
              <li className="member-balances-row" key={member.id}>
                <span className="member-balances-avatar" aria-hidden="true">{member.username.slice(0, 1).toUpperCase()}</span>
                <span className="member-balances-name">{member.username}{member.username === username && <span className="member-balances-you"> (you)</span>}</span>
                <strong className={'member-balances-amount member-balances-' + state}>
                  {net > 0 ? 'Owed ' + formatUSD(net) : net < 0 ? 'Owes ' + formatUSD(-net) : formatUSD(0)}
                </strong>
              </li>
            )
          })}
        </ul>}
    </section>
  )
}
