package handler

import (
	"errors"
	"net/http"
	"strings"

	"warehouse/internal/models"
	"warehouse/internal/repository"
)

func saleFail(h *Handler, w http.ResponseWriter, err error, notFound string) {
	if errors.Is(err, repository.ErrNotEnoughStock) || strings.Contains(err.Error(), "not enough stock") || strings.Contains(err.Error(), "недостаточно остатка") {
		h.respondError(w, http.StatusConflict, err.Error(), "NOT_ENOUGH_STOCK", nil)
		return
	}
	h.handleError(w, err, notFound)
}

func (h *Handler) createSale(w http.ResponseWriter, r *http.Request) {
	var req models.CreateSaleRequest
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}

	userID := h.getUserID(r)
	sale, err := h.saleSvc.Create(r.Context(), &req, userID)
	if err != nil {
		saleFail(h, w, err, "")
		return
	}
	h.audit(r, "price", "sale", sale.ID, nil, map[string]any{"unit_price_ton": sale.UnitPriceTon, "qty_ton": sale.QtyTon})
	h.respondSuccess(w, http.StatusCreated, "sale created", sale)
}

func (h *Handler) getSale(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	sale, err := h.saleSvc.GetByID(r.Context(), id)
	if err != nil {
		h.handleError(w, err, "sale not found")
		return
	}
	if sale == nil {
		h.respondError(w, http.StatusNotFound, "sale not found", "NOT_FOUND", nil)
		return
	}

	h.respondJSON(w, http.StatusOK, sale)
}

func (h *Handler) listSales(w http.ResponseWriter, r *http.Request) {
	page, pageSize := h.parseQuery(r)
	search := r.URL.Query().Get("search")

	sales, total, err := h.saleSvc.List(r.Context(), page, pageSize, search)
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondJSON(w, http.StatusOK, models.PaginatedResponse{
		Data:       sales,
		Page:       page,
		PageSize:   pageSize,
		Total:      total,
		TotalPages: (int(total) + pageSize - 1) / pageSize,
	})
}

func (h *Handler) bossSaleView(w http.ResponseWriter, r *http.Request) {
	view, err := h.saleSvc.BossView(r.Context(), h.getUserID(r))
	if err != nil {
		h.handleError(w, err, "")
		return
	}
	h.respondSuccess(w, http.StatusOK, "boss sale view", view)
}

func (h *Handler) updateSale(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	var req models.CreateSaleRequest
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}

	userID := h.getUserID(r)
	before, _ := h.saleSvc.GetByID(r.Context(), id)
	sale, err := h.saleSvc.Update(r.Context(), id, &req, userID)
	if err != nil {
		saleFail(h, w, err, "sale not found")
		return
	}
	var oldPrice any
	if before != nil {
		oldPrice = before.UnitPriceTon
	}
	h.audit(r, "price", "sale", sale.ID, map[string]any{"unit_price_ton": oldPrice}, map[string]any{"unit_price_ton": sale.UnitPriceTon})
	h.respondSuccess(w, http.StatusOK, "sale updated", sale)
}

func (h *Handler) deleteSale(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	if err := h.saleSvc.Delete(r.Context(), id); err != nil {
		h.handleError(w, err, "sale not found")
		return
	}

	h.respondSuccess(w, http.StatusOK, "sale deleted", nil)
}

func (h *Handler) cancelSale(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	if err := h.saleSvc.Cancel(r.Context(), id); err != nil {
		h.handleError(w, err, "sale not found")
		return
	}

	h.respondSuccess(w, http.StatusOK, "sale cancelled", nil)
}
