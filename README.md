# Our Budget

A private budget, no-online-shopping streak and loan payoff app for two people.

- Static web app: open it in Safari and use Share > Add to Home Screen.
- Data lives in a Supabase database. Row-level security lets only the listed members read or change anything.
- Sign in with an emailed code, then Face ID (passkeys). The app locks after 10 minutes in the background.
- No bank connections. Bank and card activity comes from CSV files you upload.

`config.js` holds the Supabase project URL and the anon (public) key, which are meant to be public.
The database setup script is kept outside this repository.
