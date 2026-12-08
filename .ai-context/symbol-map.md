# Symbol Map

## compose.own.yaml
Type: yaml

Exports:
- services
- volumes

Classes:
- service: postgres
- service: collector
- service: backstage
- service: ui
- service: db

Likely Purpose:
Docker Compose service definition.

## docker-compose.yml
Type: yaml

Exports:
- name
- services
- volumes
- x-bank
- x-probe

Classes:
- service: build
- service: postgres
- service: clearing-rail
- service: payment-service
- service: authentication-service
- service: order-service
- service: notification-service
- service: customer-service
- service: legacy-integration-service
- service: traffic
- service: control
- service: collector
- service: prometheus
- service: grafana
- service: backstage

Likely Purpose:
Docker Compose service definition.

## backstage/.yarnrc.yml
Type: yaml

Exports:
- enableImmutableInstalls
- enableTelemetry
- networkConcurrency
- nodeLinker

Likely Purpose:
Yaml source file.

## backstage/app-config.own.yaml
Type: yaml

Exports:
- app
- backend
- catalog
- organization

Likely Purpose:
Yaml source file.

## backstage/app-config.yaml
Type: yaml

Exports:
- app
- auth
- backend
- catalog
- organization
- permission

Likely Purpose:
Yaml source file.

## backstage/backstage.json
Type: json

Exports:
- version

Likely Purpose:
Json source file.

## backstage/package.json
Type: json

Exports:
- name
- private
- version
- packageManager
- workspaces
- devDependencies
- resolutions

Likely Purpose:
Json source file.

## backstage/rules.yaml
Type: yaml

Exports:
- techInsights

Likely Purpose:
Yaml source file.

## backstage/tsconfig.json
Type: json

Exports:
- extends
- include
- exclude
- compilerOptions

Likely Purpose:
Json source file.

## backstage/packages/app/package.json
Type: json

Exports:
- name
- version
- private
- bundled
- backstage
- scripts
- dependencies

Likely Purpose:
Json source file.

## backstage/packages/app/src/App.tsx
Type: typescript

Imports:
- @backstage/frontend-defaults
- @material-ui/icons/Assessment
- @material-ui/icons/FlashOn
- react-router-dom

Likely Purpose:
Typescript source file.

## backstage/packages/app/src/Dashboard.tsx
Type: typescript

Imports:
- react
- react
- react-router-dom

Exports:
- Dashboard()

Functions:
- useApi()
- useCallback()
- useEffect()
- useRef()
- useSearchParams()
- useState()

Likely Purpose:
Frontend hooks/API client.

## backstage/packages/app/src/index.tsx
Type: typescript

Imports:
- react-dom/client
- ./App

Likely Purpose:
Typescript source file.

## backstage/packages/backend/package.json
Type: json

Exports:
- name
- version
- private
- backstage
- main
- dependencies

Likely Purpose:
Json source file.

## backstage/packages/backend/src/history.ts
Type: typescript

Imports:
- @backstage/catalog-model
- @backstage-community/plugin-tech-insights-backend-module-jsonfc
- ./model

Exports:
- attachHistory()

Likely Purpose:
Frontend component/module.

## backstage/packages/backend/src/index.ts
Type: typescript

Imports:
- @backstage/backend-defaults
- ./retriever
- ./portal

Likely Purpose:
Typescript source file.

## backstage/packages/backend/src/model.test.ts
Type: typescript

Imports:
- node:assert/strict
- node:test
- ./model

Likely Purpose:
Typescript source file.

## backstage/packages/backend/src/model.ts
Type: typescript

Imports:
- node:fs

Exports:
- profileOf()
- score()
- definitions
- LEGACY_CHECKS
- legacyProfile
- retrieverId
- collectorUrl
- controlUrl
- maxAge

Likely Purpose:
Frontend component/module.

## backstage/packages/backend/src/portal.ts
Type: typescript

Imports:
- @backstage/catalog-client
- express
- express-promise-router
- ./model

Exports:
- reliabilityPlugin

Likely Purpose:
Frontend component/module.

## backstage/packages/backend/src/retriever.ts
Type: typescript

Imports:
- ./history
- @backstage/catalog-client
- @backstage/catalog-model
- @backstage-community/plugin-tech-insights-backend
- ./model

Exports:
- configuredServices()
- serviceReliability
- moduleReliability

Likely Purpose:
Frontend component/module.

## catalog/organization.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: Domain

Likely Purpose:
Kubernetes manifest.

## chaos/control.py
Type: python

Imports:
- asyncio
- json
- time
- uuid
- contextlib
- datetime
- pathlib
- typing
- httpx
- psycopg
- fastapi
- fastapi.responses
- prometheus_client
- psycopg.types.json
- pydantic

Classes:
- Run

Functions:
- stamp()
- db()
- history()
- lifespan()
- origin()
- set_fault()
- sample()
- probe()
- evidence()
- wait_for_boot()
- experiment()
- health()
- metrics()
- probe()
- state()
- run()
- stop()
- config()
- reset()
- facts()

Routes:
- GET /health
- GET /metrics
- GET /state
- POST /run
- POST /stop
- POST /config/{name}/{action}
- POST /reset
- GET /evidence/{name}

Likely Purpose:
Backend API route handlers.

## chaos/experiments/scenarios.json
Type: json

Exports:
- latency
- unavailable
- http500
- restart
- load

Likely Purpose:
Json source file.

## environments/demo/platform.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- service: network
- service: integrations
- kind: Platform

Likely Purpose:
Kubernetes manifest.

## environments/demo/services.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: ServiceReliability

Likely Purpose:
Kubernetes manifest.

## environments/template/platform.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- service: services
- service: network
- kind: Platform

Likely Purpose:
Kubernetes manifest.

## environments/template/catalog/teams.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: Group

Likely Purpose:
Kubernetes manifest.

## examples/shipping-api/compose.yaml
Type: yaml

Exports:
- name
- networks
- services

Classes:
- service: shipping-api
- service: shipping-traffic
- service: prometheus
- service: label-printer
- service: label-traffic
- service: default

Likely Purpose:
Docker Compose service definition.

## examples/shipping-api/app/server.py
Type: python

Imports:
- json
- os
- random
- sys
- threading
- time
- urllib.request
- http.server

Classes:
- Handler

Functions:
- observe()
- exposition()
- send()
- do_GET()
- log_message()
- traffic()

Likely Purpose:
Python module with class definitions.

## examples/shipping-api/environment/platform.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- service: services
- service: network
- service: integrations
- kind: Platform

Likely Purpose:
Kubernetes manifest.

## examples/shipping-api/environment/.trash/quotes-probe-20261208-015553/catalog-info.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: Component

Likely Purpose:
Kubernetes manifest.

## examples/shipping-api/environment/.trash/quotes-probe-20261208-015553/reliability.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: ServiceReliability

Likely Purpose:
Kubernetes manifest.

## examples/shipping-api/environment/catalog/teams.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: Group

Likely Purpose:
Kubernetes manifest.

## examples/shipping-api/environment/services/shipping-api/catalog-info.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: Component

Likely Purpose:
Kubernetes manifest.

## examples/shipping-api/environment/services/shipping-api/reliability.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: ServiceReliability

Likely Purpose:
Kubernetes manifest.

## examples/shipping-api/extra/label-printer/catalog-info.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: Component

Likely Purpose:
Kubernetes manifest.

## examples/shipping-api/extra/label-printer/reliability.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: ServiceReliability

Likely Purpose:
Kubernetes manifest.

## examples/shipping-api/prometheus/prometheus.yml
Type: yaml

Exports:
- global
- rule_files
- scrape_configs

Likely Purpose:
Yaml source file.

## examples/shipping-api/prometheus/rules.yml
Type: yaml

Exports:
- groups

Likely Purpose:
Yaml source file.

## infrastructure/grafana/dashboards/chaos.json
Type: json

Exports:
- uid
- title
- schemaVersion
- refresh
- time
- templating
- panels

Likely Purpose:
Json source file.

## infrastructure/grafana/dashboards/dependency.json
Type: json

Exports:
- uid
- title
- schemaVersion
- refresh
- time
- templating
- panels

Likely Purpose:
Json source file.

## infrastructure/grafana/dashboards/platform.json
Type: json

Exports:
- uid
- title
- schemaVersion
- refresh
- time
- templating
- panels

Likely Purpose:
Json source file.

## infrastructure/grafana/dashboards/service.json
Type: json

Exports:
- uid
- title
- schemaVersion
- refresh
- time
- templating
- panels

Likely Purpose:
Json source file.

## infrastructure/grafana/dashboards/slo.json
Type: json

Exports:
- uid
- title
- schemaVersion
- refresh
- time
- templating
- panels

Likely Purpose:
Json source file.

## infrastructure/grafana/provisioning/dashboards/provider.yml
Type: yaml

Exports:
- apiVersion
- providers

Likely Purpose:
Yaml source file.

## infrastructure/grafana/provisioning/datasources/source.yml
Type: yaml

Exports:
- apiVersion
- datasources

Likely Purpose:
Yaml source file.

## infrastructure/kubernetes/bank.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: Deployment

Likely Purpose:
Kubernetes manifest.

## infrastructure/prometheus/prometheus.yml
Type: yaml

Exports:
- global
- rule_files
- scrape_configs
- storage

Likely Purpose:
Yaml source file.

## infrastructure/prometheus/rules.yml
Type: yaml

Exports:
- groups

Likely Purpose:
Yaml source file.

## load-testing/traffic.py
Type: python

Imports:
- asyncio
- json
- os
- pathlib
- httpx

Functions:
- worker()
- main()

Likely Purpose:
Python source file.

## reliability/collect.py
Type: python

Imports:
- asyncio
- json
- math
- time
- datetime
- pathlib
- httpx
- yaml

Functions:
- get()
- number()
- recent()
- collect()
- record()

Likely Purpose:
Python source file.

## reliability/config.py
Type: python

Imports:
- __future__
- ipaddress
- json
- os
- re
- dataclasses
- pathlib
- typing
- urllib.parse
- yaml
- reliability.netguard
- reliability.netguard
- reliability.netguard

Classes:
- Issue
- Profile
- Prometheus
- ServiceConfig
- Platform
- _Reader

Functions:
- as_dict()
- snapshot()
- managed_allow_file()
- chaos_enabled()
- issue()
- get()
- resolve_env()
- load_check_catalog()
- load_profile()
- window_seconds()
- load_service()
- load_platform()

Likely Purpose:
Python module with class definitions.

## reliability/engine.py
Type: python

Imports:
- __future__
- urllib.parse
- httpx
- reliability.adapters
- reliability.config
- reliability.netguard

Classes:
- Context

Functions:
- redact()
- record()
- fetch()
- capabilities()
- evaluate()
- links()

Likely Purpose:
Python module with class definitions.

## reliability/manage.py
Type: python

Imports:
- __future__
- os
- re
- time
- pathlib
- typing
- yaml
- pydantic
- reliability.config
- reliability.netguard

Classes:
- Endpoints
- PromDraft
- Draft

Functions:
- documents()
- needed_hosts()
- build()
- writable()
- folder()
- save()
- load_draft()
- remove()

Likely Purpose:
Python module with class definitions.

## reliability/netguard.py
Type: python

Imports:
- __future__
- asyncio
- ipaddress
- socket
- dataclasses
- urllib.parse

Classes:
- Rule
- Guard

Functions:
- port_ok()
- parse_rule()
- static_check()
- check()

Likely Purpose:
Python module with class definitions.

## reliability/service.py
Type: python

Imports:
- __future__
- asyncio
- os
- time
- contextlib
- pathlib
- urllib.parse
- httpx
- fastapi
- reliability.config
- reliability.engine
- dataclasses
- reliability

Functions:
- current()
- lifespan()
- health()
- services()
- evidence()
- status()
- manage_info()
- manage_test()
- manage_get()
- manage_put()
- manage_delete()

Routes:
- GET /health
- GET /services
- GET /evidence/{name}
- GET /status
- GET /manage
- POST /manage/test
- GET /manage/services/{name}
- PUT /manage/services/{name}
- DELETE /manage/services/{name}

Likely Purpose:
Backend API route handlers.

## reliability/validate.py
Type: python

Imports:
- sys
- reliability.config
- reliability.service

Functions:
- main()

Likely Purpose:
Python source file.

## reliability/adapters/declared.py
Type: python

Functions:
- unavailable()
- run()

Likely Purpose:
Python source file.

## reliability/adapters/documentation.py
Type: python

Imports:
- re

Functions:
- unavailable()
- run()

Likely Purpose:
Python source file.

## reliability/adapters/openapi.py
Type: python

Functions:
- unavailable()
- run()

Likely Purpose:
Python source file.

## reliability/adapters/prometheus.py
Type: python

Imports:
- math
- httpx
- reliability.config

Functions:
- unavailable()
- query()
- run()
- alert()

Likely Purpose:
Python source file.

## reliability/adapters/runtime.py
Type: python

Functions:
- unavailable()
- run()
- exposition()
- probe()

Likely Purpose:
Python source file.

## reliability/adapters/__init__.py
Type: python

Imports:
- __future__
- dataclasses
- typing
- reliability.adapters

Classes:
- Adapter

Functions:
- capability_groups()

Likely Purpose:
Python module with class definitions.

## reliability/profiles/banking-demo.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: ScoringProfile

Likely Purpose:
Kubernetes manifest.

## reliability/profiles/service-basics.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: ScoringProfile

Likely Purpose:
Kubernetes manifest.

## scripts/baseline.py
Type: python

Imports:
- sys
- time
- httpx

Likely Purpose:
Python source file.

## scripts/lab.py
Type: python

Imports:
- argparse
- os
- re
- secrets
- shutil
- subprocess
- sys
- pathlib

Functions:
- compose()
- baseline()
- read_env()
- own()
- main()

Likely Purpose:
Python source file.

## services/app.py
Type: python

Imports:
- asyncio
- json
- os
- signal
- time
- uuid
- contextlib
- pathlib
- typing
- httpx
- fastapi
- fastapi.responses
- prometheus_client
- pydantic
- services.window

Classes:
- Fault

Functions:
- slo()
- lifespan()
- active()
- health()
- lookup()
- ready()
- metrics()
- fault()
- configure()
- restart()
- evidence()
- downstream()
- business()

Routes:
- GET /health
- GET /internal/lookup
- GET /ready
- GET /metrics
- POST /internal/fault
- POST /internal/slo/{action}
- POST /internal/restart
- GET /internal/evidence
- GET /v1/

Likely Purpose:
Backend API route handlers.

## services/window.py
Type: python

Imports:
- bisect
- time
- collections
- dataclasses
- prometheus_client

Classes:
- Second
- TrafficWindow

Functions:
- observe()
- publish()

Likely Purpose:
Python module with class definitions.

## services/authentication-service/catalog-info.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: Component

Likely Purpose:
Kubernetes manifest.

## services/authentication-service/profile.json
Type: json

Exports:
- name
- route
- dependency
- timeout_ms
- retries
- breaker
- defer
- ready
- structured
- metrics
- base_latency_ms
- failure_every
- slo
- rto_seconds
- rpo

Likely Purpose:
Json source file.

## services/customer-service/catalog-info.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: Component

Likely Purpose:
Kubernetes manifest.

## services/customer-service/profile.json
Type: json

Exports:
- name
- route
- dependency
- timeout_ms
- retries
- breaker
- defer
- ready
- structured
- metrics
- base_latency_ms
- failure_every
- slo
- rto_seconds
- rpo

Likely Purpose:
Json source file.

## services/legacy-integration-service/catalog-info.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: Component

Likely Purpose:
Kubernetes manifest.

## services/legacy-integration-service/profile.json
Type: json

Exports:
- name
- route
- dependency
- timeout_ms
- retries
- breaker
- defer
- ready
- structured
- metrics
- base_latency_ms
- failure_every
- slo
- rto_seconds
- rpo

Likely Purpose:
Json source file.

## services/notification-service/catalog-info.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: Component

Likely Purpose:
Kubernetes manifest.

## services/notification-service/profile.json
Type: json

Exports:
- name
- route
- dependency
- timeout_ms
- retries
- breaker
- defer
- ready
- structured
- metrics
- base_latency_ms
- failure_every
- slo
- rto_seconds
- rpo

Likely Purpose:
Json source file.

## services/order-service/catalog-info.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: Component

Likely Purpose:
Kubernetes manifest.

## services/order-service/profile.json
Type: json

Exports:
- name
- route
- dependency
- timeout_ms
- retries
- breaker
- defer
- ready
- structured
- metrics
- base_latency_ms
- failure_every
- slo
- rto_seconds
- rpo

Likely Purpose:
Json source file.

## services/payment-service/catalog-info.yaml
Type: yaml

Exports:
- apiVersion
- kind
- metadata
- spec

Classes:
- kind: Component

Likely Purpose:
Kubernetes manifest.

## services/payment-service/profile.json
Type: json

Exports:
- name
- route
- dependency
- timeout_ms
- retries
- breaker
- defer
- ready
- structured
- metrics
- base_latency_ms
- failure_every
- slo
- rto_seconds
- rpo

Likely Purpose:
Json source file.

## tests/acceptance_own.py
Type: python

Imports:
- json
- os
- shutil
- subprocess
- sys
- time
- urllib.error
- urllib.request
- pathlib
- client

Functions:
- step()
- ok()
- run()
- infra()
- lab_own()
- status_of()
- overview()
- checks()
- refreshed()
- prepare()
- main()
- verify()

Likely Purpose:
Python source file.

## tests/browser.py
Type: python

Imports:
- os
- re
- pathlib
- playwright.sync_api

Likely Purpose:
Python source file.

## tests/client.py
Type: python

Imports:
- json
- time
- urllib.error
- urllib.request

Functions:
- http()
- token()
- api()
- until()
- payment()
- check()

Likely Purpose:
Python source file.

## tests/controls.py
Type: python

Imports:
- json
- subprocess
- time
- urllib.error
- client

Functions:
- internal()
- report()

Likely Purpose:
Python source file.

## tests/feedback.py
Type: python

Imports:
- time
- client

Functions:
- main()
- degraded_sample()
- recovered_sample()

Likely Purpose:
Python source file.

## tests/persistence.py
Type: python

Imports:
- subprocess
- client

Likely Purpose:
Python source file.

## tests/smoke.py
Type: python

Imports:
- urllib.parse
- client

Functions:
- main()
- scrape_targets_ready()
- services_with_traffic()

Likely Purpose:
Python source file.

## tests/test_observations.py
Type: python

Imports:
- time
- unittest
- datetime
- httpx
- reliability.collect

Classes:
- Observations

Functions:
- query()
- test_missing_ambiguous_or_nonfinite_telemetry()
- test_zero_is_real_evidence()
- test_experiment_freshness_and_latest_failure()

Likely Purpose:
Python module with class definitions.

## tests/test_platform.py
Type: python

Imports:
- os
- tempfile
- textwrap
- unittest
- pathlib
- httpx
- reliability.config
- reliability.engine
- reliability.netguard
- reliability.manage
- reliability
- reliability
- reliability
- reliability

Classes:
- Env
- Config
- Network
- Adapters
- ServiceForm

Functions:
- load()
- cleanup()
- setUp()
- tearDown()
- env()
- test_valid_environment_has_no_issues()
- test_issue_names_file_field_and_value()
- test_unknown_profile_bad_selector_and_disallowed_host()
- test_literal_token_rejected_and_never_echoed()
- test_env_reference_supplies_secret_without_issue()
- test_demo_adapter_and_chaos_refused_outside_demo()
- test_custom_profile_from_environment()
- test_bad_profile_names_field()
- test_packaged_environments_are_valid()
- test_duplicate_service_reported()
- test_rules_refuse_everything_and_metadata()
- test_guard()
- test_static_check()
- prom_payload()
- setUp()

Likely Purpose:
Python module with class definitions.

## tests/test_window.py
Type: python

Imports:
- unittest
- unittest.mock
- prometheus_client
- services

Classes:
- TrafficWindowTests

Functions:
- test_mixed_outcomes_age_out_after_120_seconds()

Likely Purpose:
Python module with class definitions.
