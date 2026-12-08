I built an open-source reliability engineering lab around a question that comes up in production reviews: what evidence earns a service its maturity rating?

The lab runs six synthetic banking APIs, a Backstage catalog, the community Tech Insights JSON rules engine, Prometheus, Grafana and PostgreSQL on a local Docker Compose network. A custom fact retriever combines live probes and request telemetry with catalog ownership, runbooks, deployment configuration and measured chaos results.

I injected HTTP 500 responses into the payment service for one minute. All 564 probes during the fault failed. At one reassessment, Prometheus measured 57.7% availability across the rolling two-minute traffic window, and Tech Insights failed the SLO check. The maturity score moved from 100 to 92. After cleanup, all 15 recovery probes succeeded. Once the failed requests aged out of the window, the score returned to 100 and the earlier regression remained in history.

The order service earned 91 out of 100 points and still landed in Silver. Injecting dependency unavailability exposed its missing circuit breaker, and its outage trial failed. Those are mandatory Gold gates. An engineer can open the scorecard, inspect the evidence and see exactly what to improve.

The legacy integration offers a different lesson. With no metrics endpoint, its availability is unknown. The portal shows that gap in coverage instead of assigning it a healthy default.

I also validated a rolling update of the payment workload in a separate Kind cluster. Its two replicas used readiness and liveness probes during the rollout.

This is an independent lab inspired by Spotify Soundcheck. It uses synthetic data, a two-minute demo SLO window and public open-source components. The short window makes changes observable during a demonstration. Real production objectives need representative traffic and longer measurement periods.

#SiteReliabilityEngineering #Backstage #PlatformEngineering #ChaosEngineering
