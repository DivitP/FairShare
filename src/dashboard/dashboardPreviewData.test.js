import assert from 'node:assert/strict'
import test from 'node:test'
import { formatUSD } from './dashboardPreviewData.js'

// [GenAI Use] Prompt: Add examples that check how formatUSD displays amounts stored in cents.
// [GenAI Use] LLM Response Start
test('formats cents as USD, including zero, negatives, and separators', () => {
  assert.equal(formatUSD(0), '$0.00')
  assert.equal(formatUSD(1), '$0.01')
  assert.equal(formatUSD(99), '$0.99')
  assert.equal(formatUSD(100), '$1.00')
  assert.equal(formatUSD(2667), '$26.67')
  assert.equal(formatUSD(-5300), '-$53.00')
  assert.equal(formatUSD(123456), '$1,234.56')
})
// [GenAI Use] LLM Response End
// [GenAI Use] Reflection: The 99-cent and 100-cent cases check the switch to a whole dollar. The last two also check the minus sign and comma.
