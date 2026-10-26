# Backend test reports

From the project root, run:

```sh
make test-report
```

The script creates `backend/.venv` if needed, installs missing backend dependencies
and Coverage.py, and runs all `test_*.py` files with line and branch coverage.
Python 3 and access to the package index are needed when installing dependencies.
Existing installed dependencies are reused without requesting upgrades.

All generated files are under `backend/tests/reports/` and ignored by Git:

- `html/index.html`: interactive coverage report with uncovered lines and branches.
- `coverage.txt`: coverage summary and missing line numbers.
- `coverage.xml`: coverage data for CI tools.
- `test-results.txt`: unittest output, failures, and pass/fail totals.
- `.coverage`: raw coverage data.

On macOS, open the HTML report with:

```sh
open backend/tests/reports/html/index.html
```

Reports are refreshed on each run. Failing tests still generate coverage reports,
and `make test-report` exits unsuccessfully if tests or report generation fail.
Tests and the virtual environment are excluded from coverage measurements.

The script can also be run directly from any directory:

```sh
python3 /path/to/OpenWorld/backend/tests/generate_report.py
```
