.PHONY: all frontend backend logs test clean

BACKEND_FILES := $(shell find backend -type f ! -path '*/__pycache__/*')

all: backend frontend

frontend: .npm-installed
	npm --prefix ./frontend run dev

.npm-installed: frontend/package.json
	npm --prefix ./frontend install
	touch $@

backend: .backend-built
	docker compose -f backend/docker-compose.yml up backend

.backend-built: $(BACKEND_FILES) backend/docker-compose.yml
	docker compose -f backend/docker-compose.yml up --build --force-recreate --always-recreate-deps -d backend
	touch $@

test:
	@if [ -f "./backend/.venv/bin/python" ]; then \
		./backend/.venv/bin/python -m unittest discover -s backend/tests -p "test_*.py" -v; \
	else \
		python3 -m unittest discover -s backend/tests -p "test_*.py" -v; \
	fi

clean:
	rm -f .npm-installed .backend-built
	docker compose -f backend/docker-compose.yml down --volumes --remove-orphans
