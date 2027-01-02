package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

// LedgerRepo serves the cement-yard screens: brands, write-offs, inventory,
// reports, client cards and low-stock alerts. Rows go out as plain maps so the
// boss site can read them without extra DTOs.
type LedgerRepo struct{ pool *pgxpool.Pool }

func NewLedgerRepo(pool *pgxpool.Pool) *LedgerRepo { return &LedgerRepo{pool: pool} }

type Row = map[string]any

var ErrNotEnoughStock = errors.New("not enough stock")
var ErrBrandHasStock = errors.New("brand still has stock")

func collect(rows pgx.Rows) ([]Row, error) {
	defer rows.Close()
	out := []Row{}
	fields := rows.FieldDescriptions()
	for rows.Next() {
		values, err := rows.Values()
		if err != nil {
			return nil, err
		}
		row := Row{}
		for i, field := range fields {
			row[string(field.Name)] = normalize(values[i])
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func normalize(value any) any {
	if n, ok := value.(pgtype.Numeric); ok {
		f, err := n.Float64Value()
		if err != nil || !f.Valid {
			return nil
		}
		return f.Float64
	}
	return value
}

func (r *LedgerRepo) query(ctx context.Context, sql string, args ...any) ([]Row, error) {
	rows, err := r.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	return collect(rows)
}

// CreateBrand adds a cement brand. Quantities stay in tons; bags = tons × (1000 / bag kg).
func (r *LedgerRepo) CreateBrand(ctx context.Context, name, nameUz, nameTg string, bagKg, minBags float64, price *float64, userID int64) (Row, error) {
	name = strings.TrimSpace(name)
	nameUz = strings.TrimSpace(nameUz)
	nameTg = strings.TrimSpace(nameTg)
	if name == "" || bagKg <= 0 || minBags < 0 {
		return nil, errors.New("invalid brand")
	}
	if nameUz == "" {
		nameUz = name
	}
	if nameTg == "" {
		nameTg = name
	}
	if price != nil && *price < 0 {
		return nil, errors.New("invalid brand")
	}
	perTon := 1000 / bagKg
	sku := "CEM-" + strings.ToUpper(strings.Join(strings.Fields(name), "-"))
	if len(sku) > 40 {
		sku = sku[:40]
	}
	sku = fmt.Sprintf("%s-%d", sku, time.Now().Unix()%100000)
	rows, err := r.query(ctx, `
		INSERT INTO products (sku, name, name_ru, name_uz, name_tg, sale_price_bag, base_unit_id, secondary_unit_id,
		                      conversion_factor, conversion_precision, weight_per_unit_kg, min_stock_ton)
		SELECT $1, $2, $9, $6, $7, $8,
		       (SELECT id FROM units WHERE code = 'ton'),
		       (SELECT id FROM units WHERE code = 'pcs'),
		       $3, 0, $4, round($5::numeric / $3::numeric, 3)
		RETURNING id, sku, name, name_ru, name_uz, name_tg, sale_price_bag::float8 AS sale_price_bag,
		          conversion_factor, min_stock_ton, is_active`,
		sku, name, perTon, bagKg, minBags, nameUz, nameTg, price, name)
	if err != nil {
		return nil, err
	}
	return rows[0], nil
}

func (r *LedgerRepo) ListBrands(ctx context.Context) ([]Row, error) {
	return r.query(ctx, `
		SELECT p.id, p.sku, p.name, COALESCE(p.name_ru, p.name) AS name_ru,
		       COALESCE(p.name_uz, p.name) AS name_uz, COALESCE(p.name_tg, p.name) AS name_tg,
		       p.sale_price_bag::float8 AS sale_price_bag, p.weight_per_unit_kg::float8 AS bag_kg,
		       p.is_active, COALESCE(SUM(m.qty_ton), 0)::float8 AS stock_ton,
		       EXISTS (SELECT 1 FROM sales s WHERE s.product_id = p.id)
		         OR EXISTS (SELECT 1 FROM receipts rcp WHERE rcp.product_id = p.id)
		         OR EXISTS (SELECT 1 FROM write_offs w WHERE w.product_id = p.id) AS has_history
		FROM products p
		LEFT JOIN stock_movements m ON m.product_id = p.id
		GROUP BY p.id
		ORDER BY p.is_active DESC, p.name`)
}

func (r *LedgerRepo) UpdateBrand(ctx context.Context, id int64, nameRu, nameUz, nameTg string, price *float64, active bool) (Row, error) {
	nameRu = strings.TrimSpace(nameRu)
	nameUz = strings.TrimSpace(nameUz)
	nameTg = strings.TrimSpace(nameTg)
	if nameRu == "" {
		return nil, errors.New("invalid brand")
	}
	if nameUz == "" {
		nameUz = nameRu
	}
	if nameTg == "" {
		nameTg = nameRu
	}
	if !active {
		var stock float64
		if err := r.pool.QueryRow(ctx, `SELECT COALESCE(SUM(qty_ton), 0)::float8 FROM stock_movements WHERE product_id = $1`, id).Scan(&stock); err != nil {
			return nil, err
		}
		if stock != 0 {
			return nil, ErrBrandHasStock
		}
	}
	rows, err := r.query(ctx, `
		UPDATE products
		   SET name = $2, name_ru = $7, name_uz = $3, name_tg = $4,
		       sale_price_bag = $5, is_active = $6, updated_at = now()
		 WHERE id = $1
		 RETURNING id, name, name_ru, name_uz, name_tg, sale_price_bag::float8 AS sale_price_bag, is_active`,
		id, nameRu, nameUz, nameTg, price, active, nameRu)
	if err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, pgx.ErrNoRows
	}
	return rows[0], nil
}

func (r *LedgerRepo) BrandSnapshot(ctx context.Context, id int64) (Row, error) {
	rows, err := r.query(ctx, `
		SELECT id, name, name_ru, name_uz, name_tg, sale_price_bag::float8 AS sale_price_bag, is_active
		FROM products WHERE id = $1`, id)
	if err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, pgx.ErrNoRows
	}
	return rows[0], nil
}

// RemoveBrand deletes a brand with no stock and no documents. Otherwise it hides the brand.
func (r *LedgerRepo) RemoveBrand(ctx context.Context, id int64) (string, error) {
	var stock float64
	var history bool
	err := r.pool.QueryRow(ctx, `
		SELECT COALESCE((SELECT SUM(qty_ton) FROM stock_movements WHERE product_id = $1), 0)::float8,
		       EXISTS (SELECT 1 FROM sales WHERE product_id = $1)
		    OR EXISTS (SELECT 1 FROM receipts WHERE product_id = $1)
		    OR EXISTS (SELECT 1 FROM write_offs WHERE product_id = $1)
		    OR EXISTS (SELECT 1 FROM inventory_counts WHERE product_id = $1)`, id).Scan(&stock, &history)
	if err != nil {
		return "", err
	}
	if stock != 0 {
		return "", ErrBrandHasStock
	}
	if history {
		tag, err := r.pool.Exec(ctx, `UPDATE products SET is_active = FALSE, updated_at = now() WHERE id = $1`, id)
		if err != nil {
			return "", err
		}
		if tag.RowsAffected() == 0 {
			return "", pgx.ErrNoRows
		}
		return "hidden", nil
	}
	tag, err := r.pool.Exec(ctx, `DELETE FROM products WHERE id = $1`, id)
	if err != nil {
		return "", err
	}
	if tag.RowsAffected() == 0 {
		return "", pgx.ErrNoRows
	}
	return "deleted", nil
}

func (r *LedgerRepo) UpdateBrandMin(ctx context.Context, productID int64, minBags float64) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE products SET min_stock_ton = round($2::numeric / conversion_factor, 3)
		WHERE id = $1`, productID, minBags)
	return err
}

// Costs is the weighted average purchase price per ton of each product.
func (r *LedgerRepo) Costs(ctx context.Context) ([]Row, error) {
	return r.query(ctx, `
		SELECT product_id,
		       round(SUM(qty_ton * unit_price_ton) / NULLIF(SUM(qty_ton), 0), 2)::float8 AS avg_cost_ton
		FROM receipts
		WHERE status = 'posted' AND unit_price_ton > 0
		GROUP BY product_id`)
}

func (r *LedgerRepo) Receipts(ctx context.Context, limit int) ([]Row, error) {
	return r.query(ctx, `
		SELECT r.id, r.doc_number, r.doc_date::text AS doc_date, r.product_id, p.name AS product_name,
		       COALESCE(p.name_ru, p.name) AS name_ru, COALESCE(p.name_uz, p.name) AS name_uz, COALESCE(p.name_tg, p.name) AS name_tg, p.sku,
		       r.supplier_id, c.name AS supplier_name, r.qty_ton::float8 AS qty_ton, r.qty_pcs::float8 AS qty_pcs,
		       COALESCE(r.unit_price_ton, 0)::float8 AS unit_price_ton, r.total_amount::float8 AS total_amount,
		       r.status, COALESCE(r.notes, '') AS notes, r.sale_price_bag::float8 AS sale_price_bag,
		       COALESCE(r.batch_key, '') AS batch_key, COALESCE(u.full_name, u.username, '') AS created_by_name
		FROM receipts r
		LEFT JOIN app_users u ON u.id = r.created_by
		JOIN products p ON p.id = r.product_id
		JOIN counterparties c ON c.id = r.supplier_id
		ORDER BY r.doc_date DESC, r.id DESC
		LIMIT $1`, limit)
}

func (r *LedgerRepo) requireActive(ctx context.Context, tx pgx.Tx, productID int64) error {
	var active bool
	err := tx.QueryRow(ctx, `SELECT is_active FROM products WHERE id = $1`, productID).Scan(&active)
	if err != nil {
		return err
	}
	if !active {
		return errors.New("brand is hidden")
	}
	return nil
}

func (r *LedgerRepo) stockOf(ctx context.Context, tx pgx.Tx, productID int64) (float64, error) {
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, productID); err != nil {
		return 0, err
	}
	var stock float64
	err := tx.QueryRow(ctx, `SELECT COALESCE(SUM(qty_ton), 0)::float8 FROM stock_movements WHERE product_id = $1`, productID).Scan(&stock)
	return stock, err
}

func (r *LedgerRepo) CreateWriteOff(ctx context.Context, productID int64, qtyTon float64, reason, date string, userID int64) (Row, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if err := r.requireActive(ctx, tx, productID); err != nil {
		return nil, err
	}
	stock, err := r.stockOf(ctx, tx, productID)
	if err != nil {
		return nil, err
	}
	if qtyTon > stock+1e-9 {
		return nil, fmt.Errorf("%w: %.3f", ErrNotEnoughStock, stock)
	}
	rows, err := tx.Query(ctx, `
		INSERT INTO write_offs (doc_date, product_id, qty_ton, reason, created_by)
		VALUES (COALESCE(NULLIF($1, '')::date, CURRENT_DATE), $2, $3, $4, $5)
		RETURNING id, doc_date::text AS doc_date, product_id, qty_ton::float8 AS qty_ton, qty_pcs::float8 AS qty_pcs, reason`,
		date, productID, qtyTon, strings.TrimSpace(reason), userID)
	if err != nil {
		return nil, err
	}
	out, err := collect(rows)
	if err != nil {
		return nil, err
	}
	return out[0], tx.Commit(ctx)
}

func (r *LedgerRepo) WriteOffs(ctx context.Context, limit int) ([]Row, error) {
	return r.query(ctx, `
		SELECT w.id, w.doc_date::text AS doc_date, w.product_id, p.name AS product_name,
		       COALESCE(p.name_ru, p.name) AS name_ru, COALESCE(p.name_uz, p.name) AS name_uz, COALESCE(p.name_tg, p.name) AS name_tg, p.sku,
		       w.qty_ton::float8 AS qty_ton, w.qty_pcs::float8 AS qty_pcs, w.reason,
		       COALESCE(u.full_name, '') AS user_name, w.created_at
		FROM write_offs w
		JOIN products p ON p.id = w.product_id
		LEFT JOIN app_users u ON u.id = w.created_by
		ORDER BY w.doc_date DESC, w.id DESC
		LIMIT $1`, limit)
}

// CreateInventory records a physical count. The book quantity is read in the same
// transaction; with apply=true the difference is posted to stock.
func (r *LedgerRepo) CreateInventory(ctx context.Context, productID int64, actualTon float64, apply bool, notes string, userID int64) (Row, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if err := r.requireActive(ctx, tx, productID); err != nil {
		return nil, err
	}
	book, err := r.stockOf(ctx, tx, productID)
	if err != nil {
		return nil, err
	}
	rows, err := tx.Query(ctx, `
		INSERT INTO inventory_counts (product_id, book_ton, actual_ton, applied, notes, created_by)
		VALUES ($1, round($2::numeric, 3), $3, $4, NULLIF($5, ''), $6)
		RETURNING id, count_date::text AS count_date, product_id, book_ton::float8 AS book_ton,
		          actual_ton::float8 AS actual_ton, diff_ton::float8 AS diff_ton, applied`,
		productID, book, actualTon, apply, strings.TrimSpace(notes), userID)
	if err != nil {
		return nil, err
	}
	out, err := collect(rows)
	if err != nil {
		return nil, err
	}
	return out[0], tx.Commit(ctx)
}

func (r *LedgerRepo) Inventory(ctx context.Context, limit int) ([]Row, error) {
	return r.query(ctx, `
		SELECT i.id, i.count_date::text AS count_date, i.product_id, p.name AS product_name,
		       COALESCE(p.name_ru, p.name) AS name_ru, COALESCE(p.name_uz, p.name) AS name_uz, COALESCE(p.name_tg, p.name) AS name_tg, p.sku,
		       p.conversion_factor::float8 AS conversion_factor,
		       i.book_ton::float8 AS book_ton, i.actual_ton::float8 AS actual_ton, i.diff_ton::float8 AS diff_ton,
		       i.applied, COALESCE(i.notes, '') AS notes, COALESCE(u.full_name, '') AS user_name
		FROM inventory_counts i
		JOIN products p ON p.id = i.product_id
		LEFT JOIN app_users u ON u.id = i.created_by
		ORDER BY i.created_at DESC, i.id DESC
		LIMIT $1`, limit)
}

// Debts lists unpaid debts with what is left after payments.
func (r *LedgerRepo) Debts(ctx context.Context) ([]Row, error) {
	return r.query(ctx, `
		SELECT d.id, d.buyer_id, c.name AS buyer_name, COALESCE(c.phone, '') AS buyer_phone,
		       COALESCE(p.name, '') AS product_name, COALESCE(p.name_ru, p.name, '') AS name_ru,
		       COALESCE(p.name_uz, p.name, '') AS name_uz, COALESCE(p.name_tg, p.name, '') AS name_tg, COALESCE(p.sku, '') AS sku,
		       d.amount_ton::float8 AS amount_ton, d.amount_pcs::float8 AS amount_pcs, d.amount_money::float8 AS amount_money,
		       COALESCE(pay.ton, 0)::float8 AS paid_ton, COALESCE(pay.money, 0)::float8 AS paid_money,
		       (d.amount_ton - COALESCE(pay.ton, 0))::float8 AS remain_ton,
		       (d.amount_money - COALESCE(pay.money, 0))::float8 AS remain_money,
		       d.due_at, d.created_at, d.status, COALESCE(s.doc_number, '') AS sale_doc,
		       (d.due_at < now()) AS is_overdue,
		       GREATEST(0, floor(EXTRACT(EPOCH FROM (now() - d.due_at)) / 86400))::int AS days_late,
		       floor(EXTRACT(EPOCH FROM (now() - d.created_at)) / 86400)::int AS age_days
		FROM debts d
		JOIN counterparties c ON c.id = d.buyer_id
		LEFT JOIN products p ON p.id = d.product_id
		LEFT JOIN sales s ON s.id = d.sale_id
		LEFT JOIN (
			SELECT debt_id, SUM(amount_ton) AS ton, SUM(amount_money) AS money
			FROM debt_payments GROUP BY debt_id
		) pay ON pay.debt_id = d.id
		WHERE d.status IN ('open', 'partial', 'overdue')
		ORDER BY d.due_at ASC, d.id ASC`)
}

func (r *LedgerRepo) DebtDue(ctx context.Context, debtID int64) (string, error) {
	var due string
	err := r.pool.QueryRow(ctx, `SELECT due_at::text FROM debts WHERE id = $1`, debtID).Scan(&due)
	return due, err
}

func (r *LedgerRepo) ListAuditLogs(ctx context.Context, limit int) ([]Row, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	return r.query(ctx, `
		SELECT id, user_role, action, entity, entity_id, old_value, new_value, created_at
		FROM audit_logs
		ORDER BY created_at DESC, id DESC
		LIMIT $1`, limit)
}

func (r *LedgerRepo) WriteAudit(ctx context.Context, role, action, entity string, entityID int64, oldValue, newValue any) error {
	oldJSON, err := json.Marshal(oldValue)
	if err != nil {
		return err
	}
	newJSON, err := json.Marshal(newValue)
	if err != nil {
		return err
	}
	if role == "" {
		role = "unknown"
	}
	_, err = r.pool.Exec(ctx, `
		INSERT INTO audit_logs (user_role, action, entity, entity_id, old_value, new_value)
		VALUES ($1, $2, $3, $4, $5, $6)`, role, action, entity, entityID, oldJSON, newJSON)
	return err
}

func (r *LedgerRepo) UpdateDebtDue(ctx context.Context, debtID int64, dueAt time.Time) error {
	tag, err := r.pool.Exec(ctx, `
		UPDATE debts SET due_at = $2, reminded_at = NULL
		WHERE id = $1 AND status IN ('open', 'partial', 'overdue')`, debtID, dueAt)
	if err == nil && tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return err
}

// Summary is the day/month report: revenue, cost by average purchase price, profit, per brand and per day.
func (r *LedgerRepo) Summary(ctx context.Context, from, to string) (Row, error) {
	brands, err := r.query(ctx, `
		WITH cost AS (
			SELECT product_id, SUM(qty_ton * unit_price_ton) / NULLIF(SUM(qty_ton), 0) AS avg_ton
			FROM receipts WHERE status = 'posted' AND unit_price_ton > 0
			GROUP BY product_id
		), s AS (
			SELECT * FROM sales WHERE status = 'posted' AND doc_date BETWEEN $1::date AND $2::date
		), w AS (
			SELECT product_id, SUM(qty_ton) AS ton FROM write_offs
			WHERE doc_date BETWEEN $1::date AND $2::date GROUP BY product_id
		)
		SELECT p.id AS product_id, p.name AS product_name, COALESCE(p.name_ru, p.name) AS name_ru,
		       COALESCE(p.name_uz, p.name) AS name_uz, COALESCE(p.name_tg, p.name) AS name_tg, p.sku,
		       p.conversion_factor::float8 AS conversion_factor,
		       COUNT(s.id)::int AS sales_count,
		       COALESCE(SUM(s.qty_ton), 0)::float8 AS qty_ton,
		       COALESCE(SUM(s.qty_pcs), 0)::float8 AS qty_pcs,
		       COALESCE(SUM(s.total_amount), 0)::float8 AS revenue,
		       COALESCE(SUM(s.total_amount) FILTER (WHERE s.debt_id IS NULL), 0)::float8 AS paid,
		       COALESCE(SUM(s.total_amount) FILTER (WHERE s.debt_id IS NOT NULL), 0)::float8 AS credit,
		       c.avg_ton::float8 AS avg_cost_ton,
		       CASE WHEN c.avg_ton IS NULL THEN NULL
		            ELSE round(COALESCE(SUM(s.qty_ton), 0) * c.avg_ton, 2)::float8 END AS cost,
		       COALESCE(SUM(s.loader_pay), 0)::float8 AS loader_pay,
		       CASE WHEN c.avg_ton IS NULL THEN NULL
		            ELSE round(COALESCE(SUM(s.total_amount), 0) - COALESCE(SUM(s.qty_ton), 0) * c.avg_ton - COALESCE(SUM(s.loader_pay), 0), 2)::float8 END AS profit,
		       COALESCE(MAX(w.ton), 0)::float8 AS writeoff_ton
		FROM products p
		LEFT JOIN s ON s.product_id = p.id
		LEFT JOIN cost c ON c.product_id = p.id
		LEFT JOIN w ON w.product_id = p.id
		WHERE p.is_active OR s.id IS NOT NULL OR w.product_id IS NOT NULL
		GROUP BY p.id, p.name, p.name_ru, p.name_uz, p.name_tg, p.sku, p.conversion_factor, c.avg_ton
		ORDER BY revenue DESC, p.name`, from, to)
	if err != nil {
		return nil, err
	}
	days, err := r.query(ctx, `
		WITH cost AS (
			SELECT product_id, SUM(qty_ton * unit_price_ton) / NULLIF(SUM(qty_ton), 0) AS avg_ton
			FROM receipts WHERE status = 'posted' AND unit_price_ton > 0
			GROUP BY product_id
		)
		SELECT s.doc_date::text AS day, s.product_id,
		       SUM(s.qty_ton)::float8 AS qty_ton, SUM(s.qty_pcs)::float8 AS qty_pcs,
		       SUM(s.total_amount)::float8 AS revenue,
		       SUM(s.loader_pay)::float8 AS loader_pay,
		       (SUM(s.total_amount) - SUM(s.qty_ton) * MAX(c.avg_ton) - SUM(s.loader_pay))::float8 AS profit
		FROM sales s
		LEFT JOIN cost c ON c.product_id = s.product_id
		WHERE s.status = 'posted' AND s.doc_date BETWEEN $1::date AND $2::date
		GROUP BY s.doc_date, s.product_id
		ORDER BY s.doc_date`, from, to)
	if err != nil {
		return nil, err
	}
	return Row{"from": from, "to": to, "brands": brands, "days": days}, nil
}

func (r *LedgerRepo) History(ctx context.Context, from, to, brand, person string) ([]Row, error) {
	return r.query(ctx, `
		SELECT * FROM (
			SELECT 'receipt' AS kind, r.id, r.doc_date::text AS doc_date, p.name AS product_name,
			       COALESCE(p.name_ru, p.name) AS name_ru, COALESCE(p.name_uz, p.name) AS name_uz, COALESCE(p.name_tg, p.name) AS name_tg,
			       r.qty_ton::float8 AS qty_ton, r.qty_pcs::float8 AS qty_pcs,
			       r.total_amount::float8 AS amount, COALESCE(r.unit_price_ton, 0)::float8 AS unit_price_ton,
			       c.name AS person, COALESCE(u.full_name, u.username, '') AS employee, r.status
			FROM receipts r
			JOIN products p ON p.id = r.product_id
			JOIN counterparties c ON c.id = r.supplier_id
			LEFT JOIN app_users u ON u.id = r.created_by
			WHERE r.doc_date BETWEEN $1::date AND $2::date
			UNION ALL
			SELECT 'sale', s.id, s.doc_date::text, p.name,
			       COALESCE(p.name_ru, p.name), COALESCE(p.name_uz, p.name), COALESCE(p.name_tg, p.name),
			       s.qty_ton::float8, s.qty_pcs::float8,
			       s.total_amount::float8, s.unit_price_ton::float8,
			       c.name, COALESCE(u.full_name, u.username, ''), s.status
			FROM sales s
			JOIN products p ON p.id = s.product_id
			JOIN counterparties c ON c.id = s.buyer_id
			LEFT JOIN app_users u ON u.id = s.created_by
			WHERE s.doc_date BETWEEN $1::date AND $2::date
		) h
		WHERE ($3 = '' OR h.product_name ILIKE '%' || $3 || '%' OR h.name_ru ILIKE '%' || $3 || '%')
		  AND ($4 = '' OR h.person ILIKE '%' || $4 || '%' OR h.employee ILIKE '%' || $4 || '%')
		ORDER BY h.doc_date DESC, h.id DESC
		LIMIT 500`, from, to, strings.TrimSpace(brand), strings.TrimSpace(person))
}

func (r *LedgerRepo) LoaderReport(ctx context.Context, from, to string) ([]Row, error) {
	return r.query(ctx, `
		SELECT COALESCE(NULLIF(loader_name, ''), 'Без имени') AS loader_name,
		       COALESCE(SUM(loader_bags), 0)::float8 AS bags,
		       COALESCE(SUM(loader_pay), 0)::float8 AS pay,
		       COUNT(*)::int AS sales_count
		FROM sales
		WHERE status = 'posted' AND doc_date BETWEEN $1::date AND $2::date AND loader_bags > 0
		GROUP BY 1
		ORDER BY pay DESC, loader_name`, from, to)
}

func (r *LedgerRepo) Clients(ctx context.Context) ([]Row, error) {
	return r.query(ctx, `
		SELECT c.id, c.name, COALESCE(c.phone, '') AS phone,
		       COALESCE(s.money, 0)::float8 AS bought_money, COALESCE(s.ton, 0)::float8 AS bought_ton,
		       COALESCE(s.cnt, 0)::int AS sales_count, s.last_date::text AS last_date,
		       COALESCE(d.remain, 0)::float8 AS debt_remain
		FROM counterparties c
		LEFT JOIN (
			SELECT buyer_id, SUM(total_amount) AS money, SUM(qty_ton) AS ton, COUNT(*) AS cnt, MAX(doc_date) AS last_date
			FROM sales WHERE status = 'posted' GROUP BY buyer_id
		) s ON s.buyer_id = c.id
		LEFT JOIN (
			SELECT d.buyer_id, SUM(d.amount_money - COALESCE(p.money, 0)) AS remain
			FROM debts d
			LEFT JOIN (SELECT debt_id, SUM(amount_money) AS money FROM debt_payments GROUP BY debt_id) p ON p.debt_id = d.id
			WHERE d.status IN ('open', 'partial', 'overdue')
			GROUP BY d.buyer_id
		) d ON d.buyer_id = c.id
		WHERE c.is_buyer OR s.cnt > 0
		ORDER BY COALESCE(d.remain, 0) DESC, c.name`)
}

func (r *LedgerRepo) ClientCard(ctx context.Context, id int64) (Row, error) {
	client, err := r.query(ctx, `
		SELECT id, name, COALESCE(phone, '') AS phone, COALESCE(address, '') AS address
		FROM counterparties WHERE id = $1`, id)
	if err != nil {
		return nil, err
	}
	if len(client) == 0 {
		return nil, pgx.ErrNoRows
	}
	sales, err := r.query(ctx, `
		SELECT s.id, s.doc_number, s.doc_date::text AS doc_date, s.product_id, p.name AS product_name,
		       COALESCE(p.name_ru, p.name) AS name_ru, COALESCE(p.name_uz, p.name) AS name_uz, COALESCE(p.name_tg, p.name) AS name_tg,
		       p.conversion_factor::float8 AS conversion_factor,
		       s.qty_ton::float8 AS qty_ton, s.qty_pcs::float8 AS qty_pcs, s.unit_price_ton::float8 AS unit_price_ton,
		       s.total_amount::float8 AS total_amount, s.debt_id, s.status
		FROM sales s JOIN products p ON p.id = s.product_id
		WHERE s.buyer_id = $1
		ORDER BY s.doc_date DESC, s.id DESC
		LIMIT 200`, id)
	if err != nil {
		return nil, err
	}
	debts, err := r.query(ctx, `
		SELECT d.id, d.amount_ton::float8 AS amount_ton, d.amount_money::float8 AS amount_money,
		       COALESCE(pay.money, 0)::float8 AS paid_money,
		       (d.amount_money - COALESCE(pay.money, 0))::float8 AS remain_money,
		       d.due_at, d.created_at, d.returned_at, d.status, (d.status IN ('open', 'partial', 'overdue') AND d.due_at < now()) AS is_overdue
		FROM debts d
		LEFT JOIN (SELECT debt_id, SUM(amount_money) AS money FROM debt_payments GROUP BY debt_id) pay ON pay.debt_id = d.id
		WHERE d.buyer_id = $1
		ORDER BY d.created_at DESC
		LIMIT 200`, id)
	if err != nil {
		return nil, err
	}
	payments, err := r.query(ctx, `
		SELECT dp.id, dp.debt_id, dp.payment_date, dp.amount_money::float8 AS amount_money, dp.payment_method
		FROM debt_payments dp JOIN debts d ON d.id = dp.debt_id
		WHERE d.buyer_id = $1
		ORDER BY dp.payment_date DESC
		LIMIT 200`, id)
	if err != nil {
		return nil, err
	}
	return Row{"client": client[0], "sales": sales, "debts": debts, "payments": payments}, nil
}

func (r *LedgerRepo) Alerts(ctx context.Context) ([]Row, error) {
	return r.query(ctx, `
		SELECT a.id, a.product_id, p.name AS product_name,
		       COALESCE(p.name_ru, p.name) AS name_ru, COALESCE(p.name_uz, p.name) AS name_uz, COALESCE(p.name_tg, p.name) AS name_tg,
		       p.sku, p.conversion_factor::float8 AS conversion_factor,
		       a.stock_ton::float8 AS stock_ton, a.min_ton::float8 AS min_ton, a.created_at, a.seen_at
		FROM stock_alerts a JOIN products p ON p.id = a.product_id
		WHERE a.resolved_at IS NULL
		ORDER BY a.seen_at NULLS FIRST, a.created_at DESC`)
}

func (r *LedgerRepo) SeeAlert(ctx context.Context, id int64) error {
	_, err := r.pool.Exec(ctx, `UPDATE stock_alerts SET seen_at = now() WHERE id = $1 AND seen_at IS NULL`, id)
	return err
}

// ClaimAlerts marks fresh alerts as notified and returns them, so each one is pushed once.
func (r *LedgerRepo) ClaimAlerts(ctx context.Context) ([]Row, error) {
	return r.query(ctx, `
		UPDATE stock_alerts a SET notified_at = now()
		FROM products p
		WHERE p.id = a.product_id AND a.resolved_at IS NULL AND a.notified_at IS NULL
		RETURNING a.id, p.name AS product_name, p.conversion_factor::float8 AS conversion_factor,
		          a.stock_ton::float8 AS stock_ton, a.min_ton::float8 AS min_ton`)
}

func (r *LedgerRepo) GetSetting(ctx context.Context, key, fallback string) (string, error) {
	var value string
	err := r.pool.QueryRow(ctx, `SELECT value FROM app_settings WHERE key = $1`, key).Scan(&value)
	if errors.Is(err, pgx.ErrNoRows) {
		return fallback, nil
	}
	if err != nil {
		return fallback, err
	}
	if strings.TrimSpace(value) == "" {
		return fallback, nil
	}
	return value, nil
}

func (r *LedgerRepo) SetSetting(ctx context.Context, key, value string) error {
	_, err := r.pool.Exec(ctx, `
		INSERT INTO app_settings (key, value, updated_at) VALUES ($1, $2, now())
		ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, key, value)
	return err
}

// ClaimDailyReport reserves today's send. Returns true only for the first caller of the day.
func (r *LedgerRepo) ClaimDailyReport(ctx context.Context, day, body string) (bool, error) {
	tag, err := r.pool.Exec(ctx, `
		INSERT INTO daily_report_sends (day, body) VALUES ($1::date, $2)
		ON CONFLICT (day) DO NOTHING`, day, body)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() > 0, nil
}

func (r *LedgerRepo) ClearDailyReport(ctx context.Context, day string) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM daily_report_sends WHERE day = $1::date`, day)
	return err
}

func (r *LedgerRepo) SaveOwnerNotice(ctx context.Context, noticeType, title, body string, payload map[string]string) (int64, error) {
	raw, err := jsonPayload(payload)
	if err != nil {
		return 0, err
	}
	var id int64
	err = r.pool.QueryRow(ctx, `
		INSERT INTO owner_notices (notice_type, title, body, payload)
		VALUES ($1, $2, $3, $4::jsonb)
		RETURNING id`, noticeType, title, body, raw).Scan(&id)
	return id, err
}

func (r *LedgerRepo) ListOwnerNotices(ctx context.Context, limit int) ([]Row, error) {
	if limit <= 0 || limit > 100 {
		limit = 30
	}
	return r.query(ctx, `
		SELECT id, notice_type, title, body, payload, created_at, seen_at
		FROM owner_notices
		ORDER BY created_at DESC
		LIMIT $1`, limit)
}

func (r *LedgerRepo) SeeOwnerNotice(ctx context.Context, id int64) error {
	_, err := r.pool.Exec(ctx, `UPDATE owner_notices SET seen_at = now() WHERE id = $1 AND seen_at IS NULL`, id)
	return err
}

func jsonPayload(payload map[string]string) (string, error) {
	if payload == nil {
		return "{}", nil
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}
	return string(raw), nil
}
