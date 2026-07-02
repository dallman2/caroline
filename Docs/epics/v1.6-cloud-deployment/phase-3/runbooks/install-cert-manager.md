# Install cert-manager on Civo K3s

## 1. Add the Jetstack Helm repo
```bash
helm repo add jetstack https://charts.jetstack.io
helm repo update
```

## 2. Install cert-manager with CRDs
```bash
helm install cert-manager jetstack/cert-manager \
  --namespace cert-manager \
  --create-namespace \
  --set installCRDs=true
```

## 3. Verify installation
```bash
kubectl get pods -n cert-manager
```
Expected: `cert-manager`, `cert-manager-cainjector`, `cert-manager-webhook` all `Ready 1/1`.

## 4. Verify ClusterIssuers (after Helm chart install)
```bash
helm install caroline deploy/helm/caroline -f deploy/helm/caroline/values.prod.yaml -n caroline
kubectl get clusterissuer
```
Expected: `letsencrypt-staging` and `letsencrypt-prod` both show `READY: True`.

## 5. Test staging certificate
Wait ~1–2 minutes after the Helm install, then:
```bash
kubectl -n caroline get certificate -w
```
Expected: `caroline-tls` reaches `READY: True` with the staging issuer.

## 6. Promote to production
Edit the Ingress annotation from `letsencrypt-staging` to `letsencrypt-prod`:
```bash
kubectl -n caroline annotate ingress caroline-ingress \
  cert-manager.io/cluster-issuer=letsencrypt-prod --overwrite
```
Or re-run `helm upgrade` with the updated annotation.

Verify the production certificate:
```bash
curl -vI https://caroline.<NODE_IP>.sslip.io/health
```
The TLS handshake must show a Let's Encrypt production cert (issued by `R3` or `ISRG Root X1`), not a staging cert (issued by `(STAGING) Let's Encrypt`).

## Troubleshooting
- **Certificate stuck in Pending**: Check `kubectl -n caroline describe certificaterequest` and `kubectl -n cert-manager logs -l app=cert-manager`
- **ACME rate limits**: If you hit Let's Encrypt staging rate limits, wait or use the production issuer directly (only one cert per host per week)
- **HTTP-01 validation fails**: Ensure the Traefik ingress is reachable on port 80 from the internet; check Civo firewall rules
