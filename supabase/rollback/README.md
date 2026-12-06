# spec-08 hosted-DB rollback (2026-12-04)

Rolls the hosted project `loqdhaaquzipsbmsqfqy` back to the exact pre-push state
captured in `pre-push-state-20261204.json` (last migration then: `20261203000001`).

## What push changed
- `20261204000001_spec08_qa_security_key_rotation.sql` — replaced `get_pii_encryption_key_for_version`,
  added `get_active_pii_key_version` + `rotate_profiles_pii_key_version`, rewrote `get_my_profile`/`provision_profile`.
- `20261204000002_spec08_single_session_and_mfa.sql` — new table `user_active_sessions`, 10 new/replaced
  session+MFA functions, rewritten `get_my_profile`/`provision_profile`/`current_user_role`/`is_active_profile`,
  new `profiles_select_own`/`profiles_update_own` policies.

## Rollback (single transaction, restores captured bodies/ACLs/policies)
```pwsh
$dbPass = (Get-Content .env | Select-String "^DB_PASSWORD=") -replace "^DB_PASSWORD=",""
$dbUrl = "postgresql://postgres.loqdhaaquzipsbmsqfqy:$dbPass@aws-1-ap-northeast-1.pooler.supabase.com:6543/postgres"
npx supabase db execute --yes --remote $dbUrl -f supabase/rollback/rollback-20261204-spec08.sql
npx supabase migration repair --yes --status reverted 20261204000001 20261204000002 --remote $dbUrl
```

## Verify after rollback
`SELECT version FROM supabase_migrations.schema_migrations ORDER BY version DESC LIMIT 1;`
should read `20261203000001`, and `public.claim_active_session` should no longer exist.
