# Supabase files

- `functions/<name>/index.ts`: Edge Functions. Every push to main that touches `supabase/` deploys all of them.
- `sql/*.sql`: SQL run once when the file is added or changed in a push. Keep every file safe to run twice.
- `config.toml`: per-function settings (JWT check).

The workflow is `.github/workflows/supabase-deploy.yml` and needs the repository secret `SUPABASE_ACCESS_TOKEN`.
To run one SQL file again by hand: GitHub, Actions, Supabase deploy, Run workflow, and type the file name.
