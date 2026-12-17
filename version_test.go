package main

import (
	"os"
	"strings"
	"testing"
	"time"

	"ledger/internal/updatecheck"
)

func TestVersionDefaultsToDev(t *testing.T) {
	if version != "dev" {
		t.Fatalf("version = %q, want dev", version)
	}
}

func TestDevCheckForUpdateSkipsHTTP(t *testing.T) {
	start := time.Now()
	if got := (&LedgerService{}).CheckForUpdate(); got != (updatecheck.Info{}) {
		t.Fatalf("CheckForUpdate(dev) = %+v, want zero Info", got)
	}
	if elapsed := time.Since(start); elapsed > time.Second {
		t.Fatalf("dev CheckForUpdate took %v; it likely attempted a request", elapsed)
	}
}

func TestProductionBuildsStampVersion(t *testing.T) {
	rootVars, err := os.ReadFile("Taskfile.yml")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(rootVars), "git describe --tags --exact-match HEAD") {
		t.Error("Taskfile.yml does not derive VERSION from an exact git tag")
	}

	for _, path := range []string{
		"build/Taskfile.yml", "build/linux/Taskfile.yml", "build/darwin/Taskfile.yml", "build/windows/Taskfile.yml",
	} {
		data, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(string(data), "-X main.version={{.VERSION}}") {
			t.Errorf("%s does not stamp main.version", path)
		}
	}

	for _, path := range []string{"build/docker/Dockerfile.cross", "build/docker/Dockerfile.server"} {
		data, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(string(data), "-X main.version=${VERSION}") {
			t.Errorf("%s does not stamp main.version", path)
		}
	}

	for _, path := range []string{
		"build/linux/Taskfile.yml", "build/darwin/Taskfile.yml", "build/windows/Taskfile.yml",
	} {
		data, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		for line := range strings.SplitSeq(string(data), "\n") {
			if strings.Contains(line, "docker run") && strings.Contains(line, "CROSS_IMAGE") && !strings.Contains(line, "VERSION") {
				t.Errorf("%s cross-container run does not pass VERSION", path)
			}
		}
	}

	buildTask, err := os.ReadFile("build/Taskfile.yml")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(buildTask), "--build-arg VERSION={{.VERSION}}") {
		t.Error("server Docker build does not pass the VERSION build arg")
	}
}
