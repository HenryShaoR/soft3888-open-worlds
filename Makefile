.PHONY: all frontend backend clean

all: frontend backend

frontend: .npm-installed
	npm --prefix ./frontend run dev

.npm-installed: frontend/package.json frontend/package-lock.json
	npm --prefix ./frontend install
	touch $@

backend: .docker-built
	docker run -p 8000:8000 backend

.docker-built: $(shell find backend -type f ! -name '.docker-built')
	docker build -t backend ./backend
	touch $@

clean:
	rm -f .npm-installed .docker-built
