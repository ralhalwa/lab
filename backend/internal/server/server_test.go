package server_test

import (
	"encoding/json"
	"lab.local/backend/internal/database"
	"lab.local/backend/internal/server"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestHealthAndMigration(t *testing.T) {
	path := filepath.Join(t.TempDir(), "lab.db")
	db, err := database.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var count int
	if err := db.QueryRow("SELECT count(*) FROM schema_migrations WHERE version = 1").Scan(&count); err != nil || count != 1 {
		t.Fatalf("migration: count=%d err=%v", count, err)
	}
	w := httptest.NewRecorder()
	h := server.New(db, "")
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/health", nil))
	var body map[string]string
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if w.Code != 200 || body["status"] != "ok" || body["database"] != "sqlite" {
		t.Fatalf("unexpected health: %d %s", w.Code, w.Body.String())
	}
	db.Close()
	w = httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/health", nil))
	if w.Code != 503 {
		t.Fatalf("expected unavailable; got %d", w.Code)
	}
}

func TestStaticAndHealthCoexist(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("landing"), 0600); err != nil {
		t.Fatal(err)
	}
	db, err := database.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	h := server.New(db, dir)
	for _, tc := range []struct {
		path   string
		status int
	}{{"/", 200}, {"/api/health", 200}, {"/api/missing", 404}} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, tc.path, nil))
		if w.Code != tc.status {
			t.Errorf("%s status: %d", tc.path, w.Code)
		}
	}
}

func TestSiteConfigReadsSQLite(t *testing.T) {
	db, err := database.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	h := server.New(db, "")
	check := func(expectedCycle int, enabled bool) {
		t.Helper()
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/site-config", nil))
		var config database.SiteSettings
		if err := json.Unmarshal(w.Body.Bytes(), &config); err != nil {
			t.Fatal(err)
		}
		if w.Code != 200 || config.BackgroundCycleSeconds != expectedCycle || config.BackgroundMotionEnabled != enabled {
			t.Fatalf("unexpected response: %d %s", w.Code, w.Body.String())
		}
		if w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("site configuration should not be cached")
		}
	}
	check(96, true)
	if _, err := db.Exec("UPDATE site_settings SET background_cycle_seconds=160, background_motion_enabled=0 WHERE id=1"); err != nil {
		t.Fatal(err)
	}
	check(160, false)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/api/site-config", nil))
	if w.Code != 405 {
		t.Fatalf("configuration API must be read-only: got %d", w.Code)
	}
	db.Close()
	w = httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/site-config", nil))
	if w.Code != 503 {
		t.Fatalf("expected unavailable on database failure, got %d", w.Code)
	}
}
