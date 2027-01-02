package handler

import (
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"mime"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/go-playground/validator/v10"
	"github.com/jackc/pgx/v5"
	"go.uber.org/zap"
	"warehouse/internal/actor"
	"warehouse/internal/models"
	"warehouse/internal/repository"
	"warehouse/internal/service"
	"warehouse/internal/webui"
)

type Handler struct {
	productSvc      *service.ProductService
	receiptSvc      *service.ReceiptService
	saleSvc         *service.SaleService
	debtSvc         *service.DebtService
	loaderSvc       *service.LoaderService
	stockSvc        *service.StockService
	counterpartySvc *service.CounterpartyService
	deviceSvc       *service.DeviceService
	auditSvc        *service.AuditService
	accounts        *repository.AccountRepo
	ledger          *repository.LedgerRepo
	gemini          *service.GeminiService
	sessions        sync.Map
	validate        *validator.Validate
	logger          *zap.Logger
}

const (
	sessionLife = 12 * time.Hour
	sessionIdle = 45 * time.Minute
)

type authSession struct {
	UserID   int64
	Role     string
	Expires  time.Time
	LastSeen time.Time
}

func NewHandler(
	productSvc *service.ProductService,
	receiptSvc *service.ReceiptService,
	saleSvc *service.SaleService,
	debtSvc *service.DebtService,
	loaderSvc *service.LoaderService,
	stockSvc *service.StockService,
	counterpartySvc *service.CounterpartyService,
	deviceSvc *service.DeviceService,
	auditSvc *service.AuditService,
	accounts *repository.AccountRepo,
	ledger *repository.LedgerRepo,
	gemini *service.GeminiService,
	logger *zap.Logger,
) *Handler {
	return &Handler{
		productSvc:      productSvc,
		receiptSvc:      receiptSvc,
		saleSvc:         saleSvc,
		debtSvc:         debtSvc,
		loaderSvc:       loaderSvc,
		stockSvc:        stockSvc,
		counterpartySvc: counterpartySvc,
		deviceSvc:       deviceSvc,
		auditSvc:        auditSvc,
		accounts:        accounts,
		ledger:          ledger,
		gemini:          gemini,
		validate:        validator.New(),
		logger:          logger,
	}
}

func (h *Handler) Routes() http.Handler {
	r := chi.NewRouter()

	r.Use(h.corsMiddleware)
	r.Use(h.loggingMiddleware)
	r.Use(h.recoveryMiddleware)

	// Health check
	r.Get("/health", h.healthCheck)

	// API v1
	r.Route("/api/v1", func(r chi.Router) {
		r.Use(h.actorMiddleware)
		// Auth
		r.Post("/auth/login", h.login)
		r.Post("/auth/logout", h.logout)
		r.Get("/staff", h.listStaff)
		r.Post("/staff", h.createStaff)
		r.Post("/reports", h.sendReport)
		r.Get("/units", h.listUnits)
		r.Get("/audit", h.listAudit)

		// Products
		r.Route("/products", func(r chi.Router) {
			r.Post("/", h.createProduct)
			r.Get("/", h.listProducts)
			r.Get("/low-stock", h.getLowStock)
			r.Get("/{id}", h.getProduct)
			r.Put("/{id}", h.updateProduct)
			r.Delete("/{id}", h.deleteProduct)
			r.Post("/{id}/convert/ton-to-pcs", h.tonToPcs)
			r.Post("/{id}/convert/pcs-to-ton", h.pcsToTon)
		})

		// Receipts
		r.Route("/receipts", func(r chi.Router) {
			r.Post("/", h.createReceipt)
			r.Post("/batch", h.createReceiptBatch)
			r.Get("/", h.listReceipts)
			r.Get("/{id}", h.getReceipt)
			r.Put("/{id}", h.updateReceipt)
			r.Delete("/{id}", h.deleteReceipt)
			r.Post("/{id}/cancel", h.cancelReceipt)
		})

		// Sales
		r.Route("/sales", func(r chi.Router) {
			r.Post("/", h.createSale)
			r.Get("/", h.listSales)
			r.Get("/boss-view", h.bossSaleView)
			r.Get("/{id}", h.getSale)
			r.Put("/{id}", h.updateSale)
			r.Delete("/{id}", h.deleteSale)
			r.Post("/{id}/cancel", h.cancelSale)
		})

		// Debts
		r.Route("/debts", func(r chi.Router) {
			r.Post("/", h.createDebt)
			r.Get("/", h.listDebts)
			r.Get("/overdue", h.getOverdueDebts)
			r.Get("/due-soon", h.getDueSoonDebts)
			r.Get("/notices", h.listDebtNotices)
			r.Get("/buyer/{buyer_id}", h.getDebtsByBuyer)
			r.Get("/{id}", h.getDebt)
			r.Put("/{id}", h.updateDebt)
			r.Delete("/{id}", h.deleteDebt)
			r.Post("/{id}/payment", h.makePayment)
			r.Get("/{id}/payments", h.getPayments)
			r.Post("/{id}/write-off", h.writeOffDebt)
		})

		// Counterparties
		r.Route("/counterparties", func(r chi.Router) {
			r.Post("/", h.createCounterparty)
			r.Get("/", h.listCounterparties)
			r.Get("/suppliers", h.getSuppliers)
			r.Get("/buyers", h.getBuyers)
			r.Get("/{id}", h.getCounterparty)
			r.Put("/{id}", h.updateCounterparty)
			r.Delete("/{id}", h.deleteCounterparty)
		})

		// Loaders
		r.Route("/loaders", func(r chi.Router) {
			r.Post("/", h.createLoader)
			r.Get("/", h.listLoaders)
			r.Get("/{id}", h.getLoader)
			r.Put("/{id}", h.updateLoader)
			r.Delete("/{id}", h.deleteLoader)
			r.Route("/{id}/work", func(r chi.Router) {
				r.Post("/", h.createWork)
				r.Get("/", h.listWork)
			})
			r.Get("/{id}/earnings", h.getLoaderEarnings)
		})

		// Loader productivity (cross-loader)
		r.Get("/productivity", h.getProductivity)
		r.Get("/loader-rate", h.getLoaderRate)
		r.Get("/price-check", h.priceCheck)
		r.Get("/history", h.history)
		r.Get("/loader-report", h.loaderReport)
		r.Post("/cancel-requests", h.createCancelRequest)

		// Stock
		r.Route("/stock", func(r chi.Router) {
			r.Get("/", h.getAllStock)
			r.Get("/{product_id}", h.getStockByProduct)
		})

		// Телефон, на который воркер шлёт push о долгах
		r.Post("/devices", h.registerDevice)

		h.ledgerRoutes(r)
	})

	ui, err := fs.Sub(webui.FS, "ui")
	if err != nil {
		panic(err)
	}
	embedded := http.FileServer(http.FS(ui))
	staticDir := strings.TrimSpace(os.Getenv("STATIC_DIR"))
	r.NotFound(func(w http.ResponseWriter, req *http.Request) {
		if strings.HasPrefix(req.URL.Path, "/api/") {
			h.respondError(w, http.StatusNotFound, "not found", "NOT_FOUND", nil)
			return
		}
		if staticDir != "" {
			serveStatic(w, req, staticDir)
			return
		}
		embedded.ServeHTTP(w, req)
	})

	return r
}

// Alpine has no mime.types file, so the PWA manifest would otherwise go out as text/plain.
func init() {
	_ = mime.AddExtensionType(".webmanifest", "application/manifest+json")
}

// serveStatic serves the Vite boss build. Missing paths fall back to index.html (SPA).
func serveStatic(w http.ResponseWriter, req *http.Request, root string) {
	clean := filepath.Clean("/" + req.URL.Path)
	if clean == "/sw.js" || clean == "/index.html" || clean == "/" || clean == "/manifest.webmanifest" {
		w.Header().Set("Cache-Control", "no-cache")
	}
	if clean == "/" {
		http.ServeFile(w, req, filepath.Join(root, "index.html"))
		return
	}
	full := filepath.Join(root, clean)
	if !strings.HasPrefix(full, filepath.Clean(root)+string(os.PathSeparator)) && full != filepath.Clean(root) {
		http.NotFound(w, req)
		return
	}
	info, err := os.Stat(full)
	if err == nil && !info.IsDir() {
		http.ServeFile(w, req, full)
		return
	}
	w.Header().Set("Cache-Control", "no-cache")
	http.ServeFile(w, req, filepath.Join(root, "index.html"))
}

func (h *Handler) actorMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/auth/login") {
			next.ServeHTTP(w, r)
			return
		}
		token := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
		raw, ok := h.sessions.Load(token)
		if !ok {
			h.respondError(w, http.StatusUnauthorized, "нужен вход", "UNAUTHORIZED", nil)
			return
		}
		session := raw.(authSession)
		now := time.Now()
		if now.After(session.Expires) || now.Sub(session.LastSeen) > sessionIdle {
			h.sessions.Delete(token)
			h.respondError(w, http.StatusUnauthorized, "нужен вход", "UNAUTHORIZED", nil)
			return
		}
		session.LastSeen = now
		h.sessions.Store(token, session)
		if session.Role != "manager" && !sellerMay(r) {
			h.respondError(w, http.StatusForbidden, "нет доступа", "FORBIDDEN", nil)
			return
		}
		reason, _ := url.QueryUnescape(strings.TrimSpace(r.Header.Get("X-Change-Reason")))
		reason = strings.TrimSpace(reason)
		if needsReason(r) && utf8.RuneCountInString(reason) < 3 {
			h.respondError(w, http.StatusBadRequest, "укажите причину правки или удаления (от 3 символов)", "REASON_REQUIRED", nil)
			return
		}
		ip := r.RemoteAddr
		if host, _, err := net.SplitHostPort(ip); err == nil {
			ip = host
		}
		if net.ParseIP(ip) == nil {
			ip = ""
		}
		ctx := actor.WithRole(r.Context(), session.UserID, session.Role, reason, ip, r.UserAgent())
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func needsReason(r *http.Request) bool {
	switch r.Method {
	case http.MethodPut, http.MethodPatch, http.MethodDelete:
		return true
	case http.MethodPost:
		p := r.URL.Path
		return strings.Contains(p, "/payment") || strings.HasSuffix(p, "/cancel") || strings.HasSuffix(p, "/write-off")
	default:
		return false
	}
}

// Middleware

func (h *Handler) corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if originAllowed(origin) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
		}
		w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Change-Reason")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func originAllowed(origin string) bool {
	if origin == "" {
		return false
	}
	parsed, err := url.Parse(origin)
	if err != nil {
		return false
	}
	host := parsed.Hostname()
	if host == "localhost" || host == "127.0.0.1" || host == "::1" {
		return true
	}
	return strings.HasSuffix(host, ".trycloudflare.com")
}

func (h *Handler) loggingMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		h.logger.Info("HTTP request",
			zap.String("method", r.Method),
			zap.String("path", r.URL.Path),
			zap.Duration("duration", time.Since(start)),
		)
	})
}

func (h *Handler) recoveryMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if err := recover(); err != nil {
				h.logger.Error("Panic recovered", zap.Any("error", err))
				h.respondError(w, http.StatusInternalServerError, "internal server error", "PANIC", nil)
			}
		}()
		next.ServeHTTP(w, r)
	})
}

// Helper methods

func (h *Handler) bindJSON(r *http.Request, v interface{}) error {
	defer r.Body.Close()
	return json.NewDecoder(r.Body).Decode(v)
}

func (h *Handler) validateStruct(v interface{}) error {
	return h.validate.Struct(v)
}

func (h *Handler) getUserID(r *http.Request) int64 {
	if id, ok := actor.UserID(r.Context()); ok {
		return id
	}
	return 1
}

func (h *Handler) parseQuery(r *http.Request) (page, pageSize int) {
	page = 1
	pageSize = 20
	if p := r.URL.Query().Get("page"); p != "" {
		if v, err := strconv.Atoi(p); err == nil && v > 0 {
			page = v
		}
	}
	if ps := r.URL.Query().Get("page_size"); ps != "" {
		if v, err := strconv.Atoi(ps); err == nil && v > 0 && v <= 500 {
			pageSize = v
		}
	}
	return
}

func (h *Handler) parseID(r *http.Request, key string) (int64, error) {
	idStr := chi.URLParam(r, key)
	return strconv.ParseInt(idStr, 10, 64)
}

func (h *Handler) respondJSON(w http.ResponseWriter, status int, data interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(data)
}

func (h *Handler) respondError(w http.ResponseWriter, status int, message, code string, details map[string]string) {
	h.respondJSON(w, status, models.ErrorResponse{
		Error:   message,
		Code:    code,
		Details: details,
	})
}

func (h *Handler) respondSuccess(w http.ResponseWriter, status int, message string, data interface{}) {
	h.respondJSON(w, status, models.SuccessResponse{
		Message: message,
		Data:    data,
	})
}

func (h *Handler) handleError(w http.ResponseWriter, err error, notFoundMsg string) {
	if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
		h.respondError(w, http.StatusRequestTimeout, "request timeout", "TIMEOUT", nil)
		return
	}
	if err != nil {
		h.logger.Error("Handler error", zap.Error(err))
		if notFoundMsg != "" && (errors.Is(err, pgx.ErrNoRows) || err.Error() == "product not found" || err.Error() == "receipt not found" || err.Error() == "sale not found" || err.Error() == "debt not found" || err.Error() == "loader not found" || err.Error() == "counterparty not found") {
			h.respondError(w, http.StatusNotFound, notFoundMsg, "NOT_FOUND", nil)
		} else if err.Error() == "brand is hidden" {
			h.respondError(w, http.StatusConflict, "brand is hidden", "BRAND_HIDDEN", nil)
		} else {
			h.respondError(w, http.StatusInternalServerError, err.Error(), "INTERNAL_ERROR", nil)
		}
	}
}

// Health check

func (h *Handler) healthCheck(w http.ResponseWriter, r *http.Request) {
	commit := strings.TrimSpace(os.Getenv("RENDER_GIT_COMMIT"))
	if commit == "" {
		commit = strings.TrimSpace(os.Getenv("GIT_COMMIT"))
	}
	if commit == "" {
		commit = "dev"
	}
	h.respondJSON(w, http.StatusOK, map[string]string{
		"status": "ok",
		"time":   time.Now().Format(time.RFC3339),
		"commit": commit,
	})
}
