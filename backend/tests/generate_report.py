"""Run backend tests and generate coverage reports: make test-report."""

import os
from pathlib import Path
import subprocess
import sys


TESTS_DIR = Path(__file__).resolve().parent
BACKEND_DIR = TESTS_DIR.parent
PROJECT_DIR = BACKEND_DIR.parent
REPORT_DIR = TESTS_DIR / "reports"


def main() -> int:
    environment_dir = BACKEND_DIR / ".venv"
    python = environment_dir / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not python.exists():
        print("Creating the backend virtual environment...", flush=True)
        subprocess.run([sys.executable, "-m", "venv", str(environment_dir)], check=True)

    print("Checking backend test dependencies...", flush=True)
    subprocess.run([
        str(python), "-m", "pip", "install", "--disable-pip-version-check",
        "-r", str(BACKEND_DIR / "requirements.txt"), "coverage>=7.10,<8",
    ], check=True)

    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    environment = {**os.environ, "COVERAGE_FILE": str(REPORT_DIR / ".coverage")}
    coverage = [str(python), "-m", "coverage"]
    options = {"cwd": PROJECT_DIR, "env": environment}

    print("Running all backend tests...", flush=True)
    test_log = REPORT_DIR / "test-results.txt"
    with test_log.open("w", encoding="utf-8") as output:
        tests = subprocess.run([
            *coverage, "run", "--branch", "--source=backend",
            "--omit=backend/tests/*,backend/.venv/*",
            "-m", "unittest", "discover", "-s", "backend/tests", "-p", "test_*.py",
        ], stdout=output, stderr=subprocess.STDOUT, **options)
    print(test_log.read_text(encoding="utf-8"), flush=True)

    # Produce reports even when assertions fail, while retaining a failing exit code.
    summary = REPORT_DIR / "coverage.txt"
    with summary.open("w", encoding="utf-8") as output:
        terminal_report = subprocess.run([*coverage, "report", "-m"], stdout=output, **options)
    print(summary.read_text(encoding="utf-8"), flush=True)
    html_report = subprocess.run([*coverage, "html", "-d", str(REPORT_DIR / "html")], **options)
    xml_report = subprocess.run([*coverage, "xml", "-o", str(REPORT_DIR / "coverage.xml")], **options)

    print(f"Reports: {REPORT_DIR}", flush=True)
    if html_report.returncode == 0:
        print(f"Open: {(REPORT_DIR / 'html' / 'index.html').as_uri()}", flush=True)
    return tests.returncode or terminal_report.returncode or html_report.returncode or xml_report.returncode


if __name__ == "__main__":
    try:
        sys.exit(main())
    except subprocess.CalledProcessError as error:
        print("Could not prepare the test environment. See the dependency error above.", file=sys.stderr)
        sys.exit(error.returncode)
