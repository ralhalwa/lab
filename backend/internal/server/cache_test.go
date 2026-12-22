package server

import (
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestProfileSyncWindow(t *testing.T) {
	var c profileCache
	now := time.Now()
	calls := 0
	fetch := func() (profile, error) { calls++; return profile{Login: "cache-test"}, nil }
	_, next, _ := c.sync(now, false, fetch)
	first := c.panels["details"]
	_, again, _ := c.sync(now.Add(6*time.Hour-time.Millisecond), false, fetch)
	if calls != 1 || first == nil || first != c.panels["details"] || next != again || !next.Equal(now.Add(6*time.Hour)) {
		t.Fatal("reload reset the sync window")
	}
	c.sync(next, false, fetch)
	if calls != 2 || first == c.panels["details"] {
		t.Fatal("scheduled refresh did not invalidate panels")
	}
	c.sync(next.Add(time.Minute), true, fetch)
	if calls != 3 {
		t.Fatal("manual refresh did not bypass cache")
	}
	var other profileCache
	other.sync(now, false, fetch)
	if calls != 4 || other.panels["details"] == c.panels["details"] {
		t.Fatal("cache shared across sessions")
	}
}

func TestPanelCoalescesLoads(t *testing.T) {
	var p panel
	var calls atomic.Int32
	for _, code := range []int{502, 403, 404, 206} {
		p.read(func() panelResponse { return panelResponse{status: code} })
	}
	var wg sync.WaitGroup
	for range 10 {
		wg.Go(func() {
			p.read(func() panelResponse { calls.Add(1); return jsonPanel("ok") })
		})
	}
	wg.Wait()
	if calls.Load() != 1 {
		t.Fatal("expected one successful load")
	}
}
