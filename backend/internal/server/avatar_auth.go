package server

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

type avatarService struct {
	api                                reboot
	school, bootstrap, email, password string
	mu                                 sync.Mutex
	token                              string
	until                              time.Time
}

func newAvatarService() *avatarService {
	client := &http.Client{Timeout: 15 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	return &avatarService{
		api: reboot{client}, school: strings.TrimRight(strings.TrimSpace(os.Getenv("SCHOOL_URL")), "/"),
		bootstrap: strings.TrimSpace(os.Getenv("TOKEN")), email: strings.TrimSpace(os.Getenv("SCHOOL_EMAIL")), password: os.Getenv("SCHOOL_PASSWORD"),
	}
}

func tokenString(raw []byte) string {
	var obj map[string]json.RawMessage
	if json.Unmarshal(raw, &obj) == nil && obj != nil {
		for _, fields := range []map[string]json.RawMessage{obj, nestedTokens(obj["data"])} {
			for _, key := range []string{"token", "access_token", "jwt"} {
				var val string
				if json.Unmarshal(fields[key], &val) == nil && strings.TrimSpace(val) != "" {
					return strings.TrimSpace(val)
				}
			}
		}
		return ""
	}
	return strings.TrimSpace(strings.Trim(strings.TrimSpace(string(raw)), `"`))
}

func nestedTokens(data json.RawMessage) map[string]json.RawMessage {
	var fields map[string]json.RawMessage
	_ = json.Unmarshal(data, &fields)
	return fields
}

// This cache belongs only to the avatar integration, never to a student session.
func (a *avatarService) getRebootAdminToken(ctx context.Context) (string, int) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.token != "" && time.Now().Before(a.until) {
		return a.token, 200
	}
	a.token = ""
	if a.school+"/api/" != rebootURL || (a.bootstrap == "" && (a.email == "" || a.password == "")) {
		return "", 503
	}
	var req *http.Request
	if a.bootstrap != "" {
		req, _ = http.NewRequestWithContext(ctx, "GET", rebootURL+"auth/token?"+url.Values{"token": {a.bootstrap}}.Encode(), nil)
	} else {
		req, _ = http.NewRequestWithContext(ctx, "POST", rebootURL+"auth/signin", nil)
		req.SetBasicAuth(a.email, a.password)
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := a.api.client.Do(req)
	if err != nil {
		return "", 502
	}
	defer res.Body.Close()
	if res.StatusCode/100 != 2 {
		return "", 502
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, 65537))
	if err != nil || len(raw) > 65536 {
		return "", 502
	}
	s, err := parseSession(tokenString(raw))
	if err != nil {
		return "", 502
	}
	a.token = s.Token
	a.until = time.Now().Add(20 * time.Minute)
	if exp := time.Unix(s.Expires, 0); exp.Before(a.until) {
		a.until = exp
	}
	return a.token, 200
}

func (a *avatarService) invalidate(token string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.token == token {
		a.token = ""
	}
}
