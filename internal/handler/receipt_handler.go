package handler

import (
	"fmt"
	"net/http"
	"strings"
	"time"

	"warehouse/internal/models"
	"warehouse/internal/repository"
)

func strconvBatch() string {
	return fmt.Sprintf("%d", time.Now().UnixNano()%1000000)
}

func itoa(n int) string {
	return fmt.Sprintf("%d", n)
}

func receiptFail(h *Handler, w http.ResponseWriter, err error) {
	switch err.Error() {
	case "purchase price is required", "sale price is required", "quantity is out of range", "brand is hidden", "product not found", "at least one brand is required":
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
	default:
		if err != nil && (strings.Contains(err.Error(), "receipts_doc_number_key") || strings.Contains(err.Error(), "duplicate key")) {
			h.respondError(w, http.StatusConflict, "такой номер документа уже есть", "DUPLICATE", nil)
			return
		}
		h.handleError(w, err, "")
	}
}

func errorsIsStock(err error) bool {
	return err != nil && (strings.Contains(err.Error(), repository.ErrNotEnoughStock.Error()) || strings.Contains(err.Error(), "not enough stock"))
}

func (h *Handler) createReceipt(w http.ResponseWriter, r *http.Request) {
	var req models.CreateReceiptRequest
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}

	userID := h.getUserID(r)
	receipt, err := h.receiptSvc.Create(r.Context(), &req, userID)
	if err != nil {
		receiptFail(h, w, err)
		return
	}
	h.audit(r, "create", "receipt", receipt.ID, nil, map[string]any{"unit_price_ton": receipt.UnitPriceTon, "qty_ton": receipt.QtyTon})
	h.respondSuccess(w, http.StatusCreated, "receipt created", receipt)
}

func (h *Handler) createReceiptBatch(w http.ResponseWriter, r *http.Request) {
	var req struct {
		DocDate    string                         `json:"doc_date"`
		SupplierID int64                          `json:"supplier_id"`
		Notes      string                         `json:"notes"`
		Lines      []models.CreateReceiptRequest  `json:"lines"`
	}
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if req.DocDate == "" || len(req.Lines) == 0 {
		h.respondError(w, http.StatusBadRequest, "doc_date and lines are required", "BAD_REQUEST", nil)
		return
	}
	batch := req.DocDate + "-" + strconvBatch()
	lines := make([]*models.CreateReceiptRequest, 0, len(req.Lines))
	for i := range req.Lines {
		line := req.Lines[i]
		if line.DocDate == "" {
			line.DocDate = req.DocDate
		}
		if line.SupplierID == 0 {
			line.SupplierID = req.SupplierID
		}
		if line.Notes == "" {
			line.Notes = req.Notes
		}
		if line.DocNumber == "" {
			line.DocNumber = batch + "-" + itoa(i+1)
		}
		line.BatchKey = batch
		if err := h.validateStruct(&line); err != nil {
			h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
			return
		}
		lines = append(lines, &line)
	}
	receipts, err := h.receiptSvc.CreateBatch(r.Context(), lines, h.getUserID(r))
	if err != nil {
		receiptFail(h, w, err)
		return
	}
	for _, receipt := range receipts {
		h.audit(r, "create", "receipt", receipt.ID, nil, map[string]any{"batch": batch, "qty_ton": receipt.QtyTon})
	}
	h.respondSuccess(w, http.StatusCreated, "receipts created", receipts)
}

func (h *Handler) cancelReceipt(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}
	if err := h.receiptSvc.Cancel(r.Context(), id); err != nil {
		if errorsIsStock(err) {
			h.respondError(w, http.StatusConflict, "нельзя отменить приход: цемент уже продан", "NOT_ENOUGH_STOCK", nil)
			return
		}
		h.handleError(w, err, "receipt not found")
		return
	}
	h.audit(r, "cancel", "receipt", id, nil, map[string]any{"status": "cancelled"})
	h.respondSuccess(w, http.StatusOK, "receipt cancelled", nil)
}

func (h *Handler) getReceipt(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	receipt, err := h.receiptSvc.GetByID(r.Context(), id)
	if err != nil {
		h.handleError(w, err, "receipt not found")
		return
	}
	if receipt == nil {
		h.respondError(w, http.StatusNotFound, "receipt not found", "NOT_FOUND", nil)
		return
	}

	h.respondJSON(w, http.StatusOK, receipt)
}

func (h *Handler) listReceipts(w http.ResponseWriter, r *http.Request) {
	page, pageSize := h.parseQuery(r)
	search := r.URL.Query().Get("search")

	receipts, total, err := h.receiptSvc.List(r.Context(), page, pageSize, search)
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondJSON(w, http.StatusOK, models.PaginatedResponse{
		Data:       receipts,
		Page:       page,
		PageSize:   pageSize,
		Total:      total,
		TotalPages: (int(total) + pageSize - 1) / pageSize,
	})
}

func (h *Handler) updateReceipt(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	var req models.CreateReceiptRequest
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}

	before, _ := h.receiptSvc.GetByID(r.Context(), id)
	userID := h.getUserID(r)
	receipt, err := h.receiptSvc.Update(r.Context(), id, &req, userID)
	if err != nil {
		h.handleError(w, err, "receipt not found")
		return
	}
	var oldPrice any
	if before != nil {
		oldPrice = before.UnitPriceTon
	}
	h.audit(r, "price", "receipt", receipt.ID, map[string]any{"unit_price_ton": oldPrice}, map[string]any{"unit_price_ton": receipt.UnitPriceTon})
	h.respondSuccess(w, http.StatusOK, "receipt updated", receipt)
}

func (h *Handler) deleteReceipt(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	if err := h.receiptSvc.Delete(r.Context(), id); err != nil {
		h.handleError(w, err, "receipt not found")
		return
	}

	h.respondSuccess(w, http.StatusOK, "receipt deleted", nil)
}
