.PHONY: help serve check test docker-build docker-run

help:
	@echo "Available commands:"
	@echo "  make serve         - Serve the app locally (http://localhost:8000)"
	@echo "  make check         - Syntax-check the JavaScript"
	@echo "  make test          - Run the smoke test"
	@echo "  make docker-build  - Build the Docker image"
	@echo "  make docker-run    - Run the image (http://localhost:8080)"

serve:
	@echo "Serving assets/ on http://localhost:8000 (Web MIDI works on localhost)"
	python3 -m http.server 8000 -d assets

check:
	@for f in assets/js/*.js; do node --check "$$f" || exit 1; done && echo "✓ syntax ok"

test:
	node tests/smoke.js

docker-build:
	docker build -t piano:latest .

docker-run: docker-build
	docker run --rm -p 8080:80 piano:latest
