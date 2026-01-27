# GitHub Pages Setup

The site is deployed to **https://väikkäri.kaihola.fi/** via GitHub Actions (not branch-based deployment).

## How It Works

- **Workflow**: `.github/workflows/pages.yml` deploys on push to `main`
- **Artifact**: The entire repo root (`path: "."`) is uploaded as the Pages artifact
- **Custom domain**: `väikkäri.kaihola.fi` (Punycode: `xn--vikkri-buad.kaihola.fi`)
- **DNS**: CNAME record pointing to `akaihola.github.io`
- **HTTPS**: Enforced, certificate auto-provisioned by GitHub

## Key Files

- `.github/workflows/pages.yml` — The Actions-based deployment workflow

## Troubleshooting Custom Domain

If the site stops working after changes:

1. Check Pages config: 
   ```bash
   gh api repos/akaihola/itsalta/pages | jq '{cname, https_enforced, https_certificate}'
   ```

2. Verify DNS:
   ```bash
   dig xn--vikkri-buad.kaihola.fi CNAME +short
   ```
   Should show `akaihola.github.io.`

3. If certificate is missing, it auto-provisions in ~5-10 minutes

4. Enable HTTPS enforcement if needed:
   ```bash
   gh api -X PUT repos/akaihola/itsalta/pages --field https_enforced=true
   ```

## Known Issue: Tailscale MagicDNS

Tailscale's MagicDNS resolver (`100.100.100.100`) fails to resolve the punycode hostname `xn--vikkri-buad.kaihola.fi`. This means devices using Tailscale cannot access the site, while non-Tailscale devices work fine.

- **Affected**: Any device with Tailscale active (laptops, phones)
- **Not affected**: Devices without Tailscale
- **Diagnosis**: `dig` resolves correctly (it queries DNS directly), but `getent hosts` and browsers fail (they go through NSS/Tailscale)
- **Workaround**: Add `185.199.108.153 xn--vikkri-buad.kaihola.fi` to `/etc/hosts` on affected devices
- **Proper fix**: Configure split DNS in Tailscale admin to exclude `kaihola.fi` from MagicDNS, or file a bug with Tailscale

## Journal

- **2026-01-27**: Site wasn't reachable via HTTPS. Root cause: GitHub Pages had no SSL certificate provisioned (the `*.github.io` wildcard cert doesn't cover custom domains). Fix: configured custom domain in GitHub Pages settings, waited ~5 min for certificate provisioning (state went from `null` → `authorization_pending` → `approved`), then enabled `https_enforced`.
