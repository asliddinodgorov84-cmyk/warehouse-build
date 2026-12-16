package worker

import (
	"context"
	"sync"
	"time"

	"go.uber.org/zap"
	"warehouse/config"
	"warehouse/internal/models"
	"warehouse/internal/repository"
	"warehouse/internal/service"
)

type DebtWorker struct {
	debtRepo    *repository.DebtRepo
	deviceRepo  *repository.DeviceRepo
	pushService *service.PushService
	logger      *zap.Logger
	cfg         *config.WorkerConfig
	mu          sync.Mutex
	running     bool
	stopCh      chan struct{}
	wg          sync.WaitGroup
}

func NewDebtWorker(
	debtRepo *repository.DebtRepo,
	deviceRepo *repository.DeviceRepo,
	pushService *service.PushService,
	logger *zap.Logger,
	cfg *config.WorkerConfig,
) *DebtWorker {
	return &DebtWorker{
		debtRepo:    debtRepo,
		deviceRepo:  deviceRepo,
		pushService: pushService,
		logger:      logger,
		cfg:         cfg,
		stopCh:      make(chan struct{}),
	}
}

func (w *DebtWorker) Start(ctx context.Context) {
	w.mu.Lock()
	if w.running {
		w.mu.Unlock()
		return
	}
	w.running = true
	w.mu.Unlock()

	w.logger.Info("Starting debt reminder worker",
		zap.Duration("interval", w.cfg.DebtCheckInterval),
		zap.Int("batch_size", w.cfg.BatchSize),
	)

	w.wg.Add(1)
	go w.run(ctx)
}

func (w *DebtWorker) Stop() {
	w.mu.Lock()
	if !w.running {
		w.mu.Unlock()
		return
	}
	w.running = false
	close(w.stopCh)
	w.mu.Unlock()

	w.wg.Wait()
	w.logger.Info("Debt reminder worker stopped")
}

func (w *DebtWorker) run(ctx context.Context) {
	defer w.wg.Done()

	ticker := time.NewTicker(w.cfg.DebtCheckInterval)
	defer ticker.Stop()

	w.checkAndNotify(ctx)

	for {
		select {
		case <-ctx.Done():
			return
		case <-w.stopCh:
			return
		case <-ticker.C:
			w.checkAndNotify(ctx)
		}
	}
}

func (w *DebtWorker) checkAndNotify(ctx context.Context) {
	due, err := w.debtRepo.ClaimDue(ctx, w.cfg.BatchSize)
	if err != nil {
		w.logger.Error("Failed to claim debts whose return time has arrived", zap.Error(err))
		return
	}
	if len(due) == 0 {
		w.logger.Debug("No debts reached their return time")
		return
	}

	phones, err := w.deviceRepo.ListPhonesByRole(ctx, "admin")
	if err != nil {
		w.logger.Error("Failed to load operator phones", zap.Error(err))
		phones = nil
	}

	w.logger.Info("Debts reached their return time",
		zap.Int("count", len(due)),
		zap.Int("operators", len(phones)),
	)
	for _, debt := range due {
		w.notifyDebt(ctx, debt, phones)
	}
}

func (w *DebtWorker) notifyDebt(ctx context.Context, debt *models.DebtOverdue, operatorPhones []string) {
	if err := w.pushService.NotifyDebtDue(ctx, debt, operatorPhones); err != nil {
		w.logger.Error("Failed to send debt notification",
			zap.Int64("debt_id", debt.ID),
			zap.Error(err),
		)
		if clearErr := w.debtRepo.ClearReminder(ctx, debt.ID); clearErr != nil {
			w.logger.Error("Failed to retry debt reminder later",
				zap.Int64("debt_id", debt.ID),
				zap.Error(clearErr),
			)
		}
		return
	}

	w.logger.Info("Debt notification sent",
		zap.Int64("debt_id", debt.ID),
		zap.String("buyer", debt.BuyerName),
		zap.String("buyer_phone", debt.BuyerPhone),
		zap.Strings("operator_phones", operatorPhones),
		zap.Time("due_at", debt.DueAt),
	)
}
