package server

import (
	"context"
	"encoding/json"
	"net/http"
	"sync"
	"time"
)

const syncInterval = 6 * time.Hour

// A generation belongs to one authenticated session. A new generation replaces
// the entire panel map so in-flight older requests cannot populate the new one.
type profileCache struct {
	mu      sync.Mutex
	user    profile
	next    time.Time
	panels  map[string]*panel
	student *studentView
}

type panel struct {
	mu    sync.Mutex
	saved *panelResponse
}

type panelResponse struct {
	status int
	mime   string
	body   []byte
}

func jsonPanel(value any) panelResponse {
	b, err := json.Marshal(value)
	if err != nil {
		return panelResponse{status: 502}
	}
	return panelResponse{200, "application/json", b}
}

func (p *panel) read(load func() panelResponse) panelResponse {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.saved != nil {
		return *p.saved
	}
	result := load()
	// Cache only complete successful responses.
	if result.status == 200 {
		p.saved = &result
	}
	return result
}

func (c *profileCache) sync(now time.Time, force bool, fetch func() (profile, error)) (profile, time.Time, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if !force && now.Before(c.next) {
		return c.user, c.next, nil
	}
	user, err := fetch()
	if err != nil {
		return profile{}, time.Time{}, err
	}
	if user.Login == "" {
		// A temporary lookup failure should not lock out the profile for six hours.
		c.next = now.Add(time.Minute)
		if c.user.Login != "" {
			return c.user, c.next, nil
		}
	} else {
		c.next = now.Add(syncInterval)
	}
	c.user = user
	c.panels = map[string]*panel{"joined": {}, "identity": {}, "details": {}, "curriculum": {}, "level": {}, "xp": {}, "avatar": {}}
	return user, c.next, nil
}

func (api reboot) servePanel(ctx context.Context, w http.ResponseWriter, s session, action string) int {
	c := s.Cache
	c.mu.Lock()
	s.Login = c.user.Login
	p := c.panels[action]
	expired := !time.Now().Before(c.next)
	c.mu.Unlock()
	if s.Login == "" || p == nil || expired {
		return 503
	}
	result := p.read(func() panelResponse { return api.profilePart(ctx, s, action) })
	if s.Expires <= time.Now().Unix() {
		return 401
	}
	if result.status != 200 && result.status != 206 {
		return result.status
	}
	w.Header().Set("Content-Type", result.mime)
	w.Write(result.body)
	return 200
}
