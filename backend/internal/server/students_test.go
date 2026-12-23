package server

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"lab.local/backend/internal/database"
)

func TestStudentAccess(t *testing.T) {
	path := filepath.Join(t.TempDir(), "test.db")
	checkingPeer := false
	api := reboot{&http.Client{Transport: imageTransport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path == "/api/auth/signin" {
			login, _, _ := r.BasicAuth()
			role, id := "user", 2
			if login == "staff" {
				role, id = "admin", 1
			}
			if login == "second" {
				id = 3
			}
			b, _ := json.Marshal(map[string]any{"exp": time.Now().Unix() + 300, "https://hasura.io/jwt/claims": map[string]any{"x-hasura-default-role": role, "x-hasura-user-id": id}})
			enc := base64.RawURLEncoding.EncodeToString
			return upstream(200, enc([]byte(`{"alg":"RS256"}`))+"."+enc(b)+"."+enc([]byte("test")))
		}
		if checkingPeer && r.Header.Get("Authorization") != "Bearer school-test" {
			t.Fatal("peer access did not use school integration")
		}
		var q struct {
			Query     string
			Variables map[string]any
		}
		json.NewDecoder(r.Body).Decode(&q)
		if strings.Contains(q.Query, "GetCurrentUser") && q.Variables["id"] == float64(2) {
			return upstream(200, `{"data":{"user":[{"id":2,"login":"learner"}]}}`)
		}
		if strings.Contains(q.Query, "StudentLevel") {
			if !strings.Contains(q.Query, "userId: {_eq: 2}") {
				t.Fatal("wrong profile target")
			}
			return upstream(200, `{"data":{"transaction":[{"amount":42}]}}`)
		}
		if q.Query == studentCardQuery {
			if q.Variables["login"] != "learner" {
				t.Fatal("unexpected card lookup")
			}
			return upstream(200, `{"data":{"user":[{"id":2,"login":"learner","firstName":"Test","attrs":{"gender":"female","private":"hidden"}}],"myModuleEvents":[{"eventId":2}],"allModuleCohortEvents":[{"eventId":1},{"eventId":2}]}}`)
		}
		if q.Query == searchStudents {
			if q.Variables["pattern"] != "%learner@%" {
				t.Fatal("wrong search")
			}
			return upstream(200, `{"data":{"user":[{"id":2,"login":"learner","firstName":"Test"}]}}`)
		}
		if q.Query == selectedStudents {
			var users []profile
			for _, id := range q.Variables["ids"].([]any) {
				n := int(id.(float64))
				if name := map[int]string{2: "learner", 3: "second"}[n]; name != "" {
					users = append(users, profile{ID: n, Login: name})
				}
			}
			body, _ := json.Marshal(map[string]any{"data": map[string]any{"user": users}})
			return upstream(200, string(body))
		}
		return upstream(200, `{"data":{"user":[]}}`)
	})}}
	db, err := database.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if db != nil {
			db.Close()
		}
	}()
	mux := http.NewServeMux()
	registerSessionRoutes(mux, db, api, &avatarService{api: api, token: "school-test", until: time.Now().Add(time.Minute)})
	call := func(action, key string, c *http.Cookie, want int) *http.Cookie {
		body, _ := json.Marshal(map[string]any{"identifier": key, "panel": "level", "password": "test", "isAdmin": true})
		if action == "save-lab" || action == "delete-lab" {
			body = []byte(key)
		}
		if action == "add-student" && strings.HasPrefix(key, "[") {
			body = []byte(`{"selected":` + key + `}`)
		}
		req := httptest.NewRequest("POST", "https://example.org/api/auth/"+action, strings.NewReader(string(body)))
		req.Header.Set("X-Lab-Request", "1")
		if c != nil {
			req.AddCookie(c)
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatalf("%s expected %d got %d", action, want, w.Code)
		}
		if action == "labs" && want == 200 && strings.TrimSpace(w.Body.String()) != key {
			t.Fatalf("unexpected lab list %s", w.Body.String())
		}
		if action == "search-students" && want == 200 && !strings.Contains(w.Body.String(), `"login":"learner"`) {
			t.Fatal("no suggestions")
		}
		if action == "student-profile" && want == 200 && !strings.Contains(w.Body.String(), "42") {
			t.Fatal("missing student level")
		}
		if action == "student-card" && want == 200 && strings.TrimSpace(w.Body.String()) != `{"cohort":2,"firstName":"Test","gender":"female","lastName":""}` {
			t.Fatal("unexpected card fields")
		}
		if action == "login" && want == 200 {
			if strings.Contains(w.Body.String(), `"isAdmin":true`) != (key == "staff") {
				t.Fatal("wrong admin flag")
			}
			return w.Result().Cookies()[0]
		}
		if action == "students" && want == 200 && strings.TrimSpace(w.Body.String()) != `["learner","second"]` {
			t.Fatal("unexpected student list")
		}
		for _, cookie := range w.Result().Cookies() {
			if cookie.Value != "" {
				t.Fatal("unexpected session")
			}
		}
		return nil
	}
	call("students", "", nil, 401)
	call("login", "learner", nil, 403)
	admin := call("login", "staff", nil, 200)
	const first = `[{"id":2,"login":"learner"}]`
	const second = `[{"id":3,"login":"second"}]`
	call("search-students", "learner@", nil, 401)
	call("search-students", "l", admin, 400)
	call("search-students", "learner@", admin, 200)
	call("add-student", "learner", admin, 400)
	call("add-student", `[{"id":2,"login":"changed"}]`, admin, 404)
	call("login", "learner", nil, 403)
	call("add-student", first, admin, 201)
	call("add-student", first, admin, 409)
	student := call("login", "learner", nil, 200)
	call("student-profile", "learner", student, 403)
	call("student-profile", "second", admin, 404)
	call("student-profile", "learner", admin, 200)
	call("student-card", "learner", student, 403)
	call("student-card", "second", admin, 404)
	call("student-card", "learner", admin, 200)
	call("students", "", student, 403)
	call("search-students", "learner@", student, 403)
	call("add-student", second, student, 403)
	call("add-student", `[{"id":3,"login":"second"},{"id":2,"login":"learner"}]`, admin, 409)
	call("login", "second", nil, 403)
	call("add-student", second, admin, 201)
	call("students", "", admin, 200)
	const create = `{"name":"Alpha","theme":"orbit","members":["learner"]}`
	const initial = `[{"id":1,"name":"Alpha","theme":"orbit","revision":1,"members":["learner"]}]`
	const edit = `{"id":1,"revision":1,"name":"Beta","theme":"pulse","members":["second"]}`
	const final = `[{"id":1,"name":"Beta","theme":"pulse","revision":2,"members":["second"]}]`
	call("labs", "", nil, 401)
	call("save-lab", create, student, 403)
	call("save-lab", create, admin, 204)
	call("save-lab", create, admin, 409)
	call("labs", initial, student, 200)
	peer := call("login", "second", nil, 200)
	checkingPeer = true
	call("student-card", "learner", peer, 403)
	call("student-profile", "learner", peer, 403)
	if _, err = db.Exec("INSERT INTO lab_members(lab_id,student_id) VALUES(1,3)"); err != nil {
		t.Fatal(err)
	}
	call("student-card", "learner", peer, 200)
	call("student-profile", "learner", peer, 200)
	call("students", "", peer, 403)
	if _, err = db.Exec("DELETE FROM lab_members WHERE lab_id=1 AND student_id=3"); err != nil {
		t.Fatal(err)
	}
	call("student-card", "learner", peer, 403)
	call("student-profile", "learner", peer, 403)
	checkingPeer = false
	call("save-lab", strings.Replace(edit, "second", "missing", 1), admin, 400)
	call("labs", initial, admin, 200)
	call("save-lab", edit, admin, 204)
	call("save-lab", edit, admin, 409)
	call("labs", "[]", student, 200)
	call("labs", final, admin, 200)
	db.Close()
	db, err = database.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	mux = http.NewServeMux()
	registerSessionRoutes(mux, db, api, &avatarService{api: api, token: "school-test", until: time.Now().Add(time.Minute)})
	call("labs", final, call("login", "second", nil, 200), 200)
	call("login", "learner", nil, 200)

	admin = call("login", "staff", nil, 200)
	student = call("login", "second", nil, 200)
	another := call("login", "second", nil, 200)
	call("delete-student", "second", nil, 401)
	call("delete-student", "learner", student, 403)
	call("delete-student", "", admin, 400)
	call("delete-student", "missing", admin, 404)
	call("labs", final, student, 200)
	call("delete-student", "second", admin, 204)
	call("delete-student", "second", admin, 404)
	call("labs", `[{"id":1,"name":"Beta","theme":"pulse","revision":3,"members":[]}]`, admin, 200)
	call("labs", "", student, 401)
	call("session", "", another, 401)
	call("login", "second", nil, 403)
	call("login", "learner", nil, 200)
	call("student-profile", "second", admin, 404)
	call("add-student", second, admin, 201)
	call("labs", "[]", call("login", "second", nil, 200), 200)
	call("session", "", student, 401)

	// Deleting a lab removes only its roster, even for an active student.
	learner := call("login", "learner", nil, 200)
	call("save-lab", create, admin, 204)
	const remove = `{"id":2,"name":"Alpha","revision":1}`
	call("delete-lab", remove, nil, 401)
	call("delete-lab", remove, learner, 403)
	call("delete-lab", `{}`, admin, 400)
	call("delete-lab", `{"id":2,"name":"Alpha","revision":2}`, admin, 409)
	call("delete-lab", `{"id":2,"name":"Other","revision":1}`, admin, 409)
	call("labs", strings.Replace(initial, `"id":1`, `"id":2`, 1), learner, 200)
	call("delete-lab", remove, admin, 204)
	call("delete-lab", remove, admin, 409)
	call("labs", "[]", learner, 200)
	call("labs", `[{"id":1,"name":"Beta","theme":"pulse","revision":3,"members":[]}]`, admin, 200)
	call("students", "", admin, 200)
	var remaining int
	if err := db.QueryRow("SELECT count(*) FROM lab_members WHERE lab_id=2").Scan(&remaining); err != nil || remaining != 0 {
		t.Fatal("deleted lab retained members", err)
	}
}
