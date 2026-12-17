APP_DIR := .
EXTRA_TAGS ?=

.DEFAULT_GOAL := help
.PHONY: help dev test lint build build-windows release

help:
	@printf '%s\n' \
		'make dev           Start the Wails development app' \
		'make test          Run Go and frontend checks' \
		'make lint          Run the Go linter' \
		'make build         Build for the host platform' \
		'make build-windows Cross-build the Windows/amd64 app' \
		'make build EXTRA_TAGS=gtk3  Use the legacy GTK 3 build path' \
		'make release v1.0.0  Create and push a release tag'

dev:
	@cd "$(APP_DIR)" && wails3 task dev

# Prefer system binutils so cgo does not resolve a Linuxbrew `ld` first.
test:
	@cd "$(APP_DIR)/frontend" && npm run test:i18n && npm run test:prefs && npm run test:money && npm run test:products && npm run test:table && npm run test:layout && npm run test:orders && npm run test:production-board && npm run test:production-report && npm run test:hooks && npm run test:print-time && npm run test:fiscal && npm run test:reverse && npm run test:theme && npm run build
	@cd "$(APP_DIR)" && PATH="/usr/bin:/bin:$$PATH" go test ./...

lint:
	@cd "$(APP_DIR)" && go tool golangci-lint run ./...

build:
	@cd "$(APP_DIR)" && wails3 task build $(if $(EXTRA_TAGS),EXTRA_TAGS=$(EXTRA_TAGS))

build-windows:
	@cd "$(APP_DIR)" && wails3 build GOOS=windows

# `make release v1.0.0`: consume the positional tag as a no-op goal.
ifeq ($(firstword $(MAKECMDGOALS)),release)
RELEASE_TAG := $(word 2,$(MAKECMDGOALS))
%:
	@:
endif

release:
	@test "$(words $(MAKECMDGOALS))" -eq 2 || { echo "Uso: make release v1.0.0" >&2; exit 1; }
	@case "$(RELEASE_TAG)" in v*) ;; *) echo "A tag deve começar com v (ex.: v1.0.0)." >&2; exit 1;; esac
	@if git rev-parse -q --verify "refs/tags/$(RELEASE_TAG)" >/dev/null; then echo "A tag $(RELEASE_TAG) já existe." >&2; exit 1; fi
	@if [ -n "$$(git status --porcelain)" ]; then echo "Há alterações não commitadas; faça commit ou stash antes de criar a tag." >&2; exit 1; fi
	@git tag -a "$(RELEASE_TAG)" -m "Release $(RELEASE_TAG)"
	@git push origin "refs/tags/$(RELEASE_TAG)"
