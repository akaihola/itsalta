# /// script
# requires-python = ">=3.11"
# dependencies = [
#     "playwright==1.54.0",
#     "pytest-playwright==0.5.2",
#     "pytest>=7.4",
# ]
# ///
from pathlib import Path

from playwright.sync_api import ConsoleMessage, Page, Request, expect

PROJECT_ROOT = Path(__file__).resolve().parents[1]


def _bind_debug_listeners(page: Page) -> None:
    """Echo browser console, page errors, and failed requests to stdout."""

    def log_console(message: ConsoleMessage) -> None:
        entry = f"[console:{message.type}] {message.text}"
        print(entry)

    page.on("console", log_console)

    def log_page_error(exc: Exception) -> None:
        print(f"[page-error] {exc}")

    page.on("pageerror", log_page_error)

    def log_request_failed(request: Request) -> None:
        failure = request.failure
        error_text = failure.error_text if failure else "unknown"
        print(f"[request-failed] {request.url} ({error_text})")

    page.on("requestfailed", log_request_failed)


def test_docx_loremizer_produces_anonymized_copy(page: Page) -> None:
    """Upload the sample DOCX and ensure an anonymized copy becomes available."""

    _bind_debug_listeners(page)

    app_url = (PROJECT_ROOT / "docx-loremizer.html").as_uri()
    sample_docx = PROJECT_ROOT / "highlights-test.docx"

    page.goto(app_url)

    page.locator("#file").set_input_files(str(sample_docx))

    page.wait_for_selector("#download-link[aria-disabled='false']", timeout=20_000)

    expect(page.locator("#filename")).to_have_text(sample_docx.name)
    expect(page.locator("#message")).to_contain_text("download your anonymized copy")
    expect(page.locator("#stats")).to_contain_text("words anonymized")

    download_link = page.locator("#download-link")
    href = download_link.get_attribute("href")
    assert href and href.startswith(
        "blob:"
    ), "expected download link to point to a Blob URL"

    expect(download_link).to_have_attribute(
        "download", sample_docx.stem + "-loremized.docx"
    )


if __name__ == "__main__":
    import pytest

    raise SystemExit(pytest.main([__file__]))
