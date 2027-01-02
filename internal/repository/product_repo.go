package repository

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
	"warehouse/internal/models"
)

type ProductRepo struct{ pool *pgxpool.Pool }

func NewProductRepo(pool *pgxpool.Pool) *ProductRepo { return &ProductRepo{pool: pool} }

func (r *ProductRepo) Create(ctx context.Context, p *models.Product) error {
	query := `
		INSERT INTO products (sku, name, name_ru, description, base_unit_id, secondary_unit_id,
			conversion_factor, conversion_precision, weight_per_unit_kg, min_stock_ton)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
		RETURNING id, created_at, updated_at`
	return r.pool.QueryRow(ctx, query,
		p.SKU, p.Name, p.Name, p.Description, p.BaseUnitID, p.SecondaryUnitID,
		p.ConversionFactor, p.ConversionPrecision, p.WeightPerUnitKg, p.MinStockTon,
	).Scan(&p.ID, &p.CreatedAt, &p.UpdatedAt)
}

func (r *ProductRepo) GetByID(ctx context.Context, id int64) (*models.Product, error) {
	p := &models.Product{}
	query := `SELECT id, sku, name, COALESCE(name_ru, ''), COALESCE(name_uz, ''), COALESCE(name_tg, ''),
		sale_price_bag, COALESCE(description, ''), base_unit_id, secondary_unit_id,
		conversion_factor, conversion_precision, weight_per_unit_kg, min_stock_ton,
		is_active, created_at, updated_at FROM products WHERE id = $1`
	err := r.pool.QueryRow(ctx, query, id).Scan(
		&p.ID, &p.SKU, &p.Name, &p.NameRu, &p.NameUz, &p.NameTg, &p.SalePriceBag,
		&p.Description, &p.BaseUnitID, &p.SecondaryUnitID,
		&p.ConversionFactor, &p.ConversionPrecision, &p.WeightPerUnitKg, &p.MinStockTon,
		&p.IsActive, &p.CreatedAt, &p.UpdatedAt,
	)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	return p, err
}

func (r *ProductRepo) List(ctx context.Context, page, pageSize int, search string) ([]*models.Product, int64, error) {
	offset := (page - 1) * pageSize
	where := "WHERE is_active"
	args := []interface{}{}
	if search != "" {
		where += " AND (sku ILIKE $1 OR name ILIKE $1)"
		args = append(args, "%"+search+"%")
	}

	countQuery := "SELECT COUNT(*) FROM products " + where
	var total int64
	if err := r.pool.QueryRow(ctx, countQuery, args...).Scan(&total); err != nil {
		return nil, 0, err
	}

	query := fmt.Sprintf(`
		SELECT id, sku, name, COALESCE(name_ru, ''), COALESCE(name_uz, ''), COALESCE(name_tg, ''),
			sale_price_bag, COALESCE(description, ''), base_unit_id, secondary_unit_id,
			conversion_factor, conversion_precision, weight_per_unit_kg, min_stock_ton,
			is_active, created_at, updated_at
		FROM products %s
		ORDER BY created_at DESC LIMIT $%d OFFSET $%d`, where, len(args)+1, len(args)+2)
	args = append(args, pageSize, offset)

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	var products []*models.Product
	for rows.Next() {
		p := &models.Product{}
		if err := rows.Scan(
			&p.ID, &p.SKU, &p.Name, &p.NameRu, &p.NameUz, &p.NameTg, &p.SalePriceBag,
			&p.Description, &p.BaseUnitID, &p.SecondaryUnitID,
			&p.ConversionFactor, &p.ConversionPrecision, &p.WeightPerUnitKg, &p.MinStockTon,
			&p.IsActive, &p.CreatedAt, &p.UpdatedAt,
		); err != nil {
			return nil, 0, err
		}
		products = append(products, p)
	}
	return products, total, rows.Err()
}

func (r *ProductRepo) Update(ctx context.Context, p *models.Product) error {
	query := `
		UPDATE products SET sku=$1, name=$2, description=$3, base_unit_id=$4,
			secondary_unit_id=$5, conversion_factor=$6, conversion_precision=$7,
			weight_per_unit_kg=$8, min_stock_ton=$9, is_active=$10, updated_at=now()
		WHERE id=$11`
	_, err := r.pool.Exec(ctx, query,
		p.SKU, p.Name, p.Description, p.BaseUnitID, p.SecondaryUnitID,
		p.ConversionFactor, p.ConversionPrecision, p.WeightPerUnitKg, p.MinStockTon,
		p.IsActive, p.ID,
	)
	return err
}

func (r *ProductRepo) Delete(ctx context.Context, id int64) error {
	_, err := r.pool.Exec(ctx, "DELETE FROM products WHERE id=$1", id)
	return err
}

func (r *ProductRepo) ListUnits(ctx context.Context) ([]models.Unit, error) {
	rows, err := r.pool.Query(ctx, `SELECT id, code, name FROM units ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var units []models.Unit
	for rows.Next() {
		var u models.Unit
		if err := rows.Scan(&u.ID, &u.Code, &u.Name); err != nil {
			return nil, err
		}
		units = append(units, u)
	}
	return units, rows.Err()
}

func (r *ProductRepo) GetConversionFactor(ctx context.Context, productID int64) (float64, int16, error) {
	var factor float64
	var precision int16
	err := r.pool.QueryRow(ctx,
		"SELECT conversion_factor, conversion_precision FROM products WHERE id=$1",
		productID).Scan(&factor, &precision)
	return factor, precision, err
}
