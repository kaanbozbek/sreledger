# Chaos Lab

The coordinator accepts a checked-in service name, one of five scenarios and a duration of 3–60 seconds. It allows one experiment at a time. Each trial measures synthetic business requests for a baseline, the injection interval and a recovery sample. The result contains the target, UTC start/end, hypothesis, requested duration, verdict and per-phase request count, success fraction and nearest-rank p95 latency. Inspect the authenticated `/api/reliability/chaos` response for full reports.

| Scenario | Injection | Passing evidence |
|---|---|---|
| Latency | The selected service requests a 500 ms delay from its actual downstream lookup | At least 95% acceptance before, during and after |
| Dependency unavailability | The selected service connects to a closed port on its configured dependency | At least 95% acceptance in all phases. Retry attempts and short circuits are measured separately |
| HTTP 500 | Every business request to the target returns HTTP 500 during the trial | Healthy baseline, zero successful probes during injection, at least 95% success after cleanup |
| Container restart | The target exits through SIGTERM. Compose restarts its PID 1 | A new boot has the previous shutdown marker, answers within its RTO and recovers to at least 95% acceptance |
| Increased load | Four local probe workers run concurrently alongside baseline traffic | At least 95% success in all phases. Compare measured requests/second between phases |

Baseline and recovery samples last about 1.5 seconds each. In the latency, outage and load scenarios eight consecutive failed probes abort the injection. HTTP 500 intentionally expects errors. The run always attempts cleanup and records an error when cleanup cannot reach the service. Fault leases also expire locally using a monotonic deadline. Emergency stop signals the active job and clears faults on every reachable service. Reset additionally restores effective SLO overrides. Process-local counters reset on restart. A boot marker is local to the container and survives process restart. A new container starts with a fresh writable layer.

The two most resilient services accept deferred synthetic requests when a dependency times out. Check the business response to distinguish completed and deferred work. The lab never commits a real payment. A successful HTTP 500 experiment confirms the fault was visible and cleanup succeeded. The availability SLO can still fail while that trial is marked successful.

Only the service constructors can supply a target address. Operator input cannot supply a URL, port, shell command, Docker command or arbitrary manifest. No container mounts the Docker socket. The cluster profile is a separate probe and rollout demonstration. The experiment coordinator controls the Compose services only.
