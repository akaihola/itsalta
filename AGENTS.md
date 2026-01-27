## GitHub Pages

See [`docs/github-pages/setup.md`](docs/github-pages/setup.md) for detailed information about the custom domain setup, troubleshooting, and known issues with Tailscale MagicDNS.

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
