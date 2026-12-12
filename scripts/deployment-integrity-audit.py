#!/usr/bin/env python3
"""Prevent temporary placeholder files from reaching the GitHub Pages artifact."""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
SOURCE_SUFFIXES = {
    ".html", ".htm", ".css", ".js", ".mjs", ".cjs",
    ".xml", ".json", ".txt", ".svg", ".webmanifest",
}
EXCLUDED_DIRS = {".git", "node_modules", ".venv", "__pycache__", "_site"}
PLACEHOLDER_CONTENTS = {"PLACEHOLDER", "SEE_FILE"}
PLACEHOLDER_FILENAMES = {"PLACEHOLDER", "SEE_FILE"}


def main() -> int:
    scanned = 0
    failures = []
    pages_workflow = ROOT / ".github/workflows/pages-deploy.yml"
    workflow_text = pages_workflow.read_text(encoding="utf-8")
    expected_group = "group: github-pages-${{ github.event_name == 'pull_request' && github.event.pull_request.number || 'production' }}"
    if expected_group not in workflow_text:
        failures.append(".github/workflows/pages-deploy.yml: PR builds must not share production deployment concurrency")
    availability_worker = ROOT / "cloudflare/uscableinternet-availability/worker.js"
    if not availability_worker.is_file():
        failures.append("cloudflare/uscableinternet-availability/worker.js: source of truth is missing")
    else:
        worker_text = availability_worker.read_text(encoding="utf-8")
        required_worker_guards = (
            "request.cf && request.cf.country",
            'request.headers.get("CF-Connecting-IP")',
            'country !== "US" && !ADMIN_IPS.has(clientIp)',
            "if (!origin || !allowedOrigins.includes(origin))",
        )
        for guard in required_worker_guards:
            if guard not in worker_text:
                failures.append("availability Worker is missing required security guard: " + guard)
    for path in ROOT.rglob("*"):
        if not path.is_file():
            continue
        relative = path.relative_to(ROOT)
        if any(part in EXCLUDED_DIRS for part in relative.parts):
            continue
        # Catch extensionless temporary marker files as well as source files.
        if path.name.upper() in PLACEHOLDER_FILENAMES:
            failures.append(relative.as_posix())
            continue
        if path.suffix.lower() not in SOURCE_SUFFIXES:
            continue
        scanned += 1
        try:
            content = path.read_text(encoding="utf-8").strip()
        except (UnicodeDecodeError, OSError):
            continue
        if content in PLACEHOLDER_CONTENTS:
            failures.append(relative.as_posix())
    if failures:
        print("ERROR: refusing to deploy temporary placeholder files:")
        for name in failures:
            print(f"  - {name}")
        return 1
    print(f"Deployment integrity check passed: {scanned} source files scanned; no placeholder-only files found.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
