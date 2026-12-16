package handler

import (
	"net/http"

	"warehouse/internal/models"
)

func (h *Handler) listUnits(w http.ResponseWriter, r *http.Request) {
	units, err := h.productSvc.ListUnits(r.Context())
	if err != nil {
		h.handleError(w, err, "")
		return
	}
	h.respondJSON(w, http.StatusOK, units)
}

func (h *Handler) createProduct(w http.ResponseWriter, r *http.Request) {
	var req models.CreateProductRequest
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}

	userID := h.getUserID(r)
	product, err := h.productSvc.Create(r.Context(), &req, userID)
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondSuccess(w, http.StatusCreated, "product created", product)
}

func (h *Handler) getProduct(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	product, err := h.productSvc.GetByID(r.Context(), id)
	if err != nil {
		h.handleError(w, err, "product not found")
		return
	}
	if product == nil {
		h.respondError(w, http.StatusNotFound, "product not found", "NOT_FOUND", nil)
		return
	}

	h.respondJSON(w, http.StatusOK, product)
}

func (h *Handler) listProducts(w http.ResponseWriter, r *http.Request) {
	page, pageSize := h.parseQuery(r)
	search := r.URL.Query().Get("search")

	products, total, err := h.productSvc.List(r.Context(), page, pageSize, search)
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondJSON(w, http.StatusOK, models.PaginatedResponse{
		Data:       products,
		Page:       page,
		PageSize:   pageSize,
		Total:      total,
		TotalPages: (int(total) + pageSize - 1) / pageSize,
	})
}

func (h *Handler) updateProduct(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	var req models.CreateProductRequest
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}

	userID := h.getUserID(r)
	product, err := h.productSvc.Update(r.Context(), id, &req, userID)
	if err != nil {
		h.handleError(w, err, "product not found")
		return
	}

	h.respondSuccess(w, http.StatusOK, "product updated", product)
}

func (h *Handler) deleteProduct(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	if err := h.productSvc.Delete(r.Context(), id); err != nil {
		h.handleError(w, err, "product not found")
		return
	}

	h.respondSuccess(w, http.StatusOK, "product deleted", nil)
}

func (h *Handler) tonToPcs(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	var req struct {
		Ton float64 `json:"ton" validate:"required,gt=0"`
	}
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}

	pcs, err := h.productSvc.TonToPcs(r.Context(), id, req.Ton)
	if err != nil {
		h.handleError(w, err, "product not found")
		return
	}

	h.respondJSON(w, http.StatusOK, map[string]float64{"ton": req.Ton, "pcs": pcs})
}

func (h *Handler) pcsToTon(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	var req struct {
		Pcs float64 `json:"pcs" validate:"required,gt=0"`
	}
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}

	ton, err := h.productSvc.PcsToTon(r.Context(), id, req.Pcs)
	if err != nil {
		h.handleError(w, err, "product not found")
		return
	}

	h.respondJSON(w, http.StatusOK, map[string]float64{"pcs": req.Pcs, "ton": ton})
}

func (h *Handler) getLowStock(w http.ResponseWriter, r *http.Request) {
	stocks, err := h.stockSvc.GetLowStock(r.Context())
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondJSON(w, http.StatusOK, stocks)
}