package server

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	_ "golang.org/x/image/webp"
)

const maxPostFile = 50 << 20

type labPost struct {
	Images   int    `json:"images"`
	ID       int64  `json:"id"`
	Kind     string `json:"kind"`
	Author   string `json:"author"`
	Created  string `json:"created"`
	Title    string `json:"title"`
	Body     string `json:"body"`
	Due      string `json:"due"`
	Filename string `json:"filename"`
	Media    string `json:"media"`
	Size     int    `json:"size"`
}

func labPosts(w http.ResponseWriter, r *http.Request, db *sql.DB, s session, action string) {
	ctx := r.Context()
	labID, err := strconv.ParseInt(r.URL.Query().Get("lab"), 10, 64)
	if err != nil || labID <= 0 {
		w.WriteHeader(400)
		return
	}
	switch action {
	case "submit-task", "submissions", "submission-file", "review-submission", "review-count":
		taskWork(w, r, db, s, labID, action)
		return
	}
	if !s.Admin && (action == "publish-post" || action == "delete-post") {
		w.WriteHeader(403)
		return
	}
	if action == "publish-post" {
		if s.Cache != nil {
			s.Cache.mu.Lock()
			s.Login = s.Cache.user.Login
			s.Cache.mu.Unlock()
		}
		publishPost(w, r, db, s, labID)
		return
	}
	if action == "lab-posts" {
		rows, err := db.QueryContext(ctx, `SELECT id,kind,author,created,title,body,due,filename,media,coalesce(length(content),0), (SELECT count(*) FROM post_images WHERE post_id=lab_posts.id)
    FROM lab_posts WHERE lab_id=? AND `+visibleLab+" ORDER BY id DESC", labID, s.Admin, s.ID)
		if err != nil {
			w.WriteHeader(503)
			return
		}
		defer rows.Close()
		posts := []labPost{}
		for rows.Next() {
			var p labPost
			if rows.Scan(&p.ID, &p.Kind, &p.Author, &p.Created, &p.Title, &p.Body, &p.Due, &p.Filename, &p.Media, &p.Size, &p.Images) != nil {
				w.WriteHeader(503)
				return
			}
			posts = append(posts, p)
		}
		if rows.Err() != nil {
			w.WriteHeader(503)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(posts)
		return
	}
	id, err := strconv.ParseInt(r.URL.Query().Get("post"), 10, 64)
	if err != nil || id <= 0 {
		w.WriteHeader(400)
		return
	}
	if action == "delete-post" {
		err = db.QueryRowContext(ctx, "DELETE FROM lab_posts WHERE lab_id=? AND id=? RETURNING id", labID, id).Scan(&id)
		if err == sql.ErrNoRows {
			w.WriteHeader(404)
		} else if err != nil {
			w.WriteHeader(503)
		} else {
			w.WriteHeader(204)
		}
		return
	}
	var data []byte
	var name, media string
	if action == "post-image" {
		position, parseErr := strconv.Atoi(r.URL.Query().Get("image"))
		if parseErr != nil || position < 0 {
			w.WriteHeader(400)
			return
		}
		err = db.QueryRowContext(ctx, `SELECT i.media,i.content FROM post_images i JOIN lab_posts p ON p.id=i.post_id
        WHERE p.lab_id=? AND p.id=? AND i.position=? AND `+visibleLab, labID, id, position, s.Admin, s.ID).Scan(&media, &data)
	} else {
		err = db.QueryRowContext(ctx, "SELECT filename,media,content FROM lab_posts WHERE lab_id=? AND id=? AND content IS NOT NULL AND "+visibleLab, labID, id, s.Admin, s.ID).Scan(&name, &media, &data)
	}
	if err == sql.ErrNoRows {
		w.WriteHeader(404)
		return
	}
	if err != nil {
		w.WriteHeader(503)
		return
	}
	if action == "post-image" {
		w.Header().Set("Content-Type", media)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Disposition", "inline")
		w.Write(data)
		return
	}
	sendAttachment(w, name, media, data)
}

func sendAttachment(w http.ResponseWriter, name, media string, data []byte) {
	w.Header().Set("Content-Type", media)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": name}))
	w.Write(data)
}

func publishPost(w http.ResponseWriter, r *http.Request, db *sql.DB, s session, labID int64) {
	file, images, ok := readUploads(w, r, true)
	if !ok {
		return
	}
	kind := r.PostForm.Get("kind")
	title := strings.TrimSpace(r.PostForm.Get("title"))
	body := strings.TrimSpace(r.PostForm.Get("body"))
	due := r.PostForm.Get("due")
	_, dateErr := time.Parse(time.DateOnly, due)
	if (kind != "announcement" && kind != "task" && kind != "resource") || title == "" || utf8.RuneCountInString(title) > 120 || utf8.RuneCountInString(body) > 5000 || (due != "" && (kind != "task" || dateErr != nil)) {
		w.WriteHeader(400)
		return
	}
	var id int64
	tx, err := db.BeginTx(r.Context(), nil)
	if err != nil {
		w.WriteHeader(503)
		return
	}
	defer tx.Rollback()
	err = tx.QueryRowContext(r.Context(), `INSERT INTO lab_posts(lab_id,kind,author,title,body,due,filename,media,content)
 SELECT id,?,?,?,?,?,?,?,? FROM labs WHERE id=? RETURNING id`, kind, s.Login, title, body, due, file.name, file.media, file.data, labID).Scan(&id)
	if err == sql.ErrNoRows {
		w.WriteHeader(404)
		return
	}
	if err != nil {
		w.WriteHeader(503)
		return
	}
	for position, img := range images {
		if _, err = tx.ExecContext(r.Context(), "INSERT INTO post_images(post_id,position,media,content) VALUES(?,?,?,?)", id, position, img.media, img.data); err != nil {
			w.WriteHeader(503)
			return
		}
	}
	if tx.Commit() != nil {
		w.WriteHeader(503)
		return
	}
	w.WriteHeader(204)
}

type upload struct {
	name, media string
	data        []byte
}

func readUpload(w http.ResponseWriter, r *http.Request) (string, string, []byte, bool) {
	file, _, ok := readUploads(w, r, false)
	return file.name, file.media, file.data, ok
}

func readUploads(w http.ResponseWriter, r *http.Request, allowImages bool) (attachment upload, images []upload, ok bool) {
	// Allow slow uploads without extending deadlines for ordinary API requests.
	controller := http.NewResponseController(w)
	controller.SetReadDeadline(time.Now().Add(5 * time.Minute))
	controller.SetWriteDeadline(time.Now().Add(6 * time.Minute))
	r.Body = http.MaxBytesReader(w, r.Body, maxPostFile+65536)
	if err := r.ParseMultipartForm(4 << 20); err != nil {
		var limit *http.MaxBytesError
		if errors.As(err, &limit) {
			w.WriteHeader(413)
		} else {
			w.WriteHeader(400)
		}
		return
	}
	defer r.MultipartForm.RemoveAll()
	files := r.MultipartForm.File["file"]
	photos := r.MultipartForm.File["images"]
	if len(files) > 1 || len(photos) > 6 || (!allowImages && len(photos) > 0) {
		w.WriteHeader(400)
		return
	}
	var total int64
	for _, f := range append(photos, files...) {
		total += f.Size
	}
	if total > maxPostFile {
		w.WriteHeader(413)
		return
	}
	if len(files) == 1 {
		var valid bool
		attachment, valid = readPart(w, files[0])
		if !valid {
			return
		}
	}
	for _, f := range photos {
		img, valid := readPart(w, f)
		if !valid {
			return
		}
		config, _, err := image.DecodeConfig(bytes.NewReader(img.data))
		if err != nil || !strings.HasPrefix(img.media, "image/") || config.Width <= 0 || config.Height <= 0 || int64(config.Width)*int64(config.Height) > 50000000 {
			w.WriteHeader(415)
			return
		}
		images = append(images, img)
	}
	return attachment, images, true
}

func readPart(w http.ResponseWriter, f *multipart.FileHeader) (item upload, ok bool) {
	if f.Size == 0 || len(f.Filename) > 255 {
		w.WriteHeader(400)
		return
	}
	file, err := f.Open()
	if err != nil {
		w.WriteHeader(503)
		return
	}
	defer file.Close()
	item.data = make([]byte, f.Size)
	_, err = io.ReadFull(file, item.data)
	if err != nil {
		w.WriteHeader(503)
		return
	}
	item.name = f.Filename
	switch detected := http.DetectContentType(item.data); detected {
	case "image/jpeg", "image/png", "image/gif", "image/webp":
		item.media = detected
	default:
		item.media = "application/octet-stream"
	}
	ok = true
	return
}
