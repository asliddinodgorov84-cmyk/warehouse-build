package handler

import (
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"warehouse/internal/repository"
)

func (h *Handler) ledgerRoutes(r chi.Router) {
	r.Route("/ledger", func(r chi.Router) {
		r.Get("/brands", h.listBrands)
		r.Post("/brands", h.createBrand)
		r.Put("/brands/{id}", h.updateBrand)
		r.Delete("/brands/{id}", h.removeBrand)
		r.Put("/brands/{id}/min", h.updateBrandMin)
		r.Get("/costs", h.ledgerCosts)
		r.Get("/receipts", h.ledgerReceipts)
		r.Get("/writeoffs", h.listWriteOffs)
		r.Post("/writeoffs", h.createWriteOff)
		r.Get("/inventory", h.listInventory)
		r.Post("/inventory", h.createInventory)
		r.Get("/debts", h.ledgerDebts)
		r.Put("/debts/{id}/due", h.updateDebtDue)
		r.Get("/summary", h.ledgerSummary)
		r.Get("/clients", h.ledgerClients)
		r.Get("/clients/{id}", h.ledgerClientCard)
		r.Get("/audit-logs", h.listAuditLogs)
	})
	r.Get("/alerts", h.listAlerts)
	r.Post("/alerts/{id}/seen", h.seeAlert)
	r.Get("/notices", h.listNotices)
	r.Post("/notices/{id}/seen", h.seeNotice)
	r.Get("/settings", h.getSettings)
	r.Put("/settings", h.putSettings)
	r.Post("/push-lang", h.setPushLang)
	r.Get("/tts", h.speech)
	r.Get("/assistant/gemini", h.geminiStatus)
	r.Post("/assistant/gemini", h.geminiPing)
}

// Seller (role admin) works with sales and stock only: no purchase prices, debts or reports.
var sellerRoutes = []struct {
	method string
	path   *regexp.Regexp
}{
	{http.MethodGet, regexp.MustCompile(`^/api/v1/(stock|products|sales|receipts|loaders|history|loader-rate|price-check)(/\d+)?/?$`)},
	{http.MethodGet, regexp.MustCompile(`^/api/v1/(units|counterparties/buyers|counterparties/suppliers|tts|assistant/gemini)/?$`)},
	{http.MethodPost, regexp.MustCompile(`^/api/v1/(sales|receipts|receipts/batch|counterparties|devices|assistant/gemini|auth/logout|cancel-requests)/?$`)},
}

func sellerMay(r *http.Request) bool {
	for _, route := range sellerRoutes {
		if r.Method == route.method && route.path.MatchString(r.URL.Path) {
			return true
		}
	}
	return false
}

func (h *Handler) ledgerFail(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		h.respondError(w, http.StatusNotFound, "not found", "NOT_FOUND", nil)
	case errors.Is(err, repository.ErrNotEnoughStock):
		h.respondError(w, http.StatusConflict, "недостаточно остатка: "+strings.TrimPrefix(err.Error(), repository.ErrNotEnoughStock.Error()+": ")+" т", "NOT_ENOUGH_STOCK", nil)
	case errors.Is(err, repository.ErrBrandHasStock):
		h.respondError(w, http.StatusConflict, "у марки ещё есть остаток", "BRAND_HAS_STOCK", nil)
	case err != nil && err.Error() == "brand is hidden":
		h.respondError(w, http.StatusConflict, "brand is hidden", "BRAND_HIDDEN", nil)
	default:
		h.handleError(w, err, "")
	}
}

func rowID(row repository.Row) int64 {
	switch v := row["id"].(type) {
	case int64:
		return v
	case int32:
		return int64(v)
	case float64:
		return int64(v)
	default:
		return 0
	}
}

func queryLimit(r *http.Request, fallback int) int {
	if v, err := strconv.Atoi(r.URL.Query().Get("limit")); err == nil && v > 0 && v <= 500 {
		return v
	}
	return fallback
}

func (h *Handler) createBrand(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name         string   `json:"name"`
		NameRu       string   `json:"name_ru"`
		NameUz       string   `json:"name_uz"`
		NameTg       string   `json:"name_tg"`
		BagKg        float64  `json:"bag_kg"`
		MinBags      float64  `json:"min_bags"`
		SalePriceBag *float64 `json:"sale_price_bag"`
	}
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "name, bag_kg > 0 and min_bags >= 0 are required", "BAD_REQUEST", nil)
		return
	}
	name := strings.TrimSpace(req.NameRu)
	if name == "" {
		name = strings.TrimSpace(req.Name)
	}
	if name == "" || req.BagKg <= 0 || req.MinBags < 0 {
		h.respondError(w, http.StatusBadRequest, "name, bag_kg > 0 and min_bags >= 0 are required", "BAD_REQUEST", nil)
		return
	}
	if req.SalePriceBag != nil && *req.SalePriceBag < 0 {
		h.respondError(w, http.StatusBadRequest, "sale_price_bag must be >= 0", "BAD_REQUEST", nil)
		return
	}
	row, err := h.ledger.CreateBrand(r.Context(), name, req.NameUz, req.NameTg, req.BagKg, req.MinBags, req.SalePriceBag, h.getUserID(r))
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.audit(r, "create", "brand", rowID(row), nil, row)
	h.respondSuccess(w, http.StatusCreated, "brand created", row)
}

func (h *Handler) listBrands(w http.ResponseWriter, r *http.Request) {
	rows, err := h.ledger.ListBrands(r.Context())
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", rows)
}

func (h *Handler) updateBrand(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	var req struct {
		NameRu       string   `json:"name_ru"`
		NameUz       string   `json:"name_uz"`
		NameTg       string   `json:"name_tg"`
		SalePriceBag *float64 `json:"sale_price_bag"`
		IsActive     *bool    `json:"is_active"`
	}
	if err != nil || h.bindJSON(r, &req) != nil || strings.TrimSpace(req.NameRu) == "" {
		h.respondError(w, http.StatusBadRequest, "name_ru is required", "BAD_REQUEST", nil)
		return
	}
	if req.SalePriceBag != nil && *req.SalePriceBag < 0 {
		h.respondError(w, http.StatusBadRequest, "sale_price_bag must be >= 0", "BAD_REQUEST", nil)
		return
	}
	before, err := h.ledger.BrandSnapshot(r.Context(), id)
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	active := true
	if req.IsActive != nil {
		active = *req.IsActive
	} else if current, ok := before["is_active"].(bool); ok {
		active = current
	}
	row, err := h.ledger.UpdateBrand(r.Context(), id, req.NameRu, req.NameUz, req.NameTg, req.SalePriceBag, active)
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.audit(r, "update", "brand", id, before, row)
	h.respondSuccess(w, http.StatusOK, "brand updated", row)
}

func (h *Handler) removeBrand(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}
	before, snapErr := h.ledger.BrandSnapshot(r.Context(), id)
	result, err := h.ledger.RemoveBrand(r.Context(), id)
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	if snapErr == nil {
		h.audit(r, result, "brand", id, before, map[string]any{"result": result})
	}
	h.respondSuccess(w, http.StatusOK, "brand "+result, map[string]any{"result": result})
}

func (h *Handler) updateBrandMin(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	var req struct {
		MinBags float64 `json:"min_bags"`
	}
	if err != nil || h.bindJSON(r, &req) != nil || req.MinBags < 0 {
		h.respondError(w, http.StatusBadRequest, "min_bags >= 0 is required", "BAD_REQUEST", nil)
		return
	}
	if err := h.ledger.UpdateBrandMin(r.Context(), id, req.MinBags); err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "minimum updated", nil)
}

func (h *Handler) ledgerCosts(w http.ResponseWriter, r *http.Request) {
	rows, err := h.ledger.Costs(r.Context())
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", rows)
}

func (h *Handler) ledgerReceipts(w http.ResponseWriter, r *http.Request) {
	rows, err := h.ledger.Receipts(r.Context(), queryLimit(r, 100))
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", rows)
}

func (h *Handler) listWriteOffs(w http.ResponseWriter, r *http.Request) {
	rows, err := h.ledger.WriteOffs(r.Context(), queryLimit(r, 100))
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", rows)
}

func (h *Handler) createWriteOff(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ProductID int64   `json:"product_id"`
		QtyTon    float64 `json:"qty_ton"`
		Reason    string  `json:"reason"`
		DocDate   string  `json:"doc_date"`
	}
	if err := h.bindJSON(r, &req); err != nil || req.ProductID <= 0 || req.QtyTon <= 0 || len([]rune(strings.TrimSpace(req.Reason))) < 3 {
		h.respondError(w, http.StatusBadRequest, "product_id, qty_ton > 0 and a reason (3+ characters) are required", "BAD_REQUEST", nil)
		return
	}
	if req.DocDate != "" {
		if _, err := time.Parse("2006-01-02", req.DocDate); err != nil {
			h.respondError(w, http.StatusBadRequest, "doc_date must be YYYY-MM-DD", "BAD_REQUEST", nil)
			return
		}
	}
	row, err := h.ledger.CreateWriteOff(r.Context(), req.ProductID, req.QtyTon, req.Reason, req.DocDate, h.getUserID(r))
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.audit(r, "writeoff", "write_off", rowID(row), nil, row)
	h.respondSuccess(w, http.StatusCreated, "write-off recorded", row)
}

func (h *Handler) listInventory(w http.ResponseWriter, r *http.Request) {
	rows, err := h.ledger.Inventory(r.Context(), queryLimit(r, 100))
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", rows)
}

func (h *Handler) createInventory(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ProductID int64    `json:"product_id"`
		ActualTon *float64 `json:"actual_ton"`
		Apply     bool     `json:"apply"`
		Notes     string   `json:"notes"`
	}
	if err := h.bindJSON(r, &req); err != nil || req.ProductID <= 0 || req.ActualTon == nil || *req.ActualTon < 0 {
		h.respondError(w, http.StatusBadRequest, "product_id and actual_ton >= 0 are required", "BAD_REQUEST", nil)
		return
	}
	row, err := h.ledger.CreateInventory(r.Context(), req.ProductID, *req.ActualTon, req.Apply, req.Notes, h.getUserID(r))
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.audit(r, "inventory", "inventory_count", rowID(row), map[string]any{"book_ton": row["book_ton"]}, map[string]any{
		"actual_ton": row["actual_ton"], "diff_ton": row["diff_ton"], "applied": row["applied"],
	})
	h.respondSuccess(w, http.StatusCreated, "count recorded", row)
}

func (h *Handler) ledgerDebts(w http.ResponseWriter, r *http.Request) {
	rows, err := h.ledger.Debts(r.Context())
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", rows)
}

func (h *Handler) updateDebtDue(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	var req struct {
		DueAt string `json:"due_at"`
	}
	if err != nil || h.bindJSON(r, &req) != nil {
		h.respondError(w, http.StatusBadRequest, "due_at is required", "BAD_REQUEST", nil)
		return
	}
	due, err := time.Parse(time.RFC3339, req.DueAt)
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "due_at must be RFC3339", "BAD_REQUEST", nil)
		return
	}
	oldDue, _ := h.ledger.DebtDue(r.Context(), id)
	if err := h.ledger.UpdateDebtDue(r.Context(), id, due); err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.audit(r, "debt_due", "debt", id, map[string]any{"due_at": oldDue}, map[string]any{"due_at": due.Format(time.RFC3339)})
	h.respondSuccess(w, http.StatusOK, "due date updated", nil)
}

func (h *Handler) listAuditLogs(w http.ResponseWriter, r *http.Request) {
	rows, err := h.ledger.ListAuditLogs(r.Context(), queryLimit(r, 50))
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", rows)
}

func (h *Handler) ledgerSummary(w http.ResponseWriter, r *http.Request) {
	from, to := r.URL.Query().Get("from"), r.URL.Query().Get("to")
	if _, err := time.Parse("2006-01-02", from); err != nil {
		h.respondError(w, http.StatusBadRequest, "from must be YYYY-MM-DD", "BAD_REQUEST", nil)
		return
	}
	if _, err := time.Parse("2006-01-02", to); err != nil {
		h.respondError(w, http.StatusBadRequest, "to must be YYYY-MM-DD", "BAD_REQUEST", nil)
		return
	}
	row, err := h.ledger.Summary(r.Context(), from, to)
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", row)
}

func (h *Handler) ledgerClients(w http.ResponseWriter, r *http.Request) {
	rows, err := h.ledger.Clients(r.Context())
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", rows)
}

func (h *Handler) ledgerClientCard(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}
	row, err := h.ledger.ClientCard(r.Context(), id)
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", row)
}

func (h *Handler) listAlerts(w http.ResponseWriter, r *http.Request) {
	rows, err := h.ledger.Alerts(r.Context())
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", rows)
}

func (h *Handler) seeAlert(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}
	if err := h.ledger.SeeAlert(r.Context(), id); err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "seen", nil)
}

func (h *Handler) listNotices(w http.ResponseWriter, r *http.Request) {
	rows, err := h.ledger.ListOwnerNotices(r.Context(), queryLimit(r, 30))
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", rows)
}

func (h *Handler) seeNotice(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}
	if err := h.ledger.SeeOwnerNotice(r.Context(), id); err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "seen", nil)
}

func (h *Handler) getSettings(w http.ResponseWriter, r *http.Request) {
	timeValue, err := h.ledger.GetSetting(r.Context(), "daily_report_time", "20:00")
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	rate, err := h.ledger.GetSetting(r.Context(), "loader_rate_per_bag", "")
	if err != nil {
		h.ledgerFail(w, err)
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", map[string]string{
		"daily_report_time":   timeValue,
		"daily_report_tz":     "Asia/Dushanbe",
		"loader_rate_per_bag": rate,
	})
}

func (h *Handler) putSettings(w http.ResponseWriter, r *http.Request) {
	var req struct {
		DailyReportTime  string `json:"daily_report_time"`
		LoaderRatePerBag string `json:"loader_rate_per_bag"`
	}
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "bad json", "BAD_REQUEST", nil)
		return
	}
	if strings.TrimSpace(req.LoaderRatePerBag) != "" {
		rate, err := strconv.ParseFloat(strings.ReplaceAll(strings.TrimSpace(req.LoaderRatePerBag), ",", "."), 64)
		if err != nil || rate <= 0 || rate > 1000000 {
			h.respondError(w, http.StatusBadRequest, "ставка грузчика должна быть больше нуля", "BAD_REQUEST", nil)
			return
		}
		if err := h.ledger.SetSetting(r.Context(), "loader_rate_per_bag", strconv.FormatFloat(rate, 'f', 2, 64)); err != nil {
			h.ledgerFail(w, err)
			return
		}
		h.audit(r, "update", "settings", 0, nil, map[string]any{"loader_rate_per_bag": rate})
	}
	value := strings.TrimSpace(req.DailyReportTime)
	if value == "" {
		current, err := h.ledger.GetSetting(r.Context(), "daily_report_time", "20:00")
		if err != nil {
			h.ledgerFail(w, err)
			return
		}
		value = current
	}
	parts := strings.Split(value, ":")
	if len(parts) != 2 {
		h.respondError(w, http.StatusBadRequest, "время в формате ЧЧ:ММ", "BAD_REQUEST", nil)
		return
	}
	hour, errH := strconv.Atoi(parts[0])
	minute, errM := strconv.Atoi(parts[1])
	if errH != nil || errM != nil || hour < 0 || hour > 23 || minute < 0 || minute > 59 {
		h.respondError(w, http.StatusBadRequest, "время в формате ЧЧ:ММ", "BAD_REQUEST", nil)
		return
	}
	value = fmt.Sprintf("%02d:%02d", hour, minute)
	if err := h.ledger.SetSetting(r.Context(), "daily_report_time", value); err != nil {
		h.ledgerFail(w, err)
		return
	}
	rate, _ := h.ledger.GetSetting(r.Context(), "loader_rate_per_bag", "")
	h.respondSuccess(w, http.StatusOK, "ok", map[string]string{
		"daily_report_time":   value,
		"daily_report_tz":     "Asia/Dushanbe",
		"loader_rate_per_bag": rate,
	})
}
