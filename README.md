# FairShare

FairShare is a roommate expense app built with React, Express, and PostgreSQL.

## Requirements
- Node.js 24 LTS and npm.
- PostgreSQL running locally, with `psql` and `createdb` on your PATH.
- A PostgreSQL role that can connect and create tables in the app database.

## Install
```sh
git clone https://github.com/DivitP/FairShare.git
cd FairShare
npm ci
createdb fairshare
```
If your PostgreSQL role differs from your OS username, use `createdb -U ROLE fairshare`.
If the database already exists, skip `createdb`.

## Start the backend
```sh
export DATABASE_URL='postgresql://localhost:5432/fairshare'
npm run server
```
Supply your own PostgreSQL credentials in `DATABASE_URL` if required; never commit them.
The server creates its tables on startup and listens on port 5001.

## Start the frontend
In a second terminal, from the same project directory:
```sh
npm run dev
```
Open the URL printed by Vite (normally http://localhost:5173).
Vite forwards `/api` requests to port 5001; keep the backend on that port locally.
Create an account and sign in. Under **Your groups**, click **+** to create or join
a group. Select the group, then click **Add expense**.

## Build and troubleshoot
- `npm run build` produces the frontend in `dist/`; it does not start the API.
- Connection refused: check that PostgreSQL and the backend are running.
- Database authentication errors: check your role and `DATABASE_URL`.
- Port occupied: stop the conflicting process; changing API ports also requires updating `vite.config.mjs`.

## Groups and shared expenses
Signed-in users can create a group or join using its six-character invite code.
Select a group in the sidebar before adding expenses. Group members can view and add expenses. Only the payer can edit or delete an expense.
Joining the same group again does not duplicate membership.

Existing expenses from before group support are preserved with no group assigned.
They are excluded from the group views: there is no reliable way to infer their
original group. No existing rows are automatically reassigned or deleted.
The dashboard splits expenses among group members and shows what each person owes or is owed.
Open **Expenses** to search descriptions and filter by category. Open **Insights**
to see totals by payer and category and the contribution leaderboard.

New expenses require a group membership and a valid calendar date. Dates are
stored as PostgreSQL DATE values and returned as YYYY-MM-DD, without timezone
conversion. The form defaults to the user's local current date. Older expenses
without a known date remain NULL and display “Date unknown”; dates are not guessed.

## Architecture

The React dashboard remembers the selected group in browser session storage. In
development, Vite forwards its API requests to Express. Express reads and writes
the shared records in PostgreSQL.

### How a roommate fits into a group

![Class diagram showing how users, sessions, group memberships, expenses, and payments fit together](docs/diagrams/group-model.svg)

A `GroupMember` row connects one user to one group, so you can use the same account for more than one apartment. An expense is something you bought for the group. A payment records money one roommate paid back to another.

The `0..1` next to `RoommateGroup` is there because expenses saved before groups existed can still have no group. They stay in the database and only show up in a group view if they have a group ID.

### What happens when you add an expense

![Sequence diagram showing the dashboard saving an expense through Express and loading the updated expenses from PostgreSQL](docs/diagrams/save-expense.svg)

Say you spent $30 on groceries for three roommates, including yourself. When you hit **Add expense** and save, the dashboard sends `POST /api/expenses`. Express checks your session and group membership, then saves the purchase as 3,000 cents with you as the payer. The same database write saves a $10 share for each roommate in `expense_splits`. Someone who joins tomorrow won't pick up part of today's groceries.

After the save, the dashboard requests the group's expenses again and recalculates the balances. An expired session gets a `401`, a group you don't belong to gets a `404`, and invalid expense details get a `400`.

### Design decisions

**Restoring a session.** On refresh, React calls `GET /api/session`. Reading a
username from `sessionStorage` would save a request, but the browser can retain
that name after a session expires. Express checks the cookie against an unexpired
database session, and React shows the login page on a 401. Browser storage still
remembers which group was selected. [Original session route](https://github.com/DivitP/FairShare/commit/e9bf463c8af50c4c2e26a69c9ac70c8c9ec714cf) · [Original React change](https://github.com/DivitP/FairShare/commit/5fe7c2d4c7a0c5403dabaf12fdaa35b67c7c9fc0)

**Creating a group.** A new group needs its creator as a member. If two independent
writes save the group and then fail to add the member, the creator cannot access it.
The original group endpoint used one SQL statement for both inserts. The current
implementation in `server/groups.js` uses a transaction so it can also retry an
invite-code collision. If membership creation fails, PostgreSQL rolls back the group.
[Original group endpoint](https://github.com/DivitP/FairShare/commit/e8db97eab072f992944a563de9036177cfaf7be2)

## Tests

Run `npm test` for unit and API tests. To include the PostgreSQL integration
tests and both browser tests, create a separate local database once:

```sh
createdb fairshare_test
export TEST_DATABASE_URL='postgresql://localhost:5432/fairshare_test'
npx playwright install chromium
npm test && npm run test:e2e
```

The browser tests start the API and Vite automatically. Stop any development
servers on ports 5001 and 5173 first. The tests create new accounts and groups
on each run. Use the test database so your regular app data stays separate.
