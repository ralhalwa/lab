package server

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

const rebootURL = "https://learn.reboot01.com/api/"

var invalidToken = errors.New("invalid token")
var unavailable = errors.New("Reboot01 unavailable")

type session struct {
	Admin   bool           `json:"-"`
	Cache   *profileCache  `json:"-"`
	Recent  *recentDetails `json:"-"`
	Login   string         `json:"-"`
	Token   string         `json:"-"`
	Expires int64          `json:"expiresAt"`
	ID      int            `json:"-"`
}

func numericID(value any) int {
	var s string
	switch v := value.(type) {
	case string:
		s = v
	case json.Number:
		s = v.String()
	}
	n, err := strconv.ParseInt(s, 10, 32)
	if err != nil || n <= 0 {
		return 0
	}
	return int(n)
}

// Only parse tokens received directly from the HTTPS sign-in service.
// These claims select a profile, never authorize a client-provided token.
func parseSession(token string) (session, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 || parts[0] == "" || parts[2] == "" {
		return session{}, invalidToken
	}
	for _, part := range parts {
		if _, err := base64.RawURLEncoding.DecodeString(part); err != nil {
			return session{}, invalidToken
		}
	}
	header, _ := base64.RawURLEncoding.DecodeString(parts[0])
	var h struct{ Alg string }
	if json.Unmarshal(header, &h) != nil || h.Alg == "" || strings.EqualFold(h.Alg, "none") {
		return session{}, invalidToken
	}
	payload, _ := base64.RawURLEncoding.DecodeString(parts[1])
	claims := map[string]any{}
	dec := json.NewDecoder(bytes.NewReader(payload))
	dec.UseNumber()
	if dec.Decode(&claims) != nil || dec.Decode(new(any)) != io.EOF {
		return session{}, invalidToken
	}
	exp, _ := claims["exp"].(json.Number)
	expires, err := exp.Int64()
	if err != nil || expires <= time.Now().Unix() {
		return session{}, invalidToken
	}
	hasura, _ := claims["https://hasura.io/jwt/claims"].(map[string]any)
	s := session{Token: token, Expires: expires}
	s.Admin = hasura["x-hasura-default-role"] == "admin"
	roles, _ := hasura["x-hasura-allowed-roles"].([]any)
	for _, role := range roles {
		if role == "admin" {
			s.Admin = true
		}
	}
	for _, field := range []any{hasura["x-hasura-user-id"], claims["x-hasura-user-id"], claims["userId"], claims["user_id"], claims["id"], claims["sub"]} {
		if s.ID = numericID(field); s.ID != 0 {
			break
		}
	}
	return s, nil
}

type reboot struct{ client *http.Client }

func (api reboot) signIn(ctx context.Context, identifier, password string) (session, int) {
	req, _ := http.NewRequestWithContext(ctx, "POST", rebootURL+"auth/signin", nil)
	req.SetBasicAuth(strings.TrimSpace(identifier), password)
	req.Header.Set("Content-Type", "application/json")
	res, err := api.client.Do(req)
	if err != nil {
		return session{}, 502
	}
	defer res.Body.Close()
	switch res.StatusCode {
	case 400, 401, 403:
		return session{}, 401
	case 429:
		return session{}, 429
	}
	if res.StatusCode/100 != 2 {
		return session{}, 502
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, 65537))
	if err != nil || len(raw) > 65536 {
		return session{}, 502
	}
	s, err := parseSession(strings.Trim(strings.TrimSpace(string(raw)), `"`))
	if err != nil {
		return session{}, 502
	}
	return s, 200
}

type queryError struct {
	Message    string
	Extensions struct{ Code string }
}

func (e queryError) Error() string { return e.Message }

func (api reboot) graphqlRequest(ctx context.Context, token, query string, variables map[string]any, out any) error {
	body, err := json.Marshal(map[string]any{"query": query, "variables": variables})
	if err != nil {
		return err
	}
	req, _ := http.NewRequestWithContext(ctx, "POST", rebootURL+"graphql-engine/v1/graphql", bytes.NewReader(body))
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	res, err := api.client.Do(req)
	if err != nil {
		return unavailable
	}
	defer res.Body.Close()
	if res.StatusCode == 403 {
		return queryError{Message: "access denied"}
	}
	if res.StatusCode == 401 {
		return invalidToken
	}
	var result struct {
		Data   json.RawMessage
		Errors []queryError
	}
	err = json.NewDecoder(io.LimitReader(res.Body, 8<<20)).Decode(&result)
	for _, e := range result.Errors {
		switch e.Extensions.Code {
		case "invalid-jwt", "jwt-expired", "invalid-token":
			return invalidToken
		}
	}
	if err != nil || res.StatusCode/100 != 2 {
		return unavailable
	}
	if len(result.Errors) > 0 {
		return result.Errors[0]
	}
	return json.Unmarshal(result.Data, out)
}

type profile struct {
	ID        int    `json:"id,omitempty"`
	Login     string `json:"login,omitempty"`
	FirstName string `json:"firstName,omitempty"`
	LastName  string `json:"lastName,omitempty"`
	Email     string `json:"email,omitempty"`
}

func (api reboot) currentUser(ctx context.Context, s session) (profile, error) {
	fallback := profile{ID: s.ID, Login: s.Login}
	if s.ID == 0 {
		return fallback, nil
	}
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	for _, fields := range []string{"id login firstName lastName email", "id login firstName lastName", "id login"} {
		var data struct{ User []profile }
		query := "query GetCurrentUser($id: Int!) { user(where: {id: {_eq: $id}}) { " + fields + " } }"
		err := api.graphqlRequest(ctx, s.Token, query, map[string]any{"id": s.ID}, &data)
		if err == invalidToken {
			return fallback, err
		}
		if e, ok := err.(queryError); ok && e.Extensions.Code == "validation-failed" {
			continue
		}
		if err == nil {
			for _, user := range data.User {
				if user.ID == s.ID {
					return user, nil
				}
			}
		}
		break
	}
	return fallback, nil
}
