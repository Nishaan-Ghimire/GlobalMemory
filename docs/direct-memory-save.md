# Direct memory saves

As of 2026-11-02, memories and assistant edits save immediately and become available to other permitted connections without review. Read-only credentials still cannot write. Workspace/project restrictions, revocation, source attribution and optimistic version checks remain enforced in PostgreSQL.

`20261102010000_direct_memory_save.sql` is additive. It changes the default to `confirmed`, confirms assistant writes, normalizes legacy `proposed` writes/imports through a trigger, and promotes queued memories with a new revision. Existing content, sources, timestamps of creation and old snapshots are retained. Archived memories stay archived. The internal `confirmed` status means saved; the UI displays Saved. Historical proposed revisions remain available as Previously queued.

The review navigation and queue are removed. Existing review URLs redirect to Memories. Archive/restore, import previews, email verification and OAuth permission consent remain separate actions.

Before deployment, run SQL authorization/transaction tests, the populated migration test, transport tests, lint, typecheck and a production build. Back up the explicitly selected production database before applying the migration. Apply it before the app release so saves cannot enter a hidden queue. Rollback requires both application and behavior planning; deploying an older app alone does not restore review semantics.
