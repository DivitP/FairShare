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

### Components

```mermaid
flowchart LR
  Browser["React dashboard"] -->|API requests| Vite["Vite development proxy"]
  Vite -->|Port 5001| API["Express"]
  API -->|Sessions and group records| DB[(PostgreSQL)]
  Browser -->|Selected group ID| Storage["Session storage"]
```

React remembers the selected group in the browser. Express checks the session cookie
and group membership in PostgreSQL before returning group expenses or spending insights.

### Saving an expense

```mermaid
sequenceDiagram
  actor User
  participant UI as React dashboard
  participant API as Express via Vite
  participant DB as PostgreSQL
  User->>UI: Enter an expense for the selected group
  UI->>API: POST /api/expenses
  API->>DB: Check the session and group membership
  alt Access granted and fields valid
    API->>DB: Save amount in cents and payer from the session
    API-->>UI: Return the saved expense
    UI->>API: GET /api/expenses for the group
    API->>DB: Read the group's expenses
    API-->>UI: Return the updated list
  else Access denied or invalid expense
    API-->>UI: Return an error
  end
```

After a save or refresh, the dashboard loads the group's expenses from the API.
It uses those rows and the group's members to calculate each roommate's balance.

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
