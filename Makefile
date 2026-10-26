.PHONY: all frontend backend redis logs test test-backend test-report test-frontend lint build clean

BACKEND_FILES := $(shell find backend -type f ! -path '*/__pycache__/*' ! -path 'backend/tests/reports/*')

all: backend frontend

frontend: .npm-installed
	npm --prefix ./frontend run dev

.npm-installed: frontend/package.json frontend/package-lock.json
	npm --prefix ./frontend install
	touch $@

backend: .backend-built
	docker compose -f backend/docker-compose.yml up --no-deps backend

redis:
	docker compose -f backend/docker-compose.yml up -d --no-recreate redis

.backend-built: $(BACKEND_FILES) backend/docker-compose.yml | redis
	docker compose -f backend/docker-compose.yml up --build --no-deps -d backend
	touch $@

lint: .npm-installed
	npm --prefix ./frontend run lint

build: .npm-installed
	npm --prefix ./frontend run build

test-backend:
	@if [ -f "./backend/.venv/bin/python" ]; then \
		./backend/.venv/bin/python -m unittest discover -s backend/tests -p "test_*.py" -v; \
	else \
		python3 -m unittest discover -s backend/tests -p "test_*.py" -v; \
	fi

test-frontend: .npm-installed
	node --test frontend/tests/*.test.mjs

test: test-backend test-frontend lint build

test-report:
	@if [ -f "./backend/.venv/bin/python" ]; then \
		./backend/.venv/bin/python backend/tests/generate_report.py; \
	else \
		python3 backend/tests/generate_report.py; \
	fi

clean:
	rm -f .npm-installed .backend-built
	docker compose -f backend/docker-compose.yml down --volumes --remove-orphans
