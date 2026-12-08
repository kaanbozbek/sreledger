# Payment Platform operations

Inspect the request rate, error fraction and p95 on the Individual Service Health dashboard.

## Dependencies

Check authentication-service using its catalog relation and the Dependency Performance dashboard.


## Recovery

Restore healthy behavior in Chaos Lab, confirm /health returns 200, then wait for a full two-minute SLI window. Re-run the failed experiment and reassess.
