-- =============================================================================
-- BenchBridge — 0007: add the Bench Sales Manager role (enum value only)
-- Postgres can't use a new enum value in the same transaction that adds it,
-- so this runs on its own BEFORE 0008. Run each file separately in the SQL editor.
-- =============================================================================
alter type public.user_role add value if not exists 'manager';
