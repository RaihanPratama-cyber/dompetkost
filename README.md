# DompetKost: Student Budget Planner

A monthly budget planner for Indonesian boarding-house students (*anak kos*), built for the **TechArenaX Vibe Coding Challenge, Season 01**.

- **Theme:** Empower People
- **Category:** Career & Work Productivity
- **Live demo:** https://raihanpratama-cyber.github.io/dompetkost/ (after deploy, see DEPLOY.md)
- **Demo presentation:** https://raihanpratama-cyber.github.io/dompetkost/demo/ (after deploy)

## The problem

Millions of Indonesian students live in rented kost rooms on a fixed monthly allowance. The money arrives once a month, but spending is daily and invisible: food, transport, data, photocopies. Most students only discover they are out of money when the money is already gone. Existing budgeting apps ask for accounts, bank connections, or subscriptions. DompetKost asks for none of that: open it, type what you spent, see how many days your money will last.

## What it does

- Monthly dashboard: income, expenses, balance, and a **days-of-money-left forecast** (balance divided by average daily spend so far)
- Add, edit, delete, filter, and search transactions (income/expense, categories, date, note)
- Monthly budgets per expense category, with a red bar and warning when spending passes the limit
- One savings goal with progress tracking
- Donut chart of spending by category + 6-month spending trend (canvas, no libraries)
- Data stays in the browser (localStorage); JSON export/import; one-click realistic demo data
- Responsive and accessible: labels on every input, keyboard navigation, visible focus states, `aria-live` summary

## Run it

No build step, no dependencies, no server. Any static host works.

```sh
python3 -m http.server 8000
# open http://127.0.0.1:8000/
```

## Tests

```sh
npm test   # node --test, 27 tests, 27 passing
```

All money logic lives in one pure module, `src/logic.js` (validation, summaries, budgets, forecast, goal, export/import), covered by `tests/logic.test.js`. The UI (`app.js`) is thin wiring over that module. See TEST_REPORT.md for the last run.

## Tech

Plain HTML, CSS, and JavaScript. No framework, no build step, no backend, no tracking, no account. Currency: Indonesian rupiah (Rp).

## AI tools used

Built with **Muse** (Meta's AI assistant) for code generation, review, and tests, with human direction, testing, and verification by the builder, as required/allowed by the challenge ("Build with AI").

## Author

Raihan Pratama, Politeknik Caltex Riau, Pekanbaru, Indonesia, reretm06@gmail.com
