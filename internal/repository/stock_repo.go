package repository

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
	"warehouse/internal/models"
)

type StockRepo struct{ pool *pgxpool.Pool }

func NewStockRepo(pool *pgxpool.Pool) *StockRepo { return &StockRepo{pool: pool} }

func (r *StockRepo) GetAll(ctx context.Context) ([]*models.Stock, error) {
	query := `
		SELECT product_id, sku, name, base_unit, conversion_factor,
			total_receipt_ton, total_sales_ton, stock_ton, stock_pcs,
			min_stock_ton, stock_status,
			COALESCE(name_ru, ''), COALESCE(name_uz, ''), COALESCE(name_tg, ''), sale_price_bag
		FROM v_stock
		ORDER BY name`
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var stocks []*models.Stock
	for rows.Next() {
		s := &models.Stock{}
		if err := rows.Scan(
			&s.ProductID, &s.SKU, &s.Name, &s.BaseUnit, &s.ConversionFactor,
			&s.TotalReceiptTon, &s.TotalSalesTon, &s.StockTon, &s.StockPcs,
			&s.MinStockTon, &s.StockStatus, &s.NameRu, &s.NameUz, &s.NameTg, &s.SalePriceBag,
		); err != nil {
			return nil, err
		}
		stocks = append(stocks, s)
	}
	return stocks, rows.Err()
}

func (r *StockRepo) GetByProduct(ctx context.Context, productID int64) (*models.Stock, error) {
	query := `
		SELECT product_id, sku, name, base_unit, conversion_factor,
			total_receipt_ton, total_sales_ton, stock_ton, stock_pcs,
			min_stock_ton, stock_status,
			COALESCE(name_ru, ''), COALESCE(name_uz, ''), COALESCE(name_tg, ''), sale_price_bag
		FROM v_stock
		WHERE product_id = $1`
	s := &models.Stock{}
	err := r.pool.QueryRow(ctx, query, productID).Scan(
		&s.ProductID, &s.SKU, &s.Name, &s.BaseUnit, &s.ConversionFactor,
		&s.TotalReceiptTon, &s.TotalSalesTon, &s.StockTon, &s.StockPcs,
		&s.MinStockTon, &s.StockStatus, &s.NameRu, &s.NameUz, &s.NameTg, &s.SalePriceBag,
	)
	return s, err
}

func (r *StockRepo) GetLowStock(ctx context.Context) ([]*models.Stock, error) {
	query := `
		SELECT product_id, sku, name, base_unit, conversion_factor,
			total_receipt_ton, total_sales_ton, stock_ton, stock_pcs,
			min_stock_ton, stock_status,
			COALESCE(name_ru, ''), COALESCE(name_uz, ''), COALESCE(name_tg, ''), sale_price_bag
		FROM v_stock
		WHERE stock_status = 'LOW'
		ORDER BY stock_ton ASC`
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var stocks []*models.Stock
	for rows.Next() {
		s := &models.Stock{}
		if err := rows.Scan(
			&s.ProductID, &s.SKU, &s.Name, &s.BaseUnit, &s.ConversionFactor,
			&s.TotalReceiptTon, &s.TotalSalesTon, &s.StockTon, &s.StockPcs,
			&s.MinStockTon, &s.StockStatus, &s.NameRu, &s.NameUz, &s.NameTg, &s.SalePriceBag,
		); err != nil {
			return nil, err
		}
		stocks = append(stocks, s)
	}
	return stocks, rows.Err()
}

func (r *StockRepo) CheckAvailability(ctx context.Context, productID int64, qtyTon float64) (bool, float64, error) {
	query := `SELECT COALESCE(SUM(qty_ton), 0) FROM stock_movements WHERE product_id = $1`
	var available float64
	err := r.pool.QueryRow(ctx, query, productID).Scan(&available)
	if err != nil {
		return false, 0, err
	}
	return available >= qtyTon, available, nil
}