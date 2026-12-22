package server

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type imageTransport func(*http.Request) (*http.Response, error)

func (f imageTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func upstream(status int, body string) (*http.Response, error) {
	return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(body))}, nil
}

func TestAvatarProxy(t *testing.T) {
	original, err := os.ReadFile("../../../frontend/public/images/community-cutout.png")
	if err != nil {
		t.Fatal(err)
	}
	service := &avatarService{token: t.Name(), until: time.Now().Add(time.Minute)}
	calls := 0
	service.api = reboot{&http.Client{Transport: imageTransport(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.URL.Host != "learn.reboot01.com" {
			t.Fatal("unexpected host")
		}
		if r.URL.Path == "/api/storage" {
			if r.URL.Query().Get("fileId") != "7" {
				t.Fatal("unexpected upload")
			}
			if r.URL.Query().Get("userId") == "4" {
				return upstream(403, "")
			}
			return upstream(200, string(original))
		}
		var body struct {
			Query     string
			Variables map[string]string
		}
		if json.NewDecoder(r.Body).Decode(&body) != nil || body.Query != avatarQuery {
			t.Fatal("unexpected query")
		}
		login := body.Variables["login"]
		id := map[string]int{"self": 1, "peer": 2, "none": 3, "restricted": 4}[login]
		if id == 0 {
			return upstream(200, `{"data":{"user":[]}}`)
		}
		var attrs any = map[string]int{"pro-picUploadId": 7}
		if id == 1 {
			attrs = `{"pro-picUploadId":"7"}`
		}
		if id == 3 {
			attrs = map[string]int{}
		}
		if id == 4 && r.Header.Get("Authorization") == "Bearer "+service.token {
			t.Fatal("integration used for unauthorized target")
		}
		raw, _ := json.Marshal(map[string]any{"data": map[string]any{"user": []any{map[string]any{"login": login, "id": id, "attrs": attrs}}}})
		return upstream(200, string(raw))
	})}}
	mux := http.NewServeMux()
	var sessions sync.Map
	registerAvatars(mux, &sessions, service)
	get := func(path, key string, status int) {
		t.Helper()
		req := httptest.NewRequest("GET", path, nil)
		if key != "" {
			req.AddCookie(&http.Cookie{Name: sessionCookie, Value: key})
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, req)
		if w.Code != status {
			t.Fatalf("%s expected %d got %d", path, status, w.Code)
		}
		if status == 200 {
			if !bytes.Equal(original, w.Body.Bytes()) || w.Header().Get("Content-Type") != "image/png" || w.Header().Get("Cache-Control") != "private, max-age=3600" || w.Header().Get("Vary") != "Cookie" {
				t.Fatal("invalid image response")
			}
		} else if w.Body.Len() != 0 {
			t.Fatal("unexpected upstream data")
		}
	}
	add := func(key, login string, id int) {
		s := session{ID: id, Token: key, Expires: time.Now().Unix() + 300, Cache: &profileCache{}}
		s.Cache.sync(time.Now(), false, func() (profile, error) { return profile{ID: id, Login: login}, nil })
		sessions.Store(key, s)
	}
	get("/api/avatar/current", "", 401)
	get("/api/avatar?login=peer", "", 401)
	add("first", "self", 1)
	get("/api/avatar/current", "first", 200)
	get("/api/avatar?login=self", "first", 200)
	if calls != 2 {
		t.Fatal("repeated avatar request missed session cache")
	}
	get("/api/avatar?login=peer", "first", 200)
	get("/api/avatar?login=restricted", "first", 403)
	get("/api/avatar?login=hidden", "first", 403)
	get("/api/avatar?login=", "first", 400)
	sessions.Delete("first")
	get("/api/avatar/current", "first", 401)
	add("second", "none", 3)
	get("/api/avatar/current", "second", 404)
	add("mismatch", "self", 5)
	get("/api/avatar/current", "mismatch", 403)
	service.token = ""
	get("/api/avatar/current", "second", 503)
	if readImage(bytes.NewReader(original[:64])).status != 415 {
		t.Fatal("accepted truncated image")
	}
}

func TestServiceRefresh(t *testing.T) {
	ctx := context.Background()
	a := &avatarService{school: "https://learn.reboot01.com"}
	if _, code := a.getRebootAdminToken(ctx); code != 503 {
		t.Fatal("missing credentials")
	}
	a.bootstrap = t.Name()
	a.email = t.Name()
	a.password = t.Name()
	var calls atomic.Int32
	exp := time.Now().Add(time.Minute).Unix()
	a.api = reboot{&http.Client{Transport: imageTransport(func(r *http.Request) (*http.Response, error) {
		calls.Add(1)
		if a.bootstrap != "" {
			if r.Method != "GET" || r.URL.Path != "/api/auth/token" || r.URL.Query().Get("token") != a.bootstrap {
				t.Error("wrong bootstrap configuration")
			}
		} else if r.Method != "POST" || r.URL.Path != "/api/auth/signin" || !strings.HasPrefix(r.Header.Get("Authorization"), "Basic ") {
			t.Error("wrong service sign-in")
		}
		enc := base64.RawURLEncoding.EncodeToString
		token := enc([]byte(`{"alg":"RS256"}`)) + "." + enc([]byte(fmt.Sprintf(`{"exp":%d}`, exp))) + "." + enc([]byte(t.Name()))
		return upstream(200, `{"data":{"jwt":" `+token+` "}}`)
	})}}
	var wg sync.WaitGroup
	for range 8 {
		wg.Go(func() {
			if _, status := a.getRebootAdminToken(ctx); status != 200 {
				t.Error("exchange failed")
			}
		})
	}
	wg.Wait()
	if calls.Load() != 1 || a.until.Unix() != exp {
		t.Fatal("expected one exchange limited by expiration")
	}
	a.until = time.Now().Add(-time.Second)
	a.bootstrap = ""
	exp = time.Now().Add(time.Hour).Unix()
	if _, code := a.getRebootAdminToken(ctx); code != 200 || calls.Load() != 2 || time.Until(a.until) > 20*time.Minute {
		t.Fatal("expired token refresh failed")
	}
}
