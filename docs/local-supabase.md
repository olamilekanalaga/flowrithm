# Local Flowgrithm development

Run these commands from the repository root with Docker running. The Supabase CLI starts an isolated local project named `siteflow-saas-local`. It includes Postgres 17, Auth, the Data API, Storage, Realtime and Mailpit.

```sh
npx --yes supabase@3.6.0 start \
  --exclude imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor
npx --yes supabase@3.6.0 status
```

| Service | Local address |
| --- | --- |
| Flowgrithm | `http://localhost:3000` |
| Supabase API | `http://127.0.0.1:55321` |
| Postgres | `127.0.0.1:55322` |
| Mailpit | `http://127.0.0.1:55324` |

Copy `.env.example` to `.env.local`. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the local API URL and publishable key from `supabase status`. Then run `npm run dev`.

Signup, invitations and password reset deliver messages to Mailpit. The app sends an explicit redirect URL ending in `/auth/confirm?next=…` so the local email templates can add the verification token and action type. Open each message in Mailpit and follow its link using the same host you used to open the app.

Apply the current migrations to the disposable local database and run an SQL verification file with these commands. The reset clears local rows.

```sh
npx --yes supabase@3.6.0 db reset --no-seed
npx --yes supabase@3.6.0 db query --file scripts/test-access-control.sql
```

Use `npx --yes supabase@3.6.0 stop` to stop the local containers and retain their data.
