package service

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"time"

	"warehouse/internal/models"
	"warehouse/internal/repository"
)

type SaleService struct {
	repo        *repository.SaleRepo
	productRepo *repository.ProductRepo
	debtRepo    *repository.DebtRepo
	stockRepo   *repository.StockRepo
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
	if !product.IsActive {
		return nil, errors.New("brand is hidden")
	}
	if req.QtyTon <= 0 || req.QtyTon*product.ConversionFactor > 100000 {
		return nil, errors.New("quantity is out of range")
	}
	stock, err := s.stockRepo.GetByProduct(ctx, req.ProductID)
	if err != nil {
		return nil, err
	}
	if stock != nil && req.QtyTon > stock.StockTon+1e-9 {
		return nil, repository.ErrNotEnoughStock
	}
	if req.CreateDebt && req.BuyerID == 0 {
		return nil, errors.New("buyer is required for a credit sale")
	}
	if req.BuyerID == 0 {
		buyerID, err := s.repo.EnsureParty(ctx, "Без имени", true)
		if err != nil {
			return nil, err
		}
		req.BuyerID = buyerID
	}

	docDate, err := time.Parse("2006-01-02", req.DocDate)
	if err != nil {
		return nil, errors.New("invalid doc_date format, use YYYY-MM-DD")
	}

	var dueAt time.Time
	if req.CreateDebt {
		if req.DebtDueAt == "" {
			return nil, errors.New("debt_due_at is required when create_debt=true")
		}
		parsed, err := time.Parse(time.RFC3339, req.DebtDueAt)
		if err != nil {
			return nil, errors.New("invalid debt_due_at format, use RFC3339")
		}
		dueAt = parsed
	}

	rateText, err := s.repo.LoaderRate(ctx)
	if err != nil {
		return nil, err
	}
	rate, err := strconv.ParseFloat(rateText, 64)
	if rateText == "" || err != nil || rate <= 0 {
		return nil, errors.New("loader rate is not set")
	}
	bags := req.QtyTon * product.ConversionFactor
	if req.LoaderBags != nil {
		bags = *req.LoaderBags
	}
	if bags < 0 || bags > 100000 {
		return nil, errors.New("loader bags are out of range")
	}
	loaderName := strings.TrimSpace(req.LoaderName)
	var loaderID *int64
	if loaderName != "" {
		id, err := s.repo.EnsureLoader(ctx, loaderName)
		if err != nil {
			return nil, err
		}
		loaderID = &id
	}
	below, err := s.repo.BelowCost(ctx, req.ProductID, req.UnitPriceTon/product.ConversionFactor)
	if err != nil {
		return nil, err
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
		LoaderID:     loaderID,
		LoaderName:   loaderName,
		LoaderBags:   bags,
		LoaderPay:    bags * rate,
		BelowCost:    below,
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

	var debt *models.Debt
	if req.CreateDebt {
		debt = &models.Debt{
			BuyerID:   req.BuyerID,
			AmountTon: req.QtyTon,
			DueAt:     dueAt,
			Status:    "open",
			Notes:     req.Notes,
			CreatedBy: &userID,
		}
	}
	if err := s.repo.CreatePosted(ctx, sale, debt); err != nil {
		return nil, err
	}
	return sale, nil
}

func (s *SaleService) GetByID(ctx context.Context, id int64) (*models.Sale, error) {
	return s.repo.GetByID(ctx, id)
}

func (s *SaleService) List(ctx context.Context, page, pageSize int, search, from, to string) ([]*models.Sale, int64, error) {
	return s.repo.List(ctx, page, pageSize, search, from, to)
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
	if err := s.repo.Update(ctx, sale); err != nil {
		return nil, err
	}
	return sale, nil
}

func (s *SaleService) Delete(ctx context.Context, id int64) error {
	return s.repo.Delete(ctx, id)
}

func (s *SaleService) BossView(ctx context.Context, bossID int64) (*models.BossSaleView, error) {
	return s.repo.BossView(ctx, bossID)
}

func (s *SaleService) BelowCost(ctx context.Context, productID int64, salePriceBag float64) (bool, error) {
	return s.repo.BelowCost(ctx, productID, salePriceBag)
}

func (s *SaleService) Cancel(ctx context.Context, id int64) error {
	sale, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return err
	}
	if sale == nil {
		return errors.New("sale not found")
	}
	return s.repo.CancelPosted(ctx, id)
}
