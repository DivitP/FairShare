export const SEARCH_DEBOUNCE_MS = 300

export function hasActiveFilters({ q = '', category = '' } = {}) {
  return Boolean(q.trim() || category)
}

export function buildHistoryUrl(groupId, { q = '', category = '' } = {}) {
  const params = new URLSearchParams()
  if (q.trim()) params.set('q', q.trim())
  if (category) params.set('category', category)
  const query = params.toString()
  return '/api/groups/' + encodeURIComponent(groupId) + '/expenses' + (query ? '?' + query : '')
}

export function describeMatches(shown, total, filtered) {
  const noun = total === 1 ? 'expense' : 'expenses'
  if (!filtered) return `${total} ${noun}`
  return `${shown} of ${total} ${noun} match`
}
