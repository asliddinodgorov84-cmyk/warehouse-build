package repository

import (
	"context"
	"database/sql"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"warehouse/internal/models"
)

type SaleRepo struct{ pool *pgxpool.Pool }

func NewSaleRepo(pool *pgxpool.Pool) *SaleRepo { return &SaleRepo{pool: pool} }

func (r *SaleRepo) Create(ctx context.Context, s *models.Sale) error {
	return r.CreatePosted(ctx, s, nil)
}

// CreatePosted locks the product, checks the remaining tons and writes the sale
// and its optional debt in one transaction. A concurrent sale cannot push stock
// below zero: the second transaction waits on the lock and then fails.
func (r *SaleRepo) CreatePosted(ctx context.Context, s *models.Sale, debt *models.Debt) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	stock, err := lockStock(ctx, tx, s.ProductID)
	if err != nil {
		return err
	}
	if s.QtyTon > stock+1e-9 {
		return fmt.Errorf("%w: %.3f", ErrNotEnoughStock, stock)
	}

	err = tx.QueryRow(ctx, `
		INSERT INTO sales (doc_number, doc_date, buyer_id, product_id, qty_ton, unit_price_ton, debt_id, status, notes, created_by, warehouse_id)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
		RETURNING id, qty_pcs, total_amount, created_at, updated_at`,
		s.DocNumber, s.DocDate, s.BuyerID, s.ProductID,
		s.QtyTon, s.UnitPriceTon, s.DebtID, s.Status, s.Notes, s.CreatedBy, s.WarehouseID,
	).Scan(&s.ID, &s.QtyPcs, &s.TotalAmount, &s.CreatedAt, &s.UpdatedAt)
	if err != nil {
		return stockError(err)
	}

	if debt != nil {
		debt.SaleID = &s.ID
		debt.AmountMoney = s.TotalAmount
		err = tx.QueryRow(ctx, `
			INSERT INTO debts (buyer_id, sale_id, amount_ton, amount_money, due_at, status, notes, created_by)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
			RETURNING id, amount_pcs, created_at, updated_at`,
			debt.BuyerID, debt.SaleID, debt.AmountTon, debt.AmountMoney, debt.DueAt, debt.Status, debt.Notes, debt.CreatedBy,
		).Scan(&debt.ID, &debt.AmountPcs, &debt.CreatedAt, &debt.UpdatedAt)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE sales SET debt_id = $1, updated_at = now() WHERE id = $2`, debt.ID, s.ID); err != nil {
			return err
		}
		s.DebtID = &debt.ID
	}
	return tx.Commit(ctx)
}

func lockStock(ctx context.Context, tx pgx.Tx, productID int64) (float64, error) {
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, productID); err != nil {
		return 0, err
	}
	var stock float64
	err := tx.QueryRow(ctx, `SELECT COALESCE(SUM(qty_ton), 0)::float8 FROM stock_movements WHERE product_id = $1`, productID).Scan(&stock)
	return stock, err
}

func stockError(err error) error {
	if err != nil && strings.Contains(err.Error(), "not enough stock") {
		return fmt.Errorf("%w", ErrNotEnoughStock)
	}
	return err
}

func (r *SaleRepo) GetByID(ctx context.Context, id int64) (*models.Sale, error) {
	s := &models.Sale{}
	query := `SELECT id, doc_number, doc_date, buyer_id, product_id, qty_ton, qty_pcs,
		unit_price_ton, total_amount, debt_id, status, notes, created_by, created_at, updated_at
		FROM sales WHERE id = $1`
	err := r.pool.QueryRow(ctx, query, id).Scan(
		&s.ID, &s.DocNumber, &s.DocDate, &s.BuyerID, &s.ProductID,
		&s.QtyTon, &s.QtyPcs, &s.UnitPriceTon, &s.TotalAmount,
		&s.DebtID, &s.Status, &s.Notes, &s.CreatedBy, &s.CreatedAt, &s.UpdatedAt,
	)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	return s, err
}

func (r *SaleRepo) List(ctx context.Context, page, pageSize int, search string) ([]*models.Sale, int64, error) {
	offset := (page - 1) * pageSize
	where := "WHERE 1=1"
	args := []interface{}{}
	if search != "" {
		where += ` AND (
			doc_number ILIKE $1 OR COALESCE(notes, '') ILIKE $1
			OR EXISTS (SELECT 1 FROM products p WHERE p.id = sales.product_id AND (p.name ILIKE $1 OR p.sku ILIKE $1))
			OR EXISTS (SELECT 1 FROM counterparties c WHERE c.id = sales.buyer_id AND c.name ILIKE $1)
		)`
		args = append(args, "%"+search+"%")
	}

	countQuery := "SELECT COUNT(*) FROM sales " + where
	var total int64
	if err := r.pool.QueryRow(ctx, countQuery, args...).Scan(&total); err != nil {
		return nil, 0, err
	}

	query := fmt.Sprintf(`
		SELECT id, doc_number, doc_date, buyer_id, product_id, qty_ton, qty_pcs,
			unit_price_ton, total_amount, debt_id, status, COALESCE(notes, ''), created_by, created_at, updated_at
		FROM sales %s
		ORDER BY doc_date DESC, id DESC LIMIT $%d OFFSET $%d`, where, len(args)+1, len(args)+2)
	args = append(args, pageSize, offset)

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	var sales []*models.Sale
	for rows.Next() {
		s := &models.Sale{}
		if err := rows.Scan(
			&s.ID, &s.DocNumber, &s.DocDate, &s.BuyerID, &s.ProductID,
			&s.QtyTon, &s.QtyPcs, &s.UnitPriceTon, &s.TotalAmount,
			&s.DebtID, &s.Status, &s.Notes, &s.CreatedBy, &s.CreatedAt, &s.UpdatedAt,
		); err != nil {
			return nil, 0, err
		}
		sales = append(sales, s)
	}
	return sales, total, rows.Err()
}

func (r *SaleRepo) Update(ctx context.Context, s *models.Sale) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var oldProduct int64
	var oldQty float64
	var oldStatus string
	if err := tx.QueryRow(ctx, `SELECT product_id, qty_ton::float8, status FROM sales WHERE id = $1 FOR UPDATE`, s.ID).Scan(&oldProduct, &oldQty, &oldStatus); err != nil {
		return err
	}
	if s.Status == "posted" {
		stock, err := lockStock(ctx, tx, s.ProductID)
		if err != nil {
			return err
		}
		if oldStatus == "posted" && oldProduct == s.ProductID {
			stock += oldQty
		}
		if s.QtyTon > stock+1e-9 {
			return fmt.Errorf("%w: %.3f", ErrNotEnoughStock, stock)
		}
	}
	_, err = tx.Exec(ctx, `UPDATE sales SET doc_number=$1, doc_date=$2, buyer_id=$3, product_id=$4,
		qty_ton=$5, unit_price_ton=$6, debt_id=$7, status=$8, notes=$9, updated_at=now() WHERE id=$10`,
		s.DocNumber, s.DocDate, s.BuyerID, s.ProductID,
		s.QtyTon, s.UnitPriceTon, s.DebtID, s.Status, s.Notes, s.ID,
	)
	if err != nil {
		return stockError(err)
	}
	return tx.Commit(ctx)
}

func (r *SaleRepo) Delete(ctx context.Context, id int64) error {
	_, err := r.pool.Exec(ctx, "DELETE FROM sales WHERE id=$1", id)
	return err
}

func (r *SaleRepo) MainWarehouseID(ctx context.Context) (int64, error) {
	var id int64
	err := r.pool.QueryRow(ctx, `SELECT id FROM warehouses ORDER BY id LIMIT 1`).Scan(&id)
	if err != nil {
		return 0, nil
	}
	return id, nil
}

func (r *SaleRepo) UpdateDebtID(ctx context.Context, saleID, debtID int64) error {
	_, err := r.pool.Exec(ctx, "UPDATE sales SET debt_id=$1, updated_at=now() WHERE id=$2", debtID, saleID)
	return err
}

// BossView lists sales from warehouses this boss created, plus which admin sold each one.
// Sales with no warehouse yet stay visible. Sales from someone else's warehouse do not.
func (r *SaleRepo) BossView(ctx context.Context, bossID int64) (*models.BossSaleView, error) {
	view := &models.BossSaleView{
		Sales:   []models.BossSale{},
		Admins:  []models.BossAdmin{},
		Notices: []string{},
	}
	adminRows, err := r.pool.Query(ctx, `
		SELECT 'admin ' || row_number() OVER (ORDER BY id), full_name, is_active
		FROM app_users
		WHERE role = 'admin'
		ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer adminRows.Close()
	for adminRows.Next() {
		var admin models.BossAdmin
		if err := adminRows.Scan(&admin.Label, &admin.FullName, &admin.IsActive); err != nil {
			return nil, err
		}
		view.Admins = append(view.Admins, admin)
	}
	if err := adminRows.Err(); err != nil {
		return nil, err
	}

	saleRows, err := r.pool.Query(ctx, `
		WITH admins AS (
			SELECT id, full_name, is_active,
			       'admin ' || row_number() OVER (ORDER BY id) AS label
			FROM app_users
			WHERE role = 'admin'
		)
		SELECT s.id, s.qty_ton, s.status, s.doc_date,
		       COALESCE(p.name, ''),
		       COALESCE(w.name, ''),
		       COALESCE(a.full_name, ''),
		       COALESCE(a.label, CASE WHEN u.role = 'manager' THEN 'boss' ELSE '' END),
		       COALESCE(a.is_active, u.is_active, false)
		FROM sales s
		LEFT JOIN products p ON p.id = s.product_id
		LEFT JOIN warehouses w ON w.id = s.warehouse_id
		LEFT JOIN app_users u ON u.id = s.created_by
		LEFT JOIN admins a ON a.id = s.created_by
		WHERE s.status <> 'cancelled'
		  AND (s.warehouse_id IS NULL OR w.created_by = $1)
		ORDER BY s.doc_date DESC, s.id DESC
		LIMIT 50`, bossID)
	if err != nil {
		return nil, err
	}
	defer saleRows.Close()
	for saleRows.Next() {
		var sale models.BossSale
		if err := saleRows.Scan(
			&sale.ID, &sale.QtyTon, &sale.Status, &sale.DocDate,
			&sale.ProductName, &sale.WarehouseName, &sale.AdminName, &sale.AdminLabel, &sale.AdminActive,
		); err != nil {
			return nil, err
		}
		view.Sales = append(view.Sales, sale)
	}
	if err := saleRows.Err(); err != nil {
		return nil, err
	}

	noticeRows, err := r.pool.Query(ctx, `
		SELECT n.body
		FROM boss_sale_notices n
		JOIN sales s ON s.id = n.sale_id
		LEFT JOIN warehouses w ON w.id = s.warehouse_id
		WHERE s.warehouse_id IS NULL OR w.created_by = $1
		ORDER BY n.id DESC
		LIMIT 20`, bossID)
	if err != nil {
		return nil, err
	}
	defer noticeRows.Close()
	for noticeRows.Next() {
		var body string
		if err := noticeRows.Scan(&body); err != nil {
			return nil, err
		}
		view.Notices = append(view.Notices, body)
	}
	return view, noticeRows.Err()
}
