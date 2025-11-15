# /// script
# requires-python = ">=3.11"
# dependencies = [
#     "playwright==1.54.0",
#     "pytest-playwright==0.5.2",
#     "pytest>=7.4",
# ]
# ///
"""
Running Instructions

To run the DOCX stats test, use:

```bash
uv run tests/test_docx_stats.py
```
"""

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

    # Verify total number of rows matches actual app output (includes highlighted runs and bullets)
    total_rows = page.locator("table tbody tr")
    expect(total_rows).to_have_count(1124)

    # Verify total cells in column 1 (includes both visible cells with text and hidden cells behind rowspan)
    # Both columns have 1124 <td> elements due to HTML table structure with rowspan
    col1_all_cells = page.locator("table tbody tr td:first-child")
    expect(col1_all_cells).to_have_count(1124)

    # Verify cells with pure numeric question numbers in column 1 (440 cells match '^[0-9]+$')
    # This selector only matches cells containing only digits, not cells with mixed content
    question_cells = page.locator(
        "table tbody tr td:first-child:text-matches('^[0-9]+$')"
    )
    expect(question_cells).to_have_count(440)

    # Verify exactly one extracted text cell per row in column 2 (also has 1124 cells with rowspan)
    text_cells = page.locator("table tbody tr td:nth-child(2)")
    expect(text_cells).to_have_count(1124)
    # Verify first text cell is not empty
    assert text_cells.first.text_content() != "", "First text cell should not be empty"

    # Note: The app includes bullets under each question in the table output
    # Both Column 1 and Column 2 have 1124 <td> elements due to HTML table structure
    # Column 1: 440 cells match the '^[0-9]+$' selector (pure numeric), plus other cells with mixed content
    # Column 2: 1124 cells with text content, many hidden behind rowspan merges
    # The total count of 1124 rows includes both highlighted runs (966) and bullets (158) under questions

    # Verify bullet points before first question are not in table
    # Paragraphs before question 1 (before paragraph 12) should not appear as rows in the table
    # These are introductory bullets that precede any question content
    all_row_texts = [
        total_rows.nth(i).text_content() for i in range(total_rows.count())
    ]

    # Check that bullet point content from before first question is not in table
    # Example bullets: "PRIMIS = sollicitudin", "NOSTRA-PRAESENT = per sollicitudin"
    bullet_texts = [
        "PRIMIS",
        "NOSTRA-PRAESENT",
        "TACITI",
        "FRINGILLA",
        "SOCIOSQU",
        "TRISTIQUE-AUCTORIS",
        "DIS IPSUM",
        "PLACERAT",
        "maximus mus ullamcorper varius",
    ]

    for bullet_text in bullet_texts:
        for row_text in all_row_texts:
            assert (
                bullet_text not in row_text
            ), f"Bullet text '{bullet_text}' found in table row, but should be excluded as it precedes first question"


if __name__ == "__main__":
    import pytest

    raise SystemExit(pytest.main([__file__]))

# To run this test: uv run tests/test_docx_stats.py
