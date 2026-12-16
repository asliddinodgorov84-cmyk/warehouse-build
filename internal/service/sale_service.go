package service

import (
	"context"
	"errors"
	"fmt"
	"time"

	"warehouse/internal/models"
	"warehouse/internal/repository"
)

type SaleService struct {
	repo          *repository.SaleRepo
	productRepo   *repository.ProductRepo
	debtRepo      *repository.DebtRepo
	stockRepo     *repository.StockRepo
}

func NewSaleService(repo *repository.SaleRepo, productRepo *repository.ProductRepo,
	debtRepo *repository.DebtRepo, stockRepo *repository.StockRepo) *SaleService {
	return &SaleService{repo: repo, productRepo: productRepo, debtRepo: debtRepo, stockRepo: stockRepo}
}

func (s *SaleService) Create(ctx context.Context, req *models.CreateSaleRequest, userID int64) (*models.Sale, error) {
	// Verify product exists
	product, err := s.productRepo.GetByID(ctx, req.ProductID)
	if err != nil {
		return nil, err
	}
	if product == nil {
		return nil, errors.New("product not found")
	}

	docDate, err := time.Parse("2006-01-02", req.DocDate)
	if err != nil {
		return nil, errors.New("invalid doc_date format, use YYYY-MM-DD")
	}

	// Check stock availability
	available, stockTon, err := s.stockRepo.CheckAvailability(ctx, req.ProductID, req.QtyTon)
	if err != nil {
		return nil, err
	}
	if !available {
		return nil, fmt.Errorf("недостаточно остатка: есть %.3f т", stockTon)
	}

	sale := &models.Sale{
		DocNumber:    req.DocNumber,
		DocDate:      docDate,
		BuyerID:      req.BuyerID,
		ProductID:    req.ProductID,
		QtyTon:       req.QtyTon,
		UnitPriceTon: req.UnitPriceTon,
		Status:       "posted",
		Notes:        req.Notes,
		CreatedBy:    &userID,
		WarehouseID:  req.WarehouseID,
	}
	if sale.WarehouseID == nil || *sale.WarehouseID == 0 {
		warehouseID, err := s.repo.MainWarehouseID(ctx)
		if err != nil {
			return nil, err
		}
		if warehouseID > 0 {
			sale.WarehouseID = &warehouseID
		}
	}

	// Create sale first
	if err := s.repo.Create(ctx, sale); err != nil {
		return nil, err
	}

	// Create debt if requested
	if req.CreateDebt {
		if req.DebtDueAt == "" {
			return nil, errors.New("debt_due_at is required when create_debt=true")
		}
		dueAt, err := time.Parse(time.RFC3339, req.DebtDueAt)
		if err != nil {
			return nil, errors.New("invalid debt_due_at format, use RFC3339")
		}

		debt := &models.Debt{
			BuyerID:     req.BuyerID,
			SaleID:      &sale.ID,
			AmountTon:   req.QtyTon,
			AmountMoney: sale.TotalAmount,
			DueAt:       dueAt,
			Status:      "open",
			Notes:       req.Notes,
			CreatedBy:   &userID,
		}
		if err := s.debtRepo.Create(ctx, debt); err != nil {
			return nil, err
		}
		// Link debt to sale
		if err := s.repo.UpdateDebtID(ctx, sale.ID, debt.ID); err != nil {
			return nil, err
		}
		sale.DebtID = &debt.ID
	}

	return sale, nil
}

func (s *SaleService) GetByID(ctx context.Context, id int64) (*models.Sale, error) {
	return s.repo.GetByID(ctx, id)
}

func (s *SaleService) List(ctx context.Context, page, pageSize int, search string) ([]*models.Sale, int64, error) {
	return s.repo.List(ctx, page, pageSize, search)
}

func (s *SaleService) Update(ctx context.Context, id int64, req *models.CreateSaleRequest, userID int64) (*models.Sale, error) {
	sale, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if sale == nil {
		return nil, errors.New("sale not found")
	}

	docDate, err := time.Parse("2006-01-02", req.DocDate)
	if err != nil {
		return nil, errors.New("invalid doc_date format")
	}

	sale.DocNumber = req.DocNumber
	sale.DocDate = docDate
	sale.BuyerID = req.BuyerID
	sale.ProductID = req.ProductID
	sale.QtyTon = req.QtyTon
	sale.UnitPriceTon = req.UnitPriceTon
	sale.Notes = req.Notes
	return sale, s.repo.Update(ctx, sale)
}

func (s *SaleService) Delete(ctx context.Context, id int64) error {
	return s.repo.Delete(ctx, id)
}

func (s *SaleService) BossView(ctx context.Context, bossID int64) (*models.BossSaleView, error) {
	return s.repo.BossView(ctx, bossID)
}

func (s *SaleService) Cancel(ctx context.Context, id int64) error {
	sale, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return err
	}
	if sale == nil {
		return errors.New("sale not found")
	}
	sale.Status = "cancelled"
	return s.repo.Update(ctx, sale)
}