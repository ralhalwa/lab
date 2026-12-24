package server

import (
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

func registerAuth(mux *http.ServeMux, db *sql.DB) {
	api := reboot{&http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
	registerSessionRoutes(mux, db, api, newAvatarService())
}
func registerSessionRoutes(mux *http.ServeMux, db *sql.DB, api reboot, school *avatarService) {
	var sessions sync.Map
	var accessMu sync.Mutex // Serialize student session registration with access removal.
	registerAvatars(mux, &sessions, school, db)
	mux.HandleFunc("POST /api/auth/{action}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		// Require a same-origin JS request, including when behind Vite's proxy.
		if r.Header.Get("X-Lab-Request") != "1" || r.Header.Get("Sec-Fetch-Site") == "cross-site" {
			w.WriteHeader(403)
			return
		}
		host, _, err := net.SplitHostPort(r.Host)
		if err != nil {
			host = r.Host
		}
		local := host == "localhost" || net.ParseIP(host).IsLoopback()
		cookie := &http.Cookie{Name: sessionCookie, Path: "/api", HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: !local || r.TLS != nil}
		previous, _ := r.Cookie(cookie.Name)
		clearSession := func() {
			if previous != nil {
				sessions.Delete(previous.Value)
			}
			cookie.MaxAge = -1
			http.SetCookie(w, cookie)
		}
		var s session
		action := r.PathValue("action")
		switch action {
		case "logout":
			clearSession()
			w.WriteHeader(204)
			return
		case "login":
			var input struct{ Identifier, Password string }
			if json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384)).Decode(&input) != nil || strings.TrimSpace(input.Identifier) == "" || input.Password == "" {
				w.WriteHeader(400)
				return
			}
			var status int
			s, status = api.signIn(r.Context(), input.Identifier, input.Password)
			if status != 200 {
				w.WriteHeader(status)
				return
			}
			if s.ID <= 0 {
				w.WriteHeader(502)
				return
			}
		case "submit-task", "submissions", "submission-file", "review-submission", "review-count", "lab-posts", "publish-post", "post-file", "post-image", "delete-post", "lab-events", "save-lab-event", "delete-lab-event", "groups", "save-group", "delete-group", "lab-map", "lab-candidates", "lab-winner", "delete-student", "labs", "save-lab", "delete-lab", "student-profile", "student-card", "students", "search-students", "add-student", "session", "joined", "identity", "details", "curriculum", "level", "xp":
			if previous != nil {
				if value, ok := sessions.Load(previous.Value); ok {
					s = value.(session)
				}
			}
			if s.Expires <= time.Now().Unix() {
				clearSession()
				w.WriteHeader(401)
				return
			}
		default:
			w.WriteHeader(404)
			return
		}
		if action == "delete-student" {
			if !s.Admin {
				w.WriteHeader(403)
				return
			}
			var input struct{ Identifier string }
			if json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384)).Decode(&input) != nil || strings.TrimSpace(input.Identifier) == "" {
				w.WriteHeader(400)
				return
			}
			accessMu.Lock()
			defer accessMu.Unlock()
			id, status := deleteStudent(r.Context(), db, input.Identifier)
			if status == http.StatusNoContent {
				sessions.Range(func(key, value any) bool {
					active := value.(session)
					if !active.Admin && active.ID == id {
						sessions.Delete(key)
					}
					return true
				})
			}
			w.WriteHeader(status)
			return
		}
		if action == "lab-map" || action == "lab-candidates" || action == "lab-winner" {
			api.labMap(w, r, db, s, action)
			return
		}
		if action == "groups" || action == "save-group" || action == "delete-group" {
			manageGroups(w, r, db, s, action)
			return
		}
		switch action {
		case "submit-task", "submissions", "submission-file", "review-submission", "review-count", "lab-posts", "publish-post", "post-file", "post-image", "delete-post":
			labPosts(w, r, db, s, action)
			return
		}
		if action == "lab-events" || action == "save-lab-event" || action == "delete-lab-event" {
			labEvents(w, r, db, s, action)
			return
		}
		if action == "labs" {
			listLabs(w, r, db, s)
			return
		}
		if action == "save-lab" || action == "delete-lab" {
			if !s.Admin {
				w.WriteHeader(403)
				return
			}
			if action == "delete-lab" {
				deleteLab(w, r, db)
			} else {
				saveLab(w, r, db)
			}
			return
		}
		if action == "student-profile" || action == "student-card" || action == "students" || action == "search-students" || action == "add-student" {
			if !s.Admin && action != "student-card" && action != "student-profile" {
				w.WriteHeader(403)
				return
			}
			api.manageStudents(w, r, db, s, action, school)
			return
		}
		if action != "login" && action != "session" {
			status := api.servePanel(r.Context(), w, s, action)
			if status == 401 {
				clearSession()
			}
			if status != 200 {
				w.WriteHeader(status)
			}
			return
		}
		if action == "login" {
			if !s.Admin {
				if status := studentAccess(r.Context(), db, s.ID); status != 200 {
					clearSession()
					w.WriteHeader(status)
					return
				}
			}
			s.Cache = &profileCache{}
		}
		user, next, err := s.Cache.sync(time.Now(), r.Header.Get("X-Lab-Refresh") == "1", func() (profile, error) {
			return api.currentUser(r.Context(), s)
		})
		if err == invalidToken || s.Expires <= time.Now().Unix() {
			clearSession()
			w.WriteHeader(401)
			return
		}
		if action == "login" {
			if !s.Admin {
				accessMu.Lock()
				defer accessMu.Unlock()
				if status := studentAccess(r.Context(), db, s.ID); status != 200 {
					clearSession()
					w.WriteHeader(status)
					return
				}
			}
			if previous != nil {
				sessions.Delete(previous.Value)
			}
			s.Recent = &recentDetails{}
			key := rand.Text()
			sessions.Store(key, s)
			cookie.Value = key
			cookie.Expires = time.Unix(s.Expires, 0)
			time.AfterFunc(time.Until(cookie.Expires), func() { sessions.Delete(key) })
			http.SetCookie(w, cookie)
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(struct {
			Admin    bool    `json:"isAdmin"`
			User     profile `json:"user"`
			Expires  int64   `json:"expiresAt"`
			NextSync int64   `json:"nextSync"`
		}{s.Admin, user, s.Expires, next.UnixMilli()})
	})
}
