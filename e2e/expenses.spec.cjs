const { test, expect } = require('@playwright/test')
const { randomUUID } = require('node:crypto')

async function signUp(page) {
  const username = randomUUID()
  const password = 'roommate-test'
  await page.goto('/')
  await page.getByRole('button', { name: 'Create an account' }).click()
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Create Account', exact: true }).click()
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Add Group' })).toBeVisible()
}

async function createGroup(page) {
  await page.getByRole('button', { name: 'Add Group' }).click()
  await page.getByRole('button', { name: 'Create group' }).click()
  await page.getByLabel('Group name').fill('Apartment')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  const code = await page.getByRole('dialog').locator('code').innerText()
  await page.getByRole('button', { name: 'Done' }).click()
  return code
}

async function addExpense(page, description, category) {
  await page.getByRole('button', { name: 'Add expense' }).click()
  await page.getByPlaceholder('Description').fill(description)
  await page.getByPlaceholder('Amount ($)').fill('12.50')
  await page.locator('.modal-content select').selectOption(category)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('heading', { name: description })).toBeVisible()
}

test('an expense survives a refresh', async ({ page }) => {
  await signUp(page)
  await createGroup(page)
  await addExpense(page, 'Milk', 'Groceries')
  await page.reload()
  const row = page.getByRole('listitem').filter({ hasText: 'Milk' })
  await expect(row).toContainText('$12.50')
})
