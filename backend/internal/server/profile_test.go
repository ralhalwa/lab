package server

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestCohortOrder(t *testing.T) {
	mine := []moduleEvent{{40}, {20}}
	if cohort(mine, []moduleEvent{{40}, {20}, {10}, {20}, {70}}) != 3 {
		t.Fatal("expected sorted unique position of latest event")
	}
	if cohort(mine, mine) != 0 || cohort(mine, nil) != 0 || cohort(nil, mine) != 0 || cohort(mine, []moduleEvent{{40}}) != 0 {
		t.Fatal("incomplete lists should not produce a cohort")
	}
}

func TestLatestProject(t *testing.T) {
	var d details
	err := json.Unmarshal([]byte(`{
 "group_user":[{"group":{"id":7,"status":"finished","object":{"name":"Group","type":"project"},"updatedAt":"2026-01-02T00:00:00Z","progresses":[{"isDone":true,"grade":1}]}}],
 "progress":[
 {"id":10,"path":"/bahrain/bh-module/piscine-go/task","object":{"name":"Excluded","type":"project"},"updatedAt":"2026-01-04T00:00:00Z"},
 {"id":9,"object":{"name":"Excluded","type":"exercise"},"updatedAt":"2026-01-03T00:00:00Z"},
 {"id":6,"object":{"name":"Individual","type":"project"},"updatedAt":"2026-01-02T00:00:00Z","isDone":true,"grade":0.9}
 ]}`), &d)
	if err != nil {
		t.Fatal(err)
	}
	if p, _ := d.projectProgress(); p == nil || p.Status != "passed" || p.Name != "Group" {
		t.Fatal("group grade or ID ordering")
	}
	d.Progress[2].ID = 8
	if p, _ := d.projectProgress(); p.Status != "failed" || p.Name != "Individual" {
		t.Fatal("individual grade")
	}
	d.Progress[2].Grade = nil
	if p, _ := d.projectProgress(); p.Status != "finished" {
		t.Fatal("missing grade")
	}
	d.Progress[2].IsDone = false
	if p, _ := d.projectProgress(); p.Status != "working" {
		t.Fatal("unfinished individual")
	}
}

func TestProfilePrivacy(t *testing.T) {
	h := New(nil, "")
	for _, part := range []string{"identity", "details"} {
		r := httptest.NewRequest("POST", "/api/auth/"+part, nil)
		r.Header.Set("X-Lab-Request", "1")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != 401 || w.Body.Len() != 0 || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("unexpected response for %s", part)
		}
	}
	for _, key := range []string{"gender", "genders", "sex", "Gender"} {
		if gender(map[string]any{key: []any{"Female"}}) != "female" {
			t.Fatal(key)
		}
	}
}

func TestRefreshFallback(t *testing.T) {
	var saved details
	if err := json.Unmarshal([]byte(`{"user":[{"auditRatio":0,"attrs":{"sex":"Female"}}],"group_user":[],"progress":[{"object":{"name":"Project","type":"project"}}]}`), &saved); err != nil {
		t.Fatal(err)
	}
	var cache recentDetails
	cache.merge(saved, false)
	failed := cache.merge(details{}, true)
	if !failed.Stale || failed.Project == nil || failed.Ratio == nil || failed.Gender != "female" {
		t.Fatal("temporary outage lost the profile")
	}
	if cache.merge(details{}, false).Stale {
		t.Fatal("permissions failure used cached data")
	}
	var other recentDetails
	if other.merge(details{}, true).Stale {
		t.Fatal("profile leaked across sessions")
	}
	cache.at = time.Now().Add(-syncInterval - 6*time.Minute)
	if cache.merge(details{}, true).Stale {
		t.Fatal("expired fallback used")
	}
}

func TestMapProgress(t *testing.T) {
	var d details
	if err := json.Unmarshal([]byte(`{"user":[{}],"group_user":[],"progress":[
 {"id":1,"object":{"type":"project","name":"Forum"},"isDone":true,"grade":1},
 {"id":2,"object":{"type":"project","name":"forum"},"isDone":false},
 {"id":3,"object":{"type":"project","name":"rt"},"isDone":true,"grade":0},
 {"id":4,"object":{"type":"project","name":"graphql"},"isDone":false}
 ]}`), &d); err != nil {
		t.Fatal(err)
	}
	var cache recentDetails
	first := cache.merge(d, false)
	if first.Projects["forum"] != "passed" || first.Projects["rt"] != "failed" || first.Projects["graphql"] != "working" || len(first.Projects) != 3 {
		t.Fatal(first.Projects)
	}
	if retry := cache.merge(details{}, true); !retry.Stale || retry.Projects["forum"] != "passed" {
		t.Fatal("lost cached map")
	}
	if denied := cache.merge(details{}, false); denied.Projects != nil {
		t.Fatal("unexpected progress")
	}
}

func TestJoinedUsesCohortStart(t *testing.T) {
	for _, tc := range []struct {
		rows   string
		status int
	}{
		{`[{"userId":42,"event":{"startAt":"2024-10-01T00:00:00Z"}}]`, 200},
		{`[{"userId":43,"event":{"startAt":"2024-10-01T00:00:00Z"}}]`, 404},
		{`[{"userId":42,"event":{"startAt":null}}]`, 404},
		{`[]`, 404},
	} {
		api := reboot{&http.Client{Transport: imageTransport(func(r *http.Request) (*http.Response, error) {
			var req struct {
				Query     string
				Variables map[string]string
			}
			if json.NewDecoder(r.Body).Decode(&req) != nil || req.Variables["login"] != "student" {
				t.Fatal("missing profile login")
			}
			for _, field := range []string{"event_user(", "userLogin: { _eq: $login }", "/bahrain/bh-module", "order_by: {eventId: desc}", "limit: 1", "event { startAt }"} {
				if !strings.Contains(req.Query, field) {
					t.Fatalf("missing %s", field)
				}
			}
			return upstream(200, `{"data":{"membership":`+tc.rows+`}}`)
		})}}
		got := api.profilePart(context.Background(), session{ID: 42, Login: "student"}, "joined")
		if got.status != tc.status || (got.status == 200 && string(got.body) != `{"cohortStart":"2024-10-01T00:00:00Z"}`) {
			t.Fatal(got.status, string(got.body))
		}
	}
}
