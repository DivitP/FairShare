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

### Class diagram — who belongs to a group and who paid?

The boxes represent the records FairShare stores. Each membership links one user
to one group. An expense records a purchase and its payer's username. A payment
records a settlement between two different members of the same group.

```mermaid
classDiagram
  direction TB
  class User {
    id : Integer
    username : String
  }
  class LoginSession {
    token_hash : String
    expires_at : Timestamp
  }
  class RoommateGroup {
    id : Integer
    name : String
    invite_code : String
  }
  class GroupMember {
    group_id : Integer
    user_id : Integer
  }
  class Expense {
    description : String
    amount : Integer
    category : String
    payer : String
    expense_date : Date
  }
  class Payment {
    sender_id : Integer
    recipient_id : Integer
    amount_cents : Integer
    payment_date : Date
  }
  User "1" -- "0..*" LoginSession : opens
  User "1" -- "0..*" GroupMember : holds membership
  RoommateGroup "1" -- "0..*" GroupMember : has members
  RoommateGroup "0..1" -- "0..*" Expense : groups purchases
  RoommateGroup "1" -- "0..*" Payment : records settlements
  GroupMember "2" -- "0..*" Payment : participates in
```

The `0..1` beside `RoommateGroup` allows for expenses saved before groups existed.
Every new expense requires a group. Both `Expense.amount` and `Payment.amount_cents`
store integer cents. The dashboard uses both when it calculates a member's balance.

### Sequence diagram — saving a shared expense

A signed-in roommate submits a valid expense for a group. Read downward. Solid
arrows show calls and dashed arrows show the values returned to the caller.

```mermaid
sequenceDiagram
  actor Roommate
  participant UI as Dashboard (React)
  participant API as API (Express)
  participant DB as PostgreSQL
  Roommate->>UI: Submit expense
  UI->>API: POST /api/expenses with form and groupId
  activate API
  API->>+DB: Look up unexpired session by token hash
  DB--)-API: User ID and username
  API->>+DB: Find group membership by group ID and user ID
  DB--)-API: Matching row count
  alt Member found
    API->>API: Validate fields and convert dollars to cents
    API->>+DB: Insert expense with signed-in username as payer
    DB--)-API: Saved expense row
    API--)UI: 200 OK with saved expense
  else No membership
    API--)UI: 404 Group not found
  end
  deactivate API
```

After a successful save, the dashboard fetches the group's expenses again and
updates the balance. A missing or expired session ends the request with `401`
before the membership check. Invalid expense fields return `400` before the insert.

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
