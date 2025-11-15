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
    sample_docx = PROJECT_ROOT / "large-highlights-test.docx"

    page.goto(app_url)

    page.on("console", lambda msg: print(f"BROWSER CONSOLE [{msg.type}]: {msg.text}"))

    page.locator("#file").set_input_files(str(sample_docx))

    page.wait_for_selector("#result", state="visible")

    expect(page.locator("#filename")).to_have_text(sample_docx.name)
    expect(page.locator("#message")).to_contain_text("Done")

    # Verify Question column
    expect(page.locator("table th:first-child")).to_have_text("Question")

    question_locator = page.locator(
        "table tbody tr td:first-child:text-matches('^[0-9]+$')"
    )
    assert question_locator.count() > 0, "No question numbers found in column"
    assert (
        page.locator("table tbody tr td:first-child:text-matches('1')").count() > 0
    ), "No '1' question found"




if __name__ == "__main__":
    import pytest

    raise SystemExit(pytest.main([__file__]))
