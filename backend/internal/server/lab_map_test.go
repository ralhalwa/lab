package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"lab.local/backend/internal/database"
)

func TestSharedMap(t *testing.T) {
	db, err := database.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, err = db.Exec(`INSERT INTO students(reboot_id,login,added_by) VALUES(2,'a',1),(3,'b',1),(4,'c',1);
 INSERT INTO labs(name,theme) VALUES('First','orbit'),('Second','pulse');
 INSERT INTO lab_members VALUES(1,2),(1,3),(2,2)`)
	if err != nil {
		t.Fatal(err)
	}
	api := reboot{&http.Client{Transport: imageTransport(func(r *http.Request) (*http.Response, error) {
		var in struct{ Query string }
		if json.NewDecoder(r.Body).Decode(&in) != nil {
			t.Fatal("invalid query")
		}
		if strings.Contains(in.Query, "query LabAwards") {
			return upstream(200, `{"data":{"transaction":[{"userId":4}]}}`)
		}
		switch in.Query {
		case curriculumQuery:
			return upstream(200, `{"data":{"event_user":[{"event":{"object":{"id":1,"arcs":[{"name":{"text":"Go"},"innerArc":{"contents":["forum"]}}]}}}]}}`)
		case requirementsQuery:
			return upstream(200, `{"data":{"object_child":[{"key":"forum","mandatory":true}]}}`)
		case candidatesQuery:
			return upstream(200, `{"data":{"progress":[{"userLogin":"a","path":"/bahrain/bh-module/forum","grade":1},{"userLogin":"b","path":"/bahrain/bh-module/forum","grade":0.5},{"userLogin":"c","path":"/bahrain/bh-module/forum","grade":1}]}}`)
		}
		t.Fatal("unexpected query")
		return nil, nil
	})}}
	admin := session{Admin: true, ID: 1, Cache: &profileCache{user: profile{Login: "staff"}, panels: map[string]*panel{"curriculum": {}}}}
	member := session{ID: 2}
	call := func(s session, action, body string, status int) string {
		t.Helper()
		w := httptest.NewRecorder()
		r := httptest.NewRequest("POST", "/", strings.NewReader(body))
		if action == "save" {
			saveLab(w, r, db)
		} else {
			api.labMap(w, r, db, s, action)
		}
		if w.Code != status {
			t.Fatalf("%s expected %d, got %d", action, status, w.Code)
		}
		return strings.TrimSpace(w.Body.String())
	}
	const read = `{"id":1,"revision":1}`
	const pick = `{"id":1,"revision":1,"project":"forum","winner":"a"}`
	call(session{ID: 4}, "lab-map", read, 404)
	call(admin, "lab-map", read, 200)
	call(member, "lab-winner", pick, 403)
	call(member, "lab-candidates", pick, 403)
	if got := call(admin, "lab-candidates", pick, 200); got != `["a"]` {
		t.Fatal(got)
	}
	call(admin, "lab-winner", strings.Replace(pick, "forum", "other", 1), 400)
	for _, name := range []string{"b", "c"} {
		call(admin, "lab-winner", strings.Replace(pick, `"a"`, `"`+name+`"`, 1), 422)
	}
	call(admin, "lab-winner", pick, 204)
	call(admin, "lab-winner", pick, 409)
	if got := call(member, "lab-map", read, 200); !strings.Contains(got, `"forum":"a"`) {
		t.Fatal(got)
	}
	if got := call(admin, "lab-map", `{"id":2,"revision":1}`, 200); !strings.Contains(got, `"winners":{}`) {
		t.Fatal(got)
	}
	call(admin, "lab-winner", `{"id":1,"revision":1,"project":"forum","winner":"","previous":"a"}`, 204)
	call(admin, "lab-winner", pick, 204)
	call(admin, "save", `{"id":1,"name":"New","theme":"nova","revision":1,"members":["a","b"]}`, 204)
	if got := call(member, "lab-map", `{"id":1,"revision":2}`, 200); !strings.Contains(got, `"forum":"a"`) {
		t.Fatal(got)
	}
	call(admin, "save", `{"id":1,"name":"New","theme":"nova","revision":2,"members":["b"]}`, 204)
	if got := call(admin, "lab-map", `{"id":1,"revision":3}`, 200); !strings.Contains(got, `"winners":{}`) {
		t.Fatal(got)
	}
}
