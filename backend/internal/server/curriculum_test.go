package server

import (
	"encoding/json"
	"testing"
)

func TestMainBranches(t *testing.T) {
	var arcs []curriculumArc
	if err := json.Unmarshal([]byte(`[
 {"name":{"text":"First"},"innerArc":{"contents":["z",{"a":["side"]},"optional","a"]}},
 {"name":{"text":"Outside"},"outerArcs":[{"contents":["other"]}]},
 {"name":{"text":"Second"},"innerArc":{"contents":["y"]}}
 ]`), &arcs); err != nil {
		t.Fatal(err)
	}
	got := mainBranches(arcs, map[string]bool{"z": true, "a": true, "side": true, "other": true, "y": true})
	if len(got) != 2 || got[0].Title != "First" || len(got[0].Names) != 2 || got[0].Names[0] != "z" || got[0].Names[1] != "a" || got[1].Title != "Second" {
		t.Fatal(got)
	}
}
