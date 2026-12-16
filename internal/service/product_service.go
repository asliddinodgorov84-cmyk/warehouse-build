package service

import (
	"context"
	"errors"

	"warehouse/internal/models"
	"warehouse/internal/repository"
)

type ProductService struct {
	repo *repository.ProductRepo
}

func NewProductService(repo *repository.ProductRepo) *ProductService {
	return &ProductService{repo: repo}
}

func (s *ProductService) Create(ctx context.Context, req *models.CreateProductRequest, userID int64) (*models.Product, error) {
	p := &models.Product{
		SKU:                 req.SKU,
		Name:                req.Name,
		Description:         req.Description,
		BaseUnitID:          req.BaseUnitID,
		SecondaryUnitID:     req.SecondaryUnitID,
		ConversionFactor:    req.ConversionFactor,
		ConversionPrecision: req.ConversionPrecision,
		WeightPerUnitKg:     req.WeightPerUnitKg,
		MinStockTon:         req.MinStockTon,
		IsActive:            true,
	}
	if p.ConversionPrecision == 0 {
		p.ConversionPrecision = 3
	}
	return p, s.repo.Create(ctx, p)
}

func (s *ProductService) GetByID(ctx context.Context, id int64) (*models.Product, error) {
	return s.repo.GetByID(ctx, id)
}

func (s *ProductService) List(ctx context.Context, page, pageSize int, search string) ([]*models.Product, int64, error) {
	return s.repo.List(ctx, page, pageSize, search)
}

func (s *ProductService) ListUnits(ctx context.Context) ([]models.Unit, error) {
	return s.repo.ListUnits(ctx)
}

func (s *ProductService) Update(ctx context.Context, id int64, req *models.CreateProductRequest, userID int64) (*models.Product, error) {
	p, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if p == nil {
		return nil, errors.New("product not found")
	}
	p.SKU = req.SKU
	p.Name = req.Name
	p.Description = req.Description
	p.BaseUnitID = req.BaseUnitID
	p.SecondaryUnitID = req.SecondaryUnitID
	p.ConversionFactor = req.ConversionFactor
	p.ConversionPrecision = req.ConversionPrecision
	p.WeightPerUnitKg = req.WeightPerUnitKg
	p.MinStockTon = req.MinStockTon
	if p.ConversionPrecision == 0 {
		p.ConversionPrecision = 3
	}
	return p, s.repo.Update(ctx, p)
}

func (s *ProductService) Delete(ctx context.Context, id int64) error {
	return s.repo.Delete(ctx, id)
}

func (s *ProductService) TonToPcs(ctx context.Context, productID int64, ton float64) (float64, error) {
	factor, precision, err := s.repo.GetConversionFactor(ctx, productID)
	if err != nil {
		return 0, err
	}
	return round(ton*factor, precision), nil
}

func (s *ProductService) PcsToTon(ctx context.Context, productID int64, pcs float64) (float64, error) {
	factor, precision, err := s.repo.GetConversionFactor(ctx, productID)
	if err != nil {
		return 0, err
	}
	return round(pcs/factor, precision), nil
}

func round(val float64, precision int16) float64 {
	mult := 1.0
	for i := int16(0); i < precision; i++ {
		mult *= 10
	}
	return float64(int64(val*mult+0.5)) / mult
}