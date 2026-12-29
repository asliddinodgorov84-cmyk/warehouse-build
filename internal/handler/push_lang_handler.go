package handler

import (
	"net/http"

	"warehouse/internal/service"
)

// setPushLang remembers whether staff push texts go out in Tajik or stay Russian.
// The route is not in sellerRoutes, so only the boss reaches it.
func (h *Handler) setPushLang(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Lang string `json:"lang"`
	}
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "bad json", "BAD_REQUEST", nil)
		return
	}
	if req.Lang != "tg" && req.Lang != "ru" {
		h.respondError(w, http.StatusBadRequest, "validation failed", "BAD_REQUEST", nil)
		return
	}
	if err := h.ledger.SetSetting(r.Context(), service.PushLangSetting, req.Lang); err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", map[string]string{"lang": req.Lang})
}
