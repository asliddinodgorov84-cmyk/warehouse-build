package handler

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"warehouse/internal/actor"
)

func (h *Handler) getLoaderRate(w http.ResponseWriter, r *http.Request) {
	rate, err := h.ledger.GetSetting(r.Context(), "loader_rate_per_bag", "")
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", map[string]string{"loader_rate_per_bag": rate})
}

func (h *Handler) priceCheck(w http.ResponseWriter, r *http.Request) {
	productID, err := strconv.ParseInt(r.URL.Query().Get("product_id"), 10, 64)
	price, err2 := strconv.ParseFloat(r.URL.Query().Get("sale_price_bag"), 64)
	if err != nil || err2 != nil || productID <= 0 || price <= 0 {
		h.respondError(w, http.StatusBadRequest, "product_id and sale_price_bag are required", "BAD_REQUEST", nil)
		return
	}
	below, err := h.saleRepoBelow(r, productID, price)
	if err != nil {
		h.handleError(w, err, "")
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", map[string]any{"below_cost": below})
}

func (h *Handler) saleRepoBelow(r *http.Request, productID int64, price float64) (bool, error) {
	return h.saleSvc.BelowCost(r.Context(), productID, price)
}

func (h *Handler) history(w http.ResponseWriter, r *http.Request) {
	from, to := r.URL.Query().Get("from"), r.URL.Query().Get("to")
	if from == "" {
		from = time.Now().Format("2006-01-02")
	}
	if to == "" {
		to = from
	}
	rows, err := h.ledger.History(r.Context(), from, to, r.URL.Query().Get("brand"), r.URL.Query().Get("person"))
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	if actor.Role(r.Context()) != "manager" {
		for _, row := range rows {
			if row["kind"] == "receipt" {
				delete(row, "amount")
				delete(row, "unit_price_ton")
			}
		}
	}
	h.respondSuccess(w, http.StatusOK, "ok", rows)
}

func (h *Handler) loaderReport(w http.ResponseWriter, r *http.Request) {
	from, to := r.URL.Query().Get("from"), r.URL.Query().Get("to")
	if _, err := time.Parse("2006-01-02", from); err != nil {
		h.respondError(w, http.StatusBadRequest, "from must be YYYY-MM-DD", "BAD_REQUEST", nil)
		return
	}
	if _, err := time.Parse("2006-01-02", to); err != nil {
		h.respondError(w, http.StatusBadRequest, "to must be YYYY-MM-DD", "BAD_REQUEST", nil)
		return
	}
	rows, err := h.ledger.LoaderReport(r.Context(), from, to)
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", rows)
}

func (h *Handler) createCancelRequest(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Kind string `json:"kind"`
		ID   int64  `json:"id"`
		Note string `json:"note"`
	}
	if err := h.bindJSON(r, &req); err != nil || req.ID <= 0 || (req.Kind != "sale" && req.Kind != "receipt") {
		h.respondError(w, http.StatusBadRequest, "kind and id are required", "BAD_REQUEST", nil)
		return
	}
	note := strings.TrimSpace(req.Note)
	if note == "" {
		note = "продавец просит отменить запись"
	}
	title := "Просьба отменить продажу"
	if req.Kind == "receipt" {
		title = "Просьба отменить приход"
	}
	if _, err := h.ledger.SaveOwnerNotice(r.Context(), "cancel_request", title, note, map[string]string{
		"kind": req.Kind,
		"id":   strconv.FormatInt(req.ID, 10),
	}); err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusCreated, "cancel requested", nil)
}
