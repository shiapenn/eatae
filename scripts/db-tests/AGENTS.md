# Database test rules

- Privileged database safeguards run against a disposable Postgres that replays every repository migration over a shim mirroring hosted roles and default privileges; replayed functions, grants and policies were verified identical to hosted, so no hosted grant is widened for tests.

- CI matches active SQL names to the tool journal and replays no archived SQL. Lifecycle tests roll back synthetic JWT fixtures. Webhooks converge on purchase records; exports render fresh without absent ledgers.
