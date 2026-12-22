package server

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

func TestMilestones(t *testing.T) {
	rows := []award{{Amount: 300, CreatedAt: "1"}, {Amount: 20, CreatedAt: "2"}, {Amount: 50, CreatedAt: "2"}, {Amount: 90, CreatedAt: "3"}}
	rows[2].Object.Name = "go-reloaded"
	points := milestones(rows)
	if len(points) != 3 || points[1].Total != 70 || points[2].Total != 160 || points[1].CreatedAt != "2" {
		t.Fatal(points)
	}
	if milestones(rows[:1])[0].Total != 300 || milestones([]award{}) == nil {
		t.Fatal("missing starter project or empty history")
	}
}

func TestExperienceIsolation(t *testing.T) {
	for _, failed := range []string{"level", "xp"} {
		api := reboot{&http.Client{Transport: imageTransport(func(r *http.Request) (*http.Response, error) {
			var body struct{ Query string }
			if json.NewDecoder(r.Body).Decode(&body) != nil || !strings.Contains(body.Query, "userId: {_eq: 42}") {
				t.Fatal("missing session filter")
			}
			if strings.Contains(body.Query, `type: {_eq: "`+failed+`"}`) {
				return upstream(200, `{"errors":[{"message":"unavailable"}]}`)
			}
			return upstream(200, `{"data":{"transaction":[{"amount":15.0,"object":{"name":"go-reloaded"}}]}}`)
		})}}
		for key, want := range map[string]string{"level": `"level":15`, "xp": `"total":15`} {
			got := api.profilePart(context.Background(), session{ID: 42}, key)
			if key == failed {
				if got.status != 502 {
					t.Fatal(key, got.status)
				}
			} else if got.status != 200 || !strings.Contains(string(got.body), want) {
				t.Fatal(key, got.status)
			}
		}
	}
}
