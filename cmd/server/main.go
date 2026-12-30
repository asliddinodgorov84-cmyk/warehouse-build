package main

import (
	"context"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"warehouse/config"
	"warehouse/internal/db"
	"warehouse/internal/handler"
	"warehouse/internal/repository"
	"warehouse/internal/service"
	"warehouse/internal/worker"
	"go.uber.org/zap"
)

func main() {
	// Load configuration
	cfg := config.Load()

	// Initialize logger
	logger, _ := zap.NewProduction()
	defer logger.Sync()
	sugar := logger.Sugar()

	// Initialize database
	ctx := context.Background()
	pool, err := db.NewPool(ctx, &cfg.Database)
	if err != nil {
		sugar.Fatalf("Failed to connect to database: %v", err)
	}
	defer pool.Close()

	// Initialize repositories
	productRepo := repository.NewProductRepo(pool)
	receiptRepo := repository.NewReceiptRepo(pool)
	saleRepo := repository.NewSaleRepo(pool)
	debtRepo := repository.NewDebtRepo(pool)
	paymentRepo := repository.NewDebtPaymentRepo(pool)
	loaderRepo := repository.NewLoaderRepo(pool)
	workRepo := repository.NewLoaderWorkRepo(pool)
	stockRepo := repository.NewStockRepo(pool)
	counterpartyRepo := repository.NewCounterpartyRepo(pool)
	deviceRepo := repository.NewDeviceRepo(pool)
	auditRepo := repository.NewAuditRepo(pool)
	ledgerRepo := repository.NewLedgerRepo(pool)

	accountRepo := repository.NewAccountRepo(pool)
	if err := accountRepo.Migrate(ctx, cfg.LoginPassword); err != nil {
		sugar.Fatalf("Failed to prepare accounts: %v", err)
	}

	// Initialize services
	productSvc := service.NewProductService(productRepo)
	receiptSvc := service.NewReceiptService(receiptRepo, productRepo)
	saleSvc := service.NewSaleService(saleRepo, productRepo, debtRepo, stockRepo)
	debtSvc := service.NewDebtService(debtRepo, paymentRepo, counterpartyRepo)
	loaderSvc := service.NewLoaderService(loaderRepo, workRepo, productRepo)
	stockSvc := service.NewStockService(stockRepo)
	counterpartySvc := service.NewCounterpartyService(counterpartyRepo)
	deviceSvc := service.NewDeviceService(deviceRepo)
	auditSvc := service.NewAuditService(auditRepo)
	pushSvc := service.NewPushService(&cfg.Push, logger)
	pushSvc.SetRecorder(accountRepo.SaveDebtNotice)
	pushSvc.SetLanguageSource(func(ctx context.Context) string {
		lang, err := ledgerRepo.GetSetting(ctx, service.PushLangSetting, "ru")
		if err != nil {
			logger.Error("Push language setting", zap.Error(err))
			return "ru"
		}
		return lang
	})
	geminiSvc := service.NewGeminiService(&cfg.Gemini, logger)
	if !geminiSvc.Ready() {
		logger.Warn("GEMINI_API_KEY is empty: Ёрдамчи keeps the old answers")
	} else {
		logger.Info("Gemini ready", zap.String("model", geminiSvc.Model()))
	}

	// Initialize handlers
	h := handler.NewHandler(
		productSvc, receiptSvc, saleSvc, debtSvc,
		loaderSvc, stockSvc, counterpartySvc, deviceSvc, auditSvc, accountRepo, ledgerRepo, geminiSvc, service.NewTajikVoice(&cfg.TajikVoice), logger,
	)

	// Initialize and start debt worker
	debtWorker := worker.NewDebtWorker(debtRepo, deviceRepo, pushSvc, logger, &cfg.Worker)
	debtWorker.WatchStock(ledgerRepo)
	debtWorker.Start(ctx)

	// Create HTTP server
	router := h.Routes()
	server := &http.Server{
		Addr:         cfg.Server.Host + ":" + cfg.Server.Port,
		Handler:      router,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 15 * time.Second,
		IdleTimeout:  60 * time.Second,
	}

	// Start server in a goroutine
	go func() {
		sugar.Infof("Starting server on %s:%s", cfg.Server.Host, cfg.Server.Port)
		if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			sugar.Fatalf("Server failed: %v", err)
		}
	}()

	// Wait for interrupt signal
	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	sugar.Info("Shutting down server...")

	// Stop debt worker
	debtWorker.Stop()

	// Graceful shutdown
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	if err := server.Shutdown(shutdownCtx); err != nil {
		sugar.Fatalf("Server forced to shutdown: %v", err)
	}

	sugar.Info("Server exited")
}