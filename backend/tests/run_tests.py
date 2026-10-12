"""Run all backend tests with an automatically provisioned, disposable PostgreSQL."""

import os
import shutil
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]


def postgres_tools():
    tools = {name: shutil.which(name) for name in ("initdb", "pg_ctl")}
    if all(tools.values()):
        return tools
    pg_config = shutil.which("pg_config")
    if pg_config:
        result = subprocess.run([pg_config, "--bindir"], check=True, text=True, capture_output=True)
        bindir = Path(result.stdout.strip())
        tools = {name: str(bindir / name) for name in tools}
        if all(Path(path).is_file() for path in tools.values()):
            return tools
    return None


@contextmanager
def local_database(tools):
    # A short socket path avoids Unix-domain socket length limits on macOS.
    with tempfile.TemporaryDirectory(prefix="ow-test-", dir="/tmp") as temp:
        data = str(Path(temp) / "data")
        log = Path(temp) / "postgres.log"
        subprocess.run(
            [tools["initdb"], "-D", data, "-A", "trust", "-U", "postgres", "--no-locale", "--encoding=UTF8"],
            check=True,
            stdout=subprocess.DEVNULL,
        )
        try:
            # No TCP listener; the socket is inside the private temporary directory.
            subprocess.run(
                [tools["pg_ctl"], "-D", data, "-l", str(log), "-o", f"-k {temp} -p 5432 -h ''", "-w", "start"],
                check=True,
                stdout=subprocess.DEVNULL,
            )
            yield f"host={temp} port=5432 dbname=postgres user=postgres"
        finally:
            if (Path(data) / "postmaster.pid").exists():
                subprocess.run(
                    [tools["pg_ctl"], "-D", data, "-m", "immediate", "-w", "stop"],
                    check=True,
                    stdout=subprocess.DEVNULL,
                )
            # PostgreSQL startup failures otherwise only appear in this log.
            if log.exists() and sys.exc_info()[0] is not None:
                print(log.read_text(), file=sys.stderr)


@contextmanager
def docker_database():
    name = "openworld-test-" + uuid4().hex
    try:
        # Docker picks a free loopback port. No application volumes are mounted.
        subprocess.run(
            [
                "docker", "run", "--detach", "--rm", "--name", name,
                "--env", "POSTGRES_PASSWORD=openworld-test",
                "--env", "POSTGRES_DB=openworld_test",
                "--publish", "127.0.0.1::5432", "postgres:18-alpine",
            ],
            check=True,
            stdout=subprocess.DEVNULL,
        )
        deadline = time.monotonic() + 60
        while True:
            ready = subprocess.run(
                ["docker", "exec", name, "pg_isready", "-h", "127.0.0.1", "-U", "postgres", "-d", "openworld_test"],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
            if ready.returncode == 0:
                break
            if time.monotonic() >= deadline:
                subprocess.run(["docker", "logs", name], check=True, text=True)
                raise RuntimeError("Temporary PostgreSQL did not become ready within 60 seconds")
            time.sleep(0.2)
        result = subprocess.run(
            ["docker", "port", name, "5432/tcp"], check=True, text=True, capture_output=True,
        )
        port = result.stdout.strip().rsplit(":", 1)[1]
        yield f"postgresql://postgres:openworld-test@127.0.0.1:{port}/openworld_test"
    finally:
        subprocess.run(
            ["docker", "rm", "--force", "--volumes", name],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )


def main():
    tools = postgres_tools()
    if tools and (not hasattr(os, "geteuid") or os.geteuid() != 0):
        database = local_database(tools)
    elif shutil.which("docker"):
        database = docker_database()
    else:
        raise RuntimeError("Install PostgreSQL server tools or Docker to run all backend tests")
    print("Starting temporary PostgreSQL for the complete backend suite...", flush=True)
    with database as url:
        # Always use our temporary database, never the application's database.
        env = dict(os.environ, OPENWORLD_TEST_DATABASE_URL=url)
        result = subprocess.run(
            [sys.executable, "-m", "unittest", "discover", "-s", "backend/tests", "-p", "test_*.py", "-v"],
            cwd=ROOT, env=env,
        )
    return result.returncode


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, RuntimeError, subprocess.CalledProcessError) as error:
        print(f"Backend tests failed: {error}", file=sys.stderr)
        sys.exit(1)
