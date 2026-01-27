## GitHub Pages

The site is deployed to **https://vaikkari.kaihola.fi/** via GitHub Actions (not branch-based deployment).

### How It Works
- **Workflow**: `.github/workflows/pages.yml` deploys on push to `main`
- **Artifact**: The entire repo root (`path: "."`) is uploaded as the Pages artifact
- **Custom domain**: `vaikkari.kaihola.fi`
- **DNS**: CNAME record pointing to `akaihola.github.io`
- **HTTPS**: Enforced, certificate auto-provisioned by GitHub

### Key Files
- `CNAME` — Required in the repo root. Since the workflow uploads `"."` as the artifact, this file is included in the deployment and tells GitHub Pages the custom domain.
- `.github/workflows/pages.yml` — The Actions-based deployment workflow.

### Troubleshooting Custom Domain
If the site stops working after changes:
1. Verify `CNAME` file exists in repo root with content `vaikkari.kaihola.fi`
2. Check DNS: `dig vaikkari.kaihola.fi CNAME +short` → should show `akaihola.github.io.`
3. Check Pages config: `gh api repos/akaihola/itsalta/pages | jq '{cname, https_enforced, https_certificate}'`
4. If certificate is missing, it auto-provisions in ~5-10 minutes after the CNAME is set
5. Enable HTTPS enforcement: `gh api -X PUT repos/akaihola/itsalta/pages --field https_enforced=true`

### Journal
- **2026-01-27**: Site wasn't reachable via HTTPS. Root cause: no `CNAME` file in the repo, so GitHub Pages had no SSL certificate provisioned (the `*.github.io` wildcard cert doesn't cover custom domains). Fix: added `CNAME` file, pushed, waited ~5 min for certificate provisioning, then enabled `https_enforced`.

## Tailscale DNS — Known Limitations with CNAME Records

### The Problem

**Tailscale Split DNS does not recursively resolve CNAME records.** If you use CNAME records in a domain configured for Split DNS in Tailscale, those records will be **broken for glibc-based resolvers** (affecting `curl`, browsers, most Linux apps).

**Why this happens:**
- When MagicDNS (100.100.100.100) forwards a query to your Split DNS nameserver (e.g., Gandi), it gets back a CNAME record
- MagicDNS does not recursively resolve the CNAME target — it returns just the bare CNAME to the client
- glibc's `getaddrinfo()` and most application resolvers cannot use a CNAME without A/AAAA records
- `dig` works fine because it does client-side CNAME following, but apps don't

**Example:**
```bash
dig vaikkari.kaihola.fi @100.100.100.100 A
# Returns: vaikkari.kaihola.fi. 300 IN CNAME akaihola.github.io.
# (no A records in response)

dig vaikkari.kaihola.fi @8.8.8.8 A
# Returns: vaikkari.kaihola.fi. 300 IN CNAME akaihola.github.io.
#          akaihola.github.io. 3600 IN A 185.199.108.153
#          (+ 3 more A records)
```

### Affected Use Cases

- Public services via CNAME to GitHub Pages, CDNs, etc.
- Internal services via CNAME to other hostnames
- Any CNAME target inside or outside your Tailscale network
- Applies to **all** platforms (Linux, macOS, Windows, iOS, Android)

### Known Tailscale Issues

This is a **confirmed, unresolved bug** in Tailscale. Related issues:

- **[tailscale/tailscale#8294](https://github.com/tailscale/tailscale/issues/8294)** — "Split DNS resolves addresses inconsistently" (Jun 2023). Exact same CNAME recursion problem.
- **[tailscale/tailscale#16884](https://github.com/tailscale/tailscale/issues/16884)** — "Race condition with Tailscale DNS when resolving records that are different between local and global DNS (CNAME)" (Aug 2025). Reports that MagicDNS sometimes returns inconsistent results for CNAME targets, sometimes public IPs instead of private IPs.
- **[tailscale/tailscale#7650](https://github.com/tailscale/tailscale/issues/7650)** — Feature request for better CNAME support (Mar 2023).

### Workarounds

**Option 1: Replace CNAMEs with A records** (recommended if you control the nameserver)
- Edit your DNS zone (e.g., Gandi) and replace CNAME records with direct A/AAAA records
- Example: instead of `vaikkari CNAME akaihola.github.io`, use:
  ```
  vaikkari A 185.199.108.153
  vaikkari A 185.199.109.153
  vaikkari A 185.199.110.153
  vaikkari A 185.199.111.153
  ```
- **Downside**: If the target service changes IPs, you must update manually

**Option 2: Remove Split DNS for the affected domain**
- In Tailscale admin, remove the Split DNS entry for `kaihola.fi`
- Let MagicDNS fall back to your global nameserver(s) (e.g., `8.8.8.8`)
- Your Tailscale-local services will need real A/AAAA DNS records pointing to their Tailscale IPs (100.x.x.x) in your authoritative nameserver
- **Benefit**: Full recursive resolution works; all CNAME chains resolve correctly
- **Requirement**: You must have A records for all your services, can't rely on MagicDNS names alone

**Option 3: Wait for Tailscale to fix it**
- These issues have been open 2+ years with no resolution
- Not recommended for production use if you need CNAME records

### Current Setup

As of 2026-01-27, `kaihola.fi` **does use Split DNS in Tailscale**, and you **have CNAME records**:
- `vaikkari.kaihola.fi` → CNAME to `akaihola.github.io` (GitHub Pages)
- `album.antti.kaihola.fi` → CNAME to `endo.ambitone.com` (personal server)
- (and others)

**Impact**: These subdomains will not resolve correctly when using Tailscale on your machine. They work fine on external networks (outside your Tailscale). To access them via Tailscale, you would need to either:
1. Apply Option 1 or 2 above
2. Temporarily disable Tailscale MagicDNS when accessing these services
3. Add manual `/etc/hosts` entries (not scalable)

## Running Tests

To run the DOCX stats test, use:

```bash
uv run tests/test_docx_stats.py
```

## Code Guidelines

### Browser Compatibility
**Modern browser technologies policy**: Always use the most modern and powerful browser technologies (Firefox 144+, Chrome 131+) when it helps make the code more concise, powerful and maintainable. No need to support old browsers. Prefer:
- Modern JavaScript features (optional chaining, nullish coalescing, etc.)
- Latest Web APIs and standards
- Cutting-edge CSS features
- Performance optimizations available in modern browsers

### Dependencies
**Zero third-party library dependencies policy**: All code must use only browser-native APIs and custom implementations. Do not introduce external libraries or dependencies (e.g., no npm packages, CDN imports, or third-party scripts). This ensures:
- Maximum portability and offline functionality
- No supply chain security risks
- Full control over code behavior
- Minimal file size and load times

### Function Decomposition
Do not split code into functions if the functions will only be used once. Instead, prioritize clarity and maintainability within the single-use context:
- Keep related logic together for better readability
- Use clear variable names and comments to enhance understanding
- Only extract functions when they are reused elsewhere or form a logically distinct, reusable component
- Extracting single-use functions adds unnecessary indirection and complexity

## Debugging Table Structure with Playwright

To inspect the table structure and cell counts programmatically, use:

```bash
uvx --with=playwright==1.54.0 python <script.py>
```

This allows you to run Python scripts with Playwright without needing to install dependencies locally. Useful for:
- Checking rowspan attributes on table cells
- Counting visible vs hidden cells
- Verifying cell content and merged cell patterns

Example:
```python
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page()
    page.goto("file:///path/to/docx-stats.html")
    page.locator("#file").set_input_files("path/to/large-highlights-test.docx")
    page.wait_for_selector("#result", state="visible")
    
    # Inspect table structure
    rows = page.locator("table tbody tr")
    cells = page.locator("table tbody tr td:first-child")
    print(f"Total rows: {rows.count()}")
    print(f"Total cells in column 1: {cells.count()}")
```
