# /// script
# requires-python = ">=3.11"
# dependencies = [
#     "playwright==1.54.0",
#     "pytest-playwright==0.5.2",
#     "pytest>=7.4",
# ]
# ///
from pathlib import Path

from playwright.sync_api import Page, expect

PROJECT_ROOT = Path(__file__).resolve().parents[1]


def test_docx_stats_reports_expected_highlights(page: Page) -> None:
    """Upload the sample DOCX and verify the highlight/color summaries."""

    app_url = (PROJECT_ROOT / "docx-stats.html").as_uri()
    sample_docx = PROJECT_ROOT / "highlights-test.docx"

    page.goto(app_url)

    page.locator("#file").set_input_files(str(sample_docx))

    page.wait_for_selector("#result", state="visible")

    expect(page.locator("#filename")).to_have_text(sample_docx.name)
    expect(page.locator("#message")).to_contain_text("Done")

    highlight_items = page.locator("#highlighted-segments li")
    expect(highlight_items).to_have_count(1)
    expect(highlight_items.nth(0)).to_contain_text("Highlight color: FF8000")
    expect(highlight_items.nth(0)).to_contain_text("highlighted background")

    color_items = page.locator("#colored-segments li")
    expect(color_items).to_have_count(1)
    expect(color_items.nth(0)).to_contain_text("Text color: FF8000")
    expect(color_items.nth(0)).to_contain_text("colored text")


if __name__ == "__main__":
    import pytest

    raise SystemExit(pytest.main([__file__]))
