.PHONY: all frontend backend logs clean

BACKEND_FILES := $(shell find backend -type f ! -path '*/__pycache__/*')

all: backend frontend

frontend: .npm-installed
	npm --prefix ./frontend run dev

.npm-installed: frontend/package.json
	npm --prefix ./frontend install
	touch $@

backend: .backend-built
	docker compose up -d backend

.backend-built: $(BACKEND_FILES) docker-compose.yml
	docker compose up --build --force-recreate --always-recreate-deps -d backend
	touch $@

logs:
	docker compose logs -f

clean:
	rm -f .npm-installed .backend-built
	docker compose down --volumes --remove-orphans
