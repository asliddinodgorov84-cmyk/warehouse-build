package handler

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"go.uber.org/zap"
	"golang.org/x/crypto/bcrypt"
	"warehouse/internal/actor"
	"warehouse/internal/models"
)

func (h *Handler) login(w http.ResponseWriter, r *http.Request) {
	var req models.LoginRequest
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, "validation failed", "VALIDATION_ERROR", nil)
		return
	}

	account, err := h.accounts.ByUsername(r.Context(), req.Username)
	if err != nil || account == nil || !account.Active || account.Hash == "" {
		h.respondError(w, http.StatusUnauthorized, "invalid username or password", "UNAUTHORIZED", nil)
		return
	}
	if account.Role != "manager" && account.Role != "admin" {
		h.respondError(w, http.StatusUnauthorized, "invalid username or password", "UNAUTHORIZED", nil)
		return
	}
	if bcrypt.CompareHashAndPassword([]byte(account.Hash), []byte(req.Password)) != nil {
		h.respondError(w, http.StatusUnauthorized, "invalid username or password", "UNAUTHORIZED", nil)
		return
	}

	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		h.respondError(w, http.StatusInternalServerError, "token error", "TOKEN_ERROR", nil)
		return
	}
	token := hex.EncodeToString(buf)
	now := time.Now()
	h.sessions.Store(token, authSession{
		UserID:   account.ID,
		Role:     account.Role,
		Expires:  now.Add(sessionLife),
		LastSeen: now,
	})

	h.respondSuccess(w, http.StatusOK, "login successful", models.LoginResponse{
		Token: token,
		User: models.UserInfo{
			ID:       account.ID,
			Username: account.Username,
			FullName: account.FullName,
			Role:     account.Role,
		},
	})
}

func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	token := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	if token != "" {
		h.sessions.Delete(token)
	}
	h.respondSuccess(w, http.StatusOK, "logged out", nil)
}

func (h *Handler) listStaff(w http.ResponseWriter, r *http.Request) {
	rows, err := h.accounts.ListSellers(r.Context())
	if err != nil {
		h.handleError(w, err, "")
		return
	}
	out := make([]map[string]any, 0, len(rows))
	for _, row := range rows {
		out = append(out, map[string]any{
			"id": row.ID, "username": row.Username, "full_name": row.FullName, "role": row.Role, "is_active": row.Active,
		})
	}
	h.respondSuccess(w, http.StatusOK, "ok", out)
}

func (h *Handler) createStaff(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Username string `json:"username"`
		FullName string `json:"full_name"`
		Password string `json:"password"`
	}
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	account, err := h.accounts.CreateSeller(r.Context(), req.Username, req.FullName, req.Password)
	if err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "BAD_REQUEST", nil)
		return
	}
	h.audit(r, "create", "staff", account.ID, nil, map[string]any{"username": account.Username, "role": account.Role})
	h.respondSuccess(w, http.StatusCreated, "seller created", map[string]any{
		"id": account.ID, "username": account.Username, "full_name": account.FullName, "role": account.Role,
	})
}

func (h *Handler) audit(r *http.Request, action, entity string, entityID int64, oldValue, newValue any) {
	if err := h.ledger.WriteAudit(r.Context(), actor.Role(r.Context()), action, entity, entityID, oldValue, newValue); err != nil {
		h.logger.Warn("audit log write failed", zap.Error(err))
	}
}

func (h *Handler) sendReport(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Text string `json:"text"`
	}
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	text := strings.TrimSpace(req.Text)
	if text == "" {
		h.respondError(w, http.StatusBadRequest, "text required", "BAD_REQUEST", nil)
		return
	}
	names, err := h.accounts.DeliverReport(r.Context(), text)
	if err != nil || len(names) == 0 {
		h.respondError(w, http.StatusBadGateway, "report was not delivered", "DELIVERY_FAILED", nil)
		return
	}
	h.respondSuccess(w, http.StatusOK, "report delivered", map[string]any{"recipients": names})
}

func (h *Handler) listDebtNotices(w http.ResponseWriter, r *http.Request) {
	notices, err := h.accounts.ListDebtNotices(r.Context())
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			h.respondSuccess(w, http.StatusOK, "ok", []models.DebtNotice{})
			return
		}
		h.handleError(w, err, "")
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", notices)
}
