# Database test rules

- Privileged database safeguards run against a disposable Postgres that replays every repository migration over a shim mirroring hosted roles and default privileges; replayed functions, grants and policies were verified identical to hosted, so no hosted grant is widened for tests.
