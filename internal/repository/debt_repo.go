package repository

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"warehouse/internal/models"
)

type DebtRepo struct{ pool *pgxpool.Pool }

func NewDebtRepo(pool *pgxpool.Pool) *DebtRepo { return &DebtRepo{pool: pool} }

func (r *DebtRepo) Create(ctx context.Context, d *models.Debt) error {
	query := `
		INSERT INTO debts (buyer_id, sale_id, amount_ton, amount_money, due_at, status, notes, created_by)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
		RETURNING id, amount_pcs, created_at, updated_at`
	return r.pool.QueryRow(ctx, query,
		d.BuyerID, d.SaleID, d.AmountTon, d.AmountMoney, d.DueAt, d.Status, d.Notes, d.CreatedBy,
	).Scan(&d.ID, &d.AmountPcs, &d.CreatedAt, &d.UpdatedAt)
}

func (r *DebtRepo) GetByID(ctx context.Context, id int64) (*models.Debt, error) {
	d := &models.Debt{}
	query := `SELECT id, buyer_id, sale_id, amount_ton, amount_pcs, amount_money,
		due_at, returned_at, status, notes, created_by, created_at, updated_at
		FROM debts WHERE id = $1`
	err := r.pool.QueryRow(ctx, query, id).Scan(
		&d.ID, &d.BuyerID, &d.SaleID, &d.AmountTon, &d.AmountPcs, &d.AmountMoney,
		&d.DueAt, &d.ReturnedAt, &d.Status, &d.Notes, &d.CreatedBy, &d.CreatedAt, &d.UpdatedAt,
	)
	if err == pgx.ErrNoRows {
		return nil, nil
	}
	return d, err
}

func (r *DebtRepo) List(ctx context.Context, page, pageSize int, status, search string) ([]*models.Debt, int64, error) {
	offset := (page - 1) * pageSize
	where := "WHERE 1=1"
	args := []interface{}{}
	if status != "" {
		where += " AND status = $1"
		args = append(args, status)
	}
	if search != "" {
		n := len(args) + 1
		where += fmt.Sprintf(` AND (
			COALESCE(notes, '') ILIKE $%d OR id::text ILIKE $%d
			OR EXISTS (
				SELECT 1 FROM counterparties c
				WHERE c.id = debts.buyer_id AND c.name ILIKE $%d
			)
		)`, n, n, n)
		args = append(args, "%"+search+"%")
	}

	countQuery := "SELECT COUNT(*) FROM debts " + where
	var total int64
	if err := r.pool.QueryRow(ctx, countQuery, args...).Scan(&total); err != nil {
		return nil, 0, err
	}

	query := fmt.Sprintf(`
		SELECT id, buyer_id, sale_id, amount_ton, amount_pcs, amount_money,
			due_at, returned_at, status, notes, created_by, created_at, updated_at
		FROM debts %s
		ORDER BY due_at ASC LIMIT $%d OFFSET $%d`, where, len(args)+1, len(args)+2)
	args = append(args, pageSize, offset)

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	var debts []*models.Debt
	for rows.Next() {
		d := &models.Debt{}
		if err := rows.Scan(
			&d.ID, &d.BuyerID, &d.SaleID, &d.AmountTon, &d.AmountPcs, &d.AmountMoney,
			&d.DueAt, &d.ReturnedAt, &d.Status, &d.Notes, &d.CreatedBy, &d.CreatedAt, &d.UpdatedAt,
		); err != nil {
			return nil, 0, err
		}
		debts = append(debts, d)
	}
	return debts, total, rows.Err()
}

func (r *DebtRepo) Update(ctx context.Context, d *models.Debt) error {
	query := `UPDATE debts SET buyer_id=$1, sale_id=$2, amount_ton=$3, amount_money=$4,
		due_at=$5, returned_at=$6, status=$7, notes=$8, updated_at=now() WHERE id=$9`
	_, err := r.pool.Exec(ctx, query,
		d.BuyerID, d.SaleID, d.AmountTon, d.AmountMoney,
		d.DueAt, d.ReturnedAt, d.Status, d.Notes, d.ID,
	)
	return err
}

func (r *DebtRepo) UpdateStatus(ctx context.Context, id int64, status string, returnedAt *time.Time) error {
	query := `UPDATE debts SET status=$1, returned_at=$2, updated_at=now() WHERE id=$3`
	_, err := r.pool.Exec(ctx, query, status, returnedAt, id)
	return err
}

func (r *DebtRepo) GetOverdue(ctx context.Context, limit int) ([]*models.DebtOverdue, error) {
	query := `
		SELECT d.id, c.name, COALESCE(c.phone, ''), d.amount_ton, d.amount_money, d.due_at,
			EXTRACT(DAY FROM (now() - d.due_at))::INT as days_overdue,
			COALESCE(s.doc_number, ''), COALESCE(s.doc_date, DATE '0001-01-01')
		FROM debts d
		JOIN counterparties c ON c.id = d.buyer_id
		LEFT JOIN sales s ON s.id = d.sale_id
		WHERE d.status IN ('open','partial','overdue') AND d.due_at <= now()
		ORDER BY d.due_at ASC
		LIMIT $1`
	rows, err := r.pool.Query(ctx, query, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var overdue []*models.DebtOverdue
	for rows.Next() {
		o := &models.DebtOverdue{}
		if err := rows.Scan(
			&o.ID, &o.BuyerName, &o.BuyerPhone, &o.AmountTon, &o.AmountMoney,
			&o.DueAt, &o.DaysOverdue, &o.SaleDocNumber, &o.SaleDate,
		); err != nil {
			return nil, err
		}
		overdue = append(overdue, o)
	}
	return overdue, rows.Err()
}

func (r *DebtRepo) GetDueSoon(ctx context.Context, within time.Duration, limit int) ([]*models.DebtOverdue, error) {
	query := `
		SELECT d.id, c.name, COALESCE(c.phone, ''), d.amount_ton, d.amount_money, d.due_at,
			EXTRACT(DAY FROM (now() - d.due_at))::INT as days_overdue,
			COALESCE(s.doc_number, ''), COALESCE(s.doc_date, DATE '0001-01-01')
		FROM debts d
		JOIN counterparties c ON c.id = d.buyer_id
		LEFT JOIN sales s ON s.id = d.sale_id
		WHERE d.status IN ('open','partial') AND d.due_at > now() AND d.due_at <= now() + $1
		ORDER BY d.due_at ASC
		LIMIT $2`
	rows, err := r.pool.Query(ctx, query, within, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var dueSoon []*models.DebtOverdue
	for rows.Next() {
		d := &models.DebtOverdue{}
		if err := rows.Scan(
			&d.ID, &d.BuyerName, &d.BuyerPhone, &d.AmountTon, &d.AmountMoney,
			&d.DueAt, &d.DaysOverdue, &d.SaleDocNumber, &d.SaleDate,
		); err != nil {
			return nil, err
		}
		dueSoon = append(dueSoon, d)
	}
	return dueSoon, rows.Err()
}

func (r *DebtRepo) GetByBuyer(ctx context.Context, buyerID int64) ([]*models.Debt, error) {
	query := `SELECT id, buyer_id, sale_id, amount_ton, amount_pcs, amount_money,
		due_at, returned_at, status, notes, created_by, created_at, updated_at
		FROM debts WHERE buyer_id = $1 ORDER BY due_at ASC`
	rows, err := r.pool.Query(ctx, query, buyerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var debts []*models.Debt
	for rows.Next() {
		d := &models.Debt{}
		if err := rows.Scan(
			&d.ID, &d.BuyerID, &d.SaleID, &d.AmountTon, &d.AmountPcs, &d.AmountMoney,
			&d.DueAt, &d.ReturnedAt, &d.Status, &d.Notes, &d.CreatedBy, &d.CreatedAt, &d.UpdatedAt,
		); err != nil {
			return nil, err
		}
		debts = append(debts, d)
	}
	return debts, rows.Err()
}

func (r *DebtRepo) Delete(ctx context.Context, id int64) error {
	tag, err := r.pool.Exec(ctx, `DELETE FROM debts WHERE id = $1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

// ClaimDue помечает долги, у которых срок возврата уже наступил и пуш ещё не уходил.
func (r *DebtRepo) ClaimDue(ctx context.Context, limit int) ([]*models.DebtOverdue, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	rows, err := tx.Query(ctx, `
		WITH due AS (
			SELECT d.id
			FROM debts d
			WHERE d.status IN ('open', 'partial', 'overdue')
			  AND d.due_at <= now()
			  AND d.reminded_at IS NULL
			  AND d.returned_at IS NULL
			ORDER BY d.due_at
			LIMIT $1
			FOR UPDATE OF d SKIP LOCKED
		),
		marked AS (
			UPDATE debts d
			SET status = 'overdue', reminded_at = now()
			FROM due
			WHERE d.id = due.id
			RETURNING d.id
		)
		SELECT d.id, c.name, COALESCE(c.phone, ''), d.amount_ton, d.amount_money, d.due_at,
			EXTRACT(DAY FROM (now() - d.due_at))::INT,
			COALESCE(s.doc_number, ''), COALESCE(s.doc_date, DATE '0001-01-01')
		FROM marked m
		JOIN debts d ON d.id = m.id
		JOIN counterparties c ON c.id = d.buyer_id
		LEFT JOIN sales s ON s.id = d.sale_id
		ORDER BY d.due_at`, limit)
	if err != nil {
		return nil, err
	}

	var due []*models.DebtOverdue
	for rows.Next() {
		o := &models.DebtOverdue{}
		if err := rows.Scan(
			&o.ID, &o.BuyerName, &o.BuyerPhone, &o.AmountTon, &o.AmountMoney,
			&o.DueAt, &o.DaysOverdue, &o.SaleDocNumber, &o.SaleDate,
		); err != nil {
			rows.Close()
			return nil, err
		}
		due = append(due, o)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return due, nil
}

func (r *DebtRepo) ClearReminder(ctx context.Context, id int64) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE debts SET reminded_at = NULL
		WHERE id = $1 AND returned_at IS NULL`, id)
	return err
}