.PHONY: all frontend backend logs test clean

BACKEND_FILES := $(shell find backend -type f ! -path '*/__pycache__/*')

all: backend frontend

frontend: .npm-installed
	npm --prefix ./frontend run dev

.npm-installed: frontend/package.json
	npm --prefix ./frontend install
	touch $@

backend: .backend-built
	docker compose up backend

.backend-built: $(BACKEND_FILES) docker-compose.yml
	docker compose up --build --force-recreate --always-recreate-deps -d backend
	touch $@

test:
	@if [ -f "./backend/.venv/bin/python" ]; then \
		./backend/.venv/bin/python -m unittest discover -s backend/tests -p "test_*.py" -v; \
	else \
		python3 -m unittest discover -s backend/tests -p "test_*.py" -v; \
	fi

logs:
	docker compose logs -f

clean:
	rm -f .npm-installed .backend-built
	docker compose down --volumes --remove-orphans
