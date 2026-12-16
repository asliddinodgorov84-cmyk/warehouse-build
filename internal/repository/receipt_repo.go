package repository

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
	"warehouse/internal/models"
)

type ReceiptRepo struct{ pool *pgxpool.Pool }

func NewReceiptRepo(pool *pgxpool.Pool) *ReceiptRepo { return &ReceiptRepo{pool: pool} }

func (r *ReceiptRepo) Create(ctx context.Context, rec *models.Receipt) error {
	query := `
		INSERT INTO receipts (doc_number, doc_date, supplier_id, product_id, qty_ton, unit_price_ton, status, notes, created_by)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
		RETURNING id, qty_pcs, total_amount, created_at, updated_at`
	return r.pool.QueryRow(ctx, query,
		rec.DocNumber, rec.DocDate, rec.SupplierID, rec.ProductID,
		rec.QtyTon, rec.UnitPriceTon, rec.Status, rec.Notes, rec.CreatedBy,
	).Scan(&rec.ID, &rec.QtyPcs, &rec.TotalAmount, &rec.CreatedAt, &rec.UpdatedAt)
}

func (r *ReceiptRepo) GetByID(ctx context.Context, id int64) (*models.Receipt, error) {
	rec := &models.Receipt{}
	query := `SELECT id, doc_number, doc_date, supplier_id, product_id, qty_ton, qty_pcs,
		unit_price_ton, total_amount, status, notes, created_by, created_at, updated_at
		FROM receipts WHERE id = $1`
	err := r.pool.QueryRow(ctx, query, id).Scan(
		&rec.ID, &rec.DocNumber, &rec.DocDate, &rec.SupplierID, &rec.ProductID,
		&rec.QtyTon, &rec.QtyPcs, &rec.UnitPriceTon, &rec.TotalAmount,
		&rec.Status, &rec.Notes, &rec.CreatedBy, &rec.CreatedAt, &rec.UpdatedAt,
	)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	return rec, err
}

func (r *ReceiptRepo) List(ctx context.Context, page, pageSize int, search string) ([]*models.Receipt, int64, error) {
	offset := (page - 1) * pageSize
	where := "WHERE 1=1"
	args := []interface{}{}
	if search != "" {
		where += ` AND (
			doc_number ILIKE $1 OR COALESCE(notes, '') ILIKE $1
			OR EXISTS (SELECT 1 FROM products p WHERE p.id = receipts.product_id AND (p.name ILIKE $1 OR p.sku ILIKE $1))
			OR EXISTS (SELECT 1 FROM counterparties c WHERE c.id = receipts.supplier_id AND c.name ILIKE $1)
		)`
		args = append(args, "%"+search+"%")
	}

	countQuery := "SELECT COUNT(*) FROM receipts " + where
	var total int64
	if err := r.pool.QueryRow(ctx, countQuery, args...).Scan(&total); err != nil {
		return nil, 0, err
	}

	query := fmt.Sprintf(`
		SELECT id, doc_number, doc_date, supplier_id, product_id, qty_ton, qty_pcs,
			unit_price_ton, total_amount, status, notes, created_by, created_at, updated_at
		FROM receipts %s
		ORDER BY doc_date DESC, id DESC LIMIT $%d OFFSET $%d`, where, len(args)+1, len(args)+2)
	args = append(args, pageSize, offset)

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	var receipts []*models.Receipt
	for rows.Next() {
		rec := &models.Receipt{}
		if err := rows.Scan(
			&rec.ID, &rec.DocNumber, &rec.DocDate, &rec.SupplierID, &rec.ProductID,
			&rec.QtyTon, &rec.QtyPcs, &rec.UnitPriceTon, &rec.TotalAmount,
			&rec.Status, &rec.Notes, &rec.CreatedBy, &rec.CreatedAt, &rec.UpdatedAt,
		); err != nil {
			return nil, 0, err
		}
		receipts = append(receipts, rec)
	}
	return receipts, total, rows.Err()
}

func (r *ReceiptRepo) Update(ctx context.Context, rec *models.Receipt) error {
	query := `UPDATE receipts SET doc_number=$1, doc_date=$2, supplier_id=$3, product_id=$4,
		qty_ton=$5, unit_price_ton=$6, status=$7, notes=$8, updated_at=now() WHERE id=$9`
	_, err := r.pool.Exec(ctx, query,
		rec.DocNumber, rec.DocDate, rec.SupplierID, rec.ProductID,
		rec.QtyTon, rec.UnitPriceTon, rec.Status, rec.Notes, rec.ID,
	)
	return err
}

func (r *ReceiptRepo) Delete(ctx context.Context, id int64) error {
	_, err := r.pool.Exec(ctx, "DELETE FROM receipts WHERE id=$1", id)
	return err
}