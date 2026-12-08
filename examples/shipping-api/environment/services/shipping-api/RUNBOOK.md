# shipping-api runbook

Quotes come from carrier-gateway. When it is slow or down, quotes return 503.

## Detection

The ShippingApiErrorBudgetBurn alert pages when more than 5% of quotes fail for 5 minutes.

## Recovery

1. Check carrier-gateway status.
2. If the gateway is healthy, restart shipping-api.
3. Confirm the error ratio drops in the SRE Ledger service page.
