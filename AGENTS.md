## GitHub Pages Setup

The site is deployed to **https://väikkäri.kaihola.fi/** via GitHub Actions (not branch-based deployment).

### How It Works
- **Workflow**: `.github/workflows/pages.yml` deploys on push to `main`
- **Artifact**: The entire repo root (`path: "."`) is uploaded as the Pages artifact
- **Custom domain**: `väikkäri.kaihola.fi` (Punycode: `xn--vikkri-buad.kaihola.fi`)
- **DNS**: CNAME record pointing to `akaihola.github.io`
- **HTTPS**: Enforced, certificate auto-provisioned by GitHub

### Key Files
- `CNAME` — Required in the repo root. Since the workflow uploads `"."` as the artifact, this file is included in the deployment and tells GitHub Pages the custom domain.
- `.github/workflows/pages.yml` — The Actions-based deployment workflow.

### Troubleshooting Custom Domain
If the site stops working after changes:
1. Verify `CNAME` file exists in repo root with content `väikkäri.kaihola.fi`
2. Check DNS: `dig xn--vikkri-buad.kaihola.fi CNAME +short` → should show `akaihola.github.io.`
3. Check Pages config: `gh api repos/akaihola/itsalta/pages | jq '{cname, https_enforced, https_certificate}'`
4. If certificate is missing, it auto-provisions in ~5-10 minutes after the CNAME is set
5. Enable HTTPS enforcement: `gh api -X PUT repos/akaihola/itsalta/pages --field https_enforced=true`

### Known Issue: Tailscale MagicDNS
Tailscale's MagicDNS resolver (`100.100.100.100`) fails to resolve the punycode hostname `xn--vikkri-buad.kaihola.fi`. This means devices using Tailscale cannot access the site, while non-Tailscale devices work fine.

- **Affected**: Any device with Tailscale active (laptops, phones)
- **Not affected**: Devices without Tailscale
- **Diagnosis**: `dig` resolves correctly (it queries DNS directly), but `getent hosts` and browsers fail (they go through NSS/Tailscale)
- **Workaround**: Add `185.199.108.153 xn--vikkri-buad.kaihola.fi` to `/etc/hosts` on affected devices
- **Proper fix**: Configure split DNS in Tailscale admin to exclude `kaihola.fi` from MagicDNS, or file a bug with Tailscale

### Journal
- **2026-01-27**: Site wasn't reachable via HTTPS. Root cause: no `CNAME` file in the repo, so GitHub Pages had no SSL certificate provisioned (the `*.github.io` wildcard cert doesn't cover custom domains). Fix: added `CNAME` file, pushed, waited ~5 min for certificate provisioning (state went from `null` → `authorization_pending` → `approved`), then enabled `https_enforced`.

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
