# MessMate · Office Mess

A Next.js app for office mess management. It includes the dashboard, transaction ledger, employee account history, duty roster, financial summary, CSV export, and Node.js API routes. Local development can use JSON files; Vercel deployment uses Postgres. It starts with empty records; no sample data is preloaded.

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Without `DATABASE_URL`, local development stores records in `data/mess.json` and accounts in `data/users.json`. With `DATABASE_URL`, both are stored in Postgres.

On first launch, set up the single admin account. The admin can update their name, email, and password from Settings → Admin profile, and create an employee with a full name, email, username, and initial password from Employee Accounts. Employees can also submit a separate signup request, which waits for admin approval. Once approved, employees can only see their own balance, ledger entries, and duty schedule. Set `MESSMATE_SESSION_SECRET` to a long random value before production deployment.

## API

- `GET /api/data` returns employee, transaction, and duty records.
- `POST /api/auth` sets up the first admin, registers an employee, or signs in through the selected role; `DELETE /api/auth` signs out.
- `PATCH /api/auth/profile` lets the signed-in admin update their profile and password.
- `GET /api/me` returns only the signed-in employee’s account entries and assigned duties.
- `PATCH` or `DELETE /api/employee-signups/:username` lets the admin approve or remove a pending employee signup.
- `POST /api/employees` creates an employee account and login.
- `PATCH` or `DELETE /api/employees/:index` renames or removes an employee.
- `POST /api/transactions` validates and saves a transaction.
- `PUT` or `DELETE /api/transactions/:index` edits or removes a transaction.
- `POST /api/duties` adds a dated duty, holiday, public holiday, leave, or other calendar entry.
- `PATCH`, `PUT`, or `DELETE /api/duties/:index` updates status, edits, or removes a schedule item.

## Deploy to Vercel

1. Push the project to GitHub and import it in Vercel as a Next.js project.
2. Create a Postgres database in Neon and copy its connection string. Use the pooled connection string for serverless deployments.
3. In Vercel → Project Settings → Environment Variables, add `DATABASE_URL` with that connection string and `MESSMATE_SESSION_SECRET` with a newly generated secret. Apply both to Production (and Preview if needed), then redeploy.
4. Open the Vercel URL and set up the admin account. The app creates its Postgres table automatically on first use.

The Postgres table stores the workspace and account records as JSONB. Vercel deployments require `DATABASE_URL`; the local JSON files are used only when running outside Vercel without a database URL. Local `data/mess.json` and `data/users.json` are not automatically copied to Neon.

Generate a session secret locally with `openssl rand -base64 48`. Keep `.env.local` and database credentials out of Git.
