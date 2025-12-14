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

    # Verify header columns are in correct order
    expect(page.locator("table th:nth-child(1)")).to_have_text("Filename")
    expect(page.locator("table th:nth-child(2)")).to_have_text("Question")
    expect(page.locator("table th:nth-child(3)")).to_have_text("Paragraph")

    # Verify total number of rows matches actual app output
    # 440 info rows (one per paragraph group) + 1124 data rows = 1564 total
    total_rows = page.locator("table tbody tr")
    expect(total_rows).to_have_count(1564)

    # Verify info row structure (440 info rows, each containing Question and Paragraph cells)
    info_rows = page.locator("table tbody tr.info-row")
    expect(info_rows).to_have_count(440)

    # The first info row contains the filename cell that spans all rows
    first_info_row = info_rows.first
    expect(first_info_row.locator("td").first).to_have_text("large-highlights-test")

    # Verify first data row structure (after first info row, has only color columns)
    first_data_row = page.locator("table tbody tr:not(.info-row)").first
    # Data rows only have color columns (Question and Paragraph are in info rows via rowspan)
    expect(first_data_row.locator("td[class^='color-']")).to_have_count(8)

    # Verify cells with pure numeric question numbers (440 cells match '^[0-9]+$')
    # Question cells have a title attribute set, identifying them as Question column cells
    # Use td[title] to target Question column regardless of position variations due to rowspan
    question_cells = page.locator("table tbody tr td[title]:text-matches('^[0-9]+$')")
    expect(question_cells).to_have_count(440)

    # Verify paragraph cells (identified by paragraph-cell-wrapper class)
    # Paragraph column cells have this class, making them identifiable regardless of position
    paragraph_cells = page.locator("table tbody tr td.paragraph-cell-wrapper")
    expect(paragraph_cells).to_have_count(440)

    # Verify color run columns using 'color-N' classes
    color_th = page.locator("th[class^='color-']")
    expect(color_th).to_have_count(8)

    # Check color columns in first data row (not info row)
    color_td_first_data_row = page.locator("table tbody tr:not(.info-row)").first.locator("td[class^='color-']")
    expect(color_td_first_data_row).to_have_count(8)

    # Note: The app includes bullets under each question in the table output
    # Each paragraph group has a zero-height "info row" containing Question and Paragraph cells
    # These info rows use rowspan to span all data rows in their group
    # The first info row also contains the Filename cell that spans all 1564 rows
    # Total: 440 info rows + 1124 data rows = 1564 rows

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
