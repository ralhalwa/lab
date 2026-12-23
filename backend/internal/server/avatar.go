package server

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	_ "golang.org/x/image/webp"
)

const sessionCookie = "lab_api_session"

type avatarRef struct {
	ID   int
	File string
}

func uploadID(raw json.RawMessage) string {
	var encoded string
	if json.Unmarshal(raw, &encoded) == nil {
		raw = []byte(encoded)
	}
	var attrs map[string]json.RawMessage
	if json.Unmarshal(raw, &attrs) != nil {
		return ""
	}
	file := attrs["pro-picUploadId"]
	var text string
	if json.Unmarshal(file, &text) == nil {
		return strings.TrimSpace(text)
	}
	var id int64
	if json.Unmarshal(file, &id) == nil && id > 0 {
		return strconv.FormatInt(id, 10)
	}
	return ""
}

func (api reboot) lookupPhoto(ctx context.Context, token, login string) (avatarRef, int) {
	var data struct {
		User []struct {
			ID    int
			Login string
			Attrs json.RawMessage
		}
	}
	err := api.graphqlRequest(ctx, token, avatarQuery, map[string]any{"login": login}, &data)
	if err == invalidToken {
		return avatarRef{}, 401
	}
	if _, ok := err.(queryError); ok {
		return avatarRef{}, 403
	}
	if err != nil {
		return avatarRef{}, 502
	}
	if len(data.User) != 1 || data.User[0].ID <= 0 || data.User[0].Login != login {
		return avatarRef{}, 403
	}
	ref := avatarRef{data.User[0].ID, uploadID(data.User[0].Attrs)}
	if ref.File == "" {
		return avatarRef{}, 404
	}
	return ref, 200
}

func (api reboot) storage(ctx context.Context, token string, ref avatarRef) (*http.Response, int) {
	params := url.Values{"token": {token}, "fileId": {ref.File}, "userId": {strconv.Itoa(ref.ID)}}
	req, err := http.NewRequestWithContext(ctx, "GET", rebootURL+"storage?"+params.Encode(), nil)
	if err != nil {
		return nil, 502
	}
	res, err := api.client.Do(req)
	if err != nil {
		return nil, 502
	}
	if res.StatusCode == 200 {
		return res, 200
	}
	res.Body.Close()
	switch res.StatusCode {
	case 401, 403, 404:
		return nil, res.StatusCode
	}
	return nil, 502
}

func readImage(body io.Reader) panelResponse {
	const limit = 8 << 20
	data, err := io.ReadAll(io.LimitReader(body, limit+1))
	if err != nil {
		return panelResponse{status: 502}
	}
	if len(data) > limit {
		return panelResponse{status: 413}
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width > 16000000/cfg.Height {
		return panelResponse{status: 415}
	}
	switch format {
	case "jpeg", "png", "gif", "webp":
	default:
		return panelResponse{status: 415}
	}
	if _, _, err = image.Decode(bytes.NewReader(data)); err != nil {
		return panelResponse{status: 415}
	}
	return panelResponse{200, "image/" + format, data}
}

func (a *avatarService) fetch(ctx context.Context, s session, login string, expectedID int) panelResponse {
	// Admin directory searches may include people outside the local roster.
	// Those lookups still require the requesting admin's upstream permissions.
	var permitted avatarRef
	if expectedID == 0 {
		ref, status := a.api.lookupPhoto(ctx, s.Token, login)
		if status != 200 {
			return panelResponse{status: status}
		}
		res, status := a.api.storage(ctx, s.Token, ref)
		if status != 200 {
			return panelResponse{status: status}
		}
		// Some upstream errors use HTTP 200 with an HTML or JSON body.
		visible := readImage(res.Body)
		res.Body.Close()
		if visible.status != 200 {
			return panelResponse{status: 403}
		}
		permitted = ref
	}
	for range 2 {
		token, status := a.getRebootAdminToken(ctx)
		if status != 200 {
			return panelResponse{status: status}
		}
		ref, status := a.api.lookupPhoto(ctx, token, login)
		if status == 401 {
			a.invalidate(token)
			continue
		}
		if status != 200 {
			return panelResponse{status: status}
		}
		if (expectedID != 0 && ref.ID != expectedID) || (expectedID == 0 && ref != permitted) {
			return panelResponse{status: 403}
		}
		res, status := a.api.storage(ctx, token, ref)
		if status == 401 {
			a.invalidate(token)
			continue
		}
		if status != 200 {
			return panelResponse{status: status}
		}
		defer res.Body.Close()
		return readImage(res.Body)
	}
	return panelResponse{status: 502}
}

func registerAvatars(mux *http.ServeMux, sessions *sync.Map, a *avatarService, db *sql.DB) {
	serve := func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Vary", "Cookie")
		w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
		if site := r.Header.Get("Sec-Fetch-Site"); site != "" && site != "same-origin" && site != "none" {
			w.WriteHeader(403)
			return
		}
		cookie, err := r.Cookie(sessionCookie)
		if err != nil {
			w.WriteHeader(401)
			return
		}
		v, ok := sessions.Load(cookie.Value)
		if !ok {
			w.WriteHeader(401)
			return
		}
		s := v.(session)
		if s.Expires <= time.Now().Unix() {
			w.WriteHeader(401)
			return
		}
		s.Cache.mu.Lock()
		s.Login = s.Cache.user.Login
		p := s.Cache.panels["avatar"]
		s.Cache.mu.Unlock()
		if s.ID <= 0 || s.Login == "" || p == nil {
			w.WriteHeader(403)
			return
		}
		login := s.Login
		if r.URL.Path == "/api/avatar" {
			login = strings.TrimSpace(r.URL.Query().Get("login"))
			if login == "" || len(login) > 256 {
				w.WriteHeader(400)
				return
			}
		}
		expectedID := 0
		if login == s.Login {
			expectedID = s.ID
		} else if !s.Admin {
			id, status := studentViewID(r.Context(), db, s, login)
			if status != 200 {
				w.WriteHeader(status)
				return
			}
			expectedID = id
		}
		load := func() panelResponse { return a.fetch(r.Context(), s, login, expectedID) }
		var out panelResponse
		if login == s.Login {
			out = p.read(load)
		} else {
			out = load()
		}
		if _, ok := sessions.Load(cookie.Value); !ok || s.Expires <= time.Now().Unix() {
			w.WriteHeader(401)
			return
		}
		if out.status != 200 {
			w.WriteHeader(out.status)
			return
		}
		if s.Admin || login == s.Login {
			w.Header().Set("Cache-Control", "private, max-age=3600")
		}
		w.Header().Set("Content-Type", out.mime)
		w.Write(out.body)
	}
	mux.HandleFunc("GET /api/avatar", serve)
	mux.HandleFunc("GET /api/avatar/current", serve)
}
