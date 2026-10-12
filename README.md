# Project Setup

Within the project structure:

```text
root/
├── backend/
│   └── .env.example
├── docs/
├── frontend/
│   └── .env.example
├── .gitignore
├── docker-compose.yml
├── Makefile
└── README.md
```

There are two `.env.example` files: one under `backend/` and one under `frontend/`.

In each of these directories, create a corresponding `.env` file and fill in the required credentials and configuration values as specified in the respective `.env.example` file.

# Contributing to the Project

When developing a new feature, create a new branch or continue working on an existing branch using the following naming convention:

```text
feature/<feature-name>
```

For example:

```text
feature/user-authentication
feature/email-notifications
```

For specific types of changes, use the appropriate branch prefix:

```text
docs    # Documentation updates
test    # Adding or updating test cases
fix     # Fixes on known defects or bugs
```

After completing your changes:

1. Commit and push your changes to the appropriate branch.
2. Open a pull request against the target branch.
3. Request a review from Henry Shao.
4. Address any review comments before the pull request is merged.

# Running the Project

The project provides several `make` commands for common development tasks.

## Start the Project

To start the project, run:

```bash
make -j2
```

The `-j2` option allows `make` to run up to two jobs in parallel.

## Run Tests

To run the project's test suite, execute:

```bash
make test
```

This runs every backend and frontend test, then lint and the frontend build.
PostgreSQL is provisioned automatically in a temporary directory (or a disposable
Docker container if PostgreSQL server tools are unavailable) and removed afterward.
Install PostgreSQL server tools or have Docker running; no database URL or manual
database setup is needed. Database startup failures fail the command instead of
skipping tests. `make test-backend` and `make test-frontend` run each suite separately.

Run the tests before submitting a pull request to ensure that your changes do not introduce regressions.

## Clean the Project

To remove generated files, build artifacts, or other temporary project files, run:

```bash
make clean
```

This is useful when you want to reset the local build environment before rebuilding or troubleshooting the project.
