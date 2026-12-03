# FairShare

FairShare helps roommates keep track of who paid for what. If you cover groceries, add the receipt total once and everyone in your group can see their share. When someone pays you back, they can record it and both balances update.

## Run it locally

You'll need Node.js 24, npm, and a running PostgreSQL server. Make sure `createdb` and `psql` are on your PATH and your Postgres role can create tables in the app database.

```sh
git clone https://github.com/DivitP/FairShare.git
cd FairShare
npm ci
createdb fairshare
```

Skip the last line if you already have a `fairshare` database. If Postgres uses a different username from your computer, run `createdb -U YOUR_ROLE fairshare` and include that role in the connection URL below.

Start the API from the project folder. It creates the tables when it starts.

```sh
export DATABASE_URL='postgresql://localhost:5432/fairshare'
npm run server
```

Leave that terminal open. In a second terminal, run this from the same folder.

```sh
npm run dev
```

Open the URL Vite prints, usually `http://localhost:5173`. Vite forwards `/api` requests to Express on port `5001`. If the page loads but you can't sign in, check the API terminal first. A database login error usually means you need to change the credentials in `DATABASE_URL`. If you change the API port, update the proxy in [vite.config.mjs](vite.config.mjs) too.

## Try it with a roommate

1. Create an account and sign in. Click **+** next to **Your groups** to create a group. Give your roommate the six-character invite code so they can join from their account.
2. Select the group and click **Add expense**. Enter what you bought, how much it cost, the category, and the date. The form defaults to today's date. Everyone in the group can see the expense, and the person who added it can edit or delete it.
3. Open **Overview** to see who owes money and who's owed money. After you pay a roommate back, click **Pay** to record how much you sent them.
4. Open **Expenses** to find a purchase by description or category. **Insights** shows spending by payer and category, plus the group's contribution leaderboard.

## How it works

React handles the dashboard, Express handles the API, and PostgreSQL stores the group's expenses, shares, and payments.

### How a roommate fits into a group

![Class diagram showing how users, sessions, group memberships, expenses, and payments fit together](docs/diagrams/group-model.svg)

A `GroupMember` row connects one user to one group, so you can use the same account for more than one apartment. An expense is something you bought for the group. A payment records money one roommate paid back to another.

The `0..1` next to `RoommateGroup` is there because expenses saved before groups existed can still have no group. They stay in the database and only show up in a group view if they have a group ID.

FairShare keeps expense dates as calendar dates (`YYYY-MM-DD`), so changing time zones won't shift a purchase to another day. Older entries with no date show **Date unknown**.

### What happens when you add an expense

![Sequence diagram showing the dashboard saving an expense through Express and loading the updated expenses from PostgreSQL](docs/diagrams/save-expense.svg)

Say you spent $30 on groceries for three roommates, including yourself. When you hit **Add expense** and save, the dashboard sends `POST /api/expenses`. Express checks your session and group membership, then saves the purchase as 3,000 cents with you as the payer. The same database write saves a $10 share for each roommate in `expense_splits`. Someone who joins tomorrow won't pick up part of today's groceries.

After the save, the dashboard requests the group's expenses again and recalculates the balances. An expired session gets a `401`, a group you don't belong to gets a `404`, and invalid expense details get a `400`.

### Why we check the session on refresh

Your browser remembers which group you had open. To check who's signed in, React calls `GET /api/session` when you reload the dashboard. A saved username can outlast a login, so Express checks the session cookie against the database. If it expired, you land back on the sign-in page. [Session route](https://github.com/DivitP/FairShare/commit/e9bf463c8af50c4c2e26a69c9ac70c8c9ec714cf) · [Dashboard change](https://github.com/DivitP/FairShare/commit/5fe7c2d4c7a0c5403dabaf12fdaa35b67c7c9fc0)

### Why creating a group uses a transaction

When you create a group, you also need to become its first member. If saving the membership fails halfway through, you'd have a group you couldn't open. The first version did both inserts in one SQL statement. Now we wrap them in a transaction so we can retry if an invite code is taken and roll back if adding the member fails. [Original group endpoint](https://github.com/DivitP/FairShare/commit/e8db97eab072f992944a563de9036177cfaf7be2) · [Current code](server/groups.js)

## Build and test

Run `npm run build` to build the frontend into `dist/`. Run `npm test` for the unit and API tests. To include the database tests and run the two browser tests, create a separate test database once and run the following commands.

```sh
createdb fairshare_test
export TEST_DATABASE_URL='postgresql://localhost:5432/fairshare_test'
npx playwright install chromium
npm test && npm run test:e2e
```

The browser tests start their own API and Vite servers, so free up ports `5001` and `5173` first. They create fresh accounts and groups in the test database to check that an expense survives a refresh and that a roommate can join and find it.
