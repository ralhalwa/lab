package server

import (
	"bytes"
	"image"
	"image/png"
	"mime/multipart"
	"net/http/httptest"
	"strings"
	"testing"

	"lab.local/backend/internal/database"
)

func TestLabStream(t *testing.T) {
	db, err := database.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	exec := func(q string) {
		t.Helper()
		if _, err := db.Exec(q); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO students(reboot_id,login,added_by) VALUES(2,'alice',1),(3,'bob',1);
 INSERT INTO labs(name,theme) VALUES('One','orbit'),('Two','nova');
 INSERT INTO lab_members VALUES(1,2),(2,3)`)
	call := func(id int, action, kind, file string, status int, images ...string) *httptest.ResponseRecorder {
		t.Helper()
		var b bytes.Buffer
		form := multipart.NewWriter(&b)
		form.WriteField("title", "Lab update")
		form.WriteField("kind", kind)
		if kind == "task" {
			form.WriteField("due", "2027-03-31")
		}
		if file != "" {
			part, err := form.CreateFormFile("file", "example.png")
			if err != nil {
				t.Fatal(err)
			}
			if _, err = part.Write([]byte(file)); err != nil {
				t.Fatal(err)
			}
		}
		for _, photo := range images {
			part, err := form.CreateFormFile("images", "photo.png")
			if err != nil {
				t.Fatal(err)
			}
			if _, err = part.Write([]byte(photo)); err != nil {
				t.Fatal(err)
			}
		}
		form.Close()
		r := httptest.NewRequest("POST", "/?lab=1&post=1&image=0", &b)
		r.Header.Set("Content-Type", form.FormDataContentType())
		w := httptest.NewRecorder()
		labPosts(w, r, db, session{Admin: id == 1, ID: id, Login: "host"}, action)
		if w.Code != status {
			t.Fatalf("%s: %d expected %d", action, w.Code, status)
		}
		return w
	}
	const file = "example document"
	call(2, "publish-post", "task", "", 403)
	call(1, "publish-post", "bad", "", 400)
	var photo bytes.Buffer
	if err := png.Encode(&photo, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		t.Fatal(err)
	}
	call(1, "publish-post", "announcement", file, 415, photo.String(), "invalid")
	call(1, "publish-post", "task", file, 204, photo.String(), photo.String())
	inline := call(2, "post-image", "", "", 200)
	if inline.Body.String() != photo.String() || inline.Header().Get("Content-Disposition") != "inline" || inline.Header().Get("Content-Type") != "image/png" {
		t.Fatal("wrong inline image")
	}
	call(3, "post-image", "", "", 404)
	call(1, "publish-post", "announcement", "", 204, photo.String())
	call(1, "publish-post", "resource", "", 204)
	got := call(2, "lab-posts", "", "", 200).Body.String()
	if !strings.Contains(got, `"images":2`) || !strings.Contains(got, `"images":1`) || strings.Count(got, "Lab update") != 3 || !strings.Contains(got, "2027-03-31") || strings.Contains(got, file) {
		t.Fatal(got)
	}
	download := call(2, "post-file", "", "", 200)
	if download.Body.String() != file || download.Header().Get("Content-Type") != "application/octet-stream" {
		t.Fatal("wrong download")
	}
	call(3, "post-file", "", "", 404)
	if call(3, "lab-posts", "", "", 200).Body.String() != "[]\n" {
		t.Fatal("nonmember can see posts")
	}
	call(2, "delete-post", "", "", 403)
	exec("DELETE FROM lab_members WHERE student_id=2")
	call(2, "post-file", "", "", 404)
	call(2, "post-image", "", "", 404)
	call(1, "delete-post", "", "", 204)
	call(1, "post-image", "", "", 404)
	call(1, "post-file", "", "", 404)
	exec("DELETE FROM labs WHERE id=1")
	if call(1, "lab-posts", "", "", 200).Body.String() != "[]\n" {
		t.Fatal("lab deletion left posts")
	}
}

func TestLabUploadLimit(t *testing.T) {
	const limit = 50 << 20
	for _, size := range []int{limit, limit + 1} {
		var body bytes.Buffer
		form := multipart.NewWriter(&body)
		part, err := form.CreateFormFile("file", "slides.pptx")
		if err != nil {
			t.Fatal(err)
		}
		body.Grow(size + 512)
		if _, err := part.Write(make([]byte, size)); err != nil {
			t.Fatal(err)
		}
		if err := form.Close(); err != nil {
			t.Fatal(err)
		}
		r := httptest.NewRequest("POST", "/", &body)
		r.Header.Set("Content-Type", form.FormDataContentType())
		w := httptest.NewRecorder()
		_, _, data, ok := readUpload(w, r)
		if size == limit && (!ok || len(data) != size) {
			t.Fatalf("limit rejected: %d", w.Code)
		}
		if size > limit && (ok || w.Code != 413) {
			t.Fatalf("expected 413, got %d", w.Code)
		}
	}
}
