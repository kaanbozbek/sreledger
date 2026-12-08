# Kind deployment profile

This profile exercises the seven synthetic bank processes in a dedicated cluster. The Compose stack supplies the portal and its own assessment targets. Kubernetes results are independent validation evidence. Payment has two replicas, a zero-unavailable rolling update strategy and HTTP liveness and readiness probes. Services missing a readiness handler in the demo omit that probe here as well.

From the repository root, build the lab service image and use a separate kubeconfig. The commands below use a POSIX shell.

```sh
docker compose build control
export KUBECONFIG="$(mktemp -d)/banking-kubeconfig"
kind create cluster --name banking-reliability --kubeconfig "$KUBECONFIG" --wait 2m
kind load docker-image banking-reliability-service:local --name banking-reliability
kubectl --context kind-banking-reliability apply -f infrastructure/kubernetes/bank.yaml
kubectl --context kind-banking-reliability wait --for=condition=Available deployment --all --timeout=180s
kubectl --context kind-banking-reliability rollout restart deployment/payment-service
kubectl --context kind-banking-reliability rollout status deployment/payment-service --timeout=120s
kubectl --context kind-banking-reliability get pods -l app=payment-service
```

When finished, remove the optional cluster with `kind delete cluster --name banking-reliability`. This deletes the isolated cluster. [Kind quick start](https://kind.sigs.k8s.io/docs/user/quick-start/)
