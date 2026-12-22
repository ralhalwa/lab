package server

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// Exercise only the parser. No test session is issued or sent to Reboot01.
func TestClaimParsing(t *testing.T) {
	encode := base64.RawURLEncoding.EncodeToString
	claims := map[string]any{"sub": "11", "exp": time.Now().Unix() + 60, "https://hasura.io/jwt/claims": map[string]string{"x-hasura-user-id": "42"}}
	parse := func() (session, error) {
		data, err := json.Marshal(claims)
		if err != nil {
			t.Fatal(err)
		}
		return parseSession(encode([]byte(`{"alg":"RS256"}`)) + "." + encode(data) + "." + encode([]byte("parser-only")))
	}
	if s, err := parse(); err != nil || s.ID != 42 {
		t.Fatal("expected Hasura ID")
	}
	delete(claims, "https://hasura.io/jwt/claims")
	if s, err := parse(); err != nil || s.ID != 11 {
		t.Fatal("expected subject fallback")
	}
	delete(claims, "sub")
	if s, err := parse(); err != nil || s.ID != 0 {
		t.Fatal("optional profile should not block login")
	}
	claims["exp"] = time.Now().Unix() - 1
	if _, err := parse(); err == nil {
		t.Fatal("expired token accepted")
	}
	delete(claims, "exp")
	if _, err := parse(); err == nil {
		t.Fatal("missing expiration accepted")
	}
	if _, err := parseSession(""); err == nil {
		t.Fatal("empty response accepted")
	}
}

func TestSessionBoundaries(t *testing.T) {
	h := New(nil, "")
	for _, tc := range []struct {
		action, body, header string
		status               int
	}{
		{"login", "{}", "1", 400}, {"login", `{"identifier":"  "}`, "1", 400},
		{"session", "", "1", 401}, {"logout", "", "", 403}, {"logout", "", "1", 204},
	} {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "https://example.com/api/auth/"+tc.action, strings.NewReader(tc.body))
		req.Header.Set("X-Lab-Request", tc.header)
		h.ServeHTTP(w, req)
		if w.Code != tc.status || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("%s: %d", tc.action, w.Code)
		}
		if tc.status == 204 {
			cookies := w.Result().Cookies()
			if len(cookies) != 1 || !cookies[0].Secure || !cookies[0].HttpOnly || cookies[0].MaxAge >= 0 || cookies[0].SameSite != http.SameSiteStrictMode {
				t.Fatal("expected protected cookie deletion")
			}
		}
	}
}
