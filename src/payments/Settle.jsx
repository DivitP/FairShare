import { useRef, useState } from 'react'

export default function Settle({ groupId, members, username, onClose, onSaved }) {
  const [recipient, setRecipient] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(() => {
    const d = new Date()
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-')
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  const request = useRef(null)
  async function submit(event) {
    event.preventDefault()
    if (pending.current) return
    if (!/^\d+(\.\d{1,2})?$/.test(amount)) { setError('Enter an amount with at most two decimal places.'); return }
    const [dollars, cents = ''] = amount.split('.')
    const amountCents = Number(dollars)*100 + Number(cents.padEnd(2,'0'))
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > 2147483647) {setError('Enter a valid positive amount.');return}
    // [GenAI Use] Prompt summary: Prevent payment retries from creating duplicate records by reusing a request ID for the same payment details.
    // [GenAI Use] LLM Response Start
    const body = {recipientId:Number(recipient),amountCents,paymentDate:date}
    const signature = JSON.stringify(body)
    if (request.current?.signature !== signature) request.current = {signature,id:crypto.randomUUID()}
    pending.current = true
    // [GenAI Use] LLM Response End
    // [GenAI Use] Reflection: Reusing the ID lets the server recognize a retry. Tests checked that duplicate requests recorded one payment and changed payment details could not reuse that ID.
    setSaving(true)
    setError('')
    try {
      const response = await fetch('/api/groups/'+groupId+'/payments', {
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,requestId:request.current.id})
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message || 'Could not record payment.')
      onSaved()
    } catch(err) { setError(err.message || 'Could not confirm payment. Retry to check the same payment safely.') }
    finally { pending.current=false;setSaving(false) }
  }
  // [GenAI Use] Prompt summary: Create a settlement form with recipient, amount and date fields, loading/error states, and duplicate-submission protection.
  // [GenAI Use] LLM Response Start
  return <dialog className="modal-content group-dialog" aria-labelledby="settle-title"
    ref={node=>{if(node&&!node.open)node.showModal()}}
    onCancel={event=>{if(pending.current)event.preventDefault();else onClose()}}>
    <h2 id="settle-title">Record a payment</h2>
    <p>Record money you already paid outside FairShare. This does not transfer money.</p>
    <form onSubmit={submit} aria-busy={saving}>
      <label htmlFor="settle-recipient">Paid to</label>
      <select id="settle-recipient" required autoFocus disabled={saving} value={recipient} onChange={e=>setRecipient(e.target.value)}>
        <option value="">Select a roommate</option>
        {members.filter(m=>m.username!==username).map(m=><option key={m.id} value={m.id}>{m.username}</option>)}
      </select>
      <label htmlFor="settle-amount">Amount (USD)</label>
      <input id="settle-amount" type="number" min="0.01" max="21474836.47" step="0.01" required disabled={saving} value={amount} onChange={e=>setAmount(e.target.value)} />
      <label htmlFor="settle-date">Payment date</label>
      <input id="settle-date" type="date" required min="0001-01-01" max="9999-12-31" disabled={saving} value={date} onChange={e=>setDate(e.target.value)} />
      {error&&<p role="alert">{error}</p>}
      <div className="modal-actions">
        <button className="dashboard-action" type="button" disabled={saving} onClick={onClose}>Cancel</button>
        <button className="dashboard-action dashboard-action-primary" disabled={saving}>{saving?'Recording…':'Record payment'}</button>
      </div>
    </form>
  </dialog>
  // [GenAI Use] LLM Response End
  // [GenAI Use] Reflection: The labels make each field clear and disabling the controls prevents changes while saving. Built-UI tests checked recipient filtering, submitting the form and closing it after a successful payment.
}
