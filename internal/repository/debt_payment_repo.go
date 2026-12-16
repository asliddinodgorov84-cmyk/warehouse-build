package repository

import (
	"context"
	"database/sql"

	"github.com/jackc/pgx/v5/pgxpool"
	"warehouse/internal/models"
)

type DebtPaymentRepo struct{ pool *pgxpool.Pool }

func NewDebtPaymentRepo(pool *pgxpool.Pool) *DebtPaymentRepo { return &DebtPaymentRepo{pool: pool} }

func (r *DebtPaymentRepo) Create(ctx context.Context, p *models.DebtPayment) error {
	query := `
		INSERT INTO debt_payments (debt_id, payment_date, amount_ton, amount_money, payment_method, notes, created_by)
		VALUES ($1,$2,$3,$4,$5,$6,$7)
		RETURNING id, created_at`
	return r.pool.QueryRow(ctx, query,
		p.DebtID, p.PaymentDate, p.AmountTon, p.AmountMoney, p.PaymentMethod, p.Notes, p.CreatedBy,
	).Scan(&p.ID, &p.CreatedAt)
}

func (r *DebtPaymentRepo) GetByID(ctx context.Context, id int64) (*models.DebtPayment, error) {
	p := &models.DebtPayment{}
	query := `SELECT id, debt_id, payment_date, amount_ton, amount_money, payment_method, notes, created_by, created_at
		FROM debt_payments WHERE id = $1`
	err := r.pool.QueryRow(ctx, query, id).Scan(
		&p.ID, &p.DebtID, &p.PaymentDate, &p.AmountTon, &p.AmountMoney,
		&p.PaymentMethod, &p.Notes, &p.CreatedBy, &p.CreatedAt,
	)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	return p, err
}

func (r *DebtPaymentRepo) ListByDebt(ctx context.Context, debtID int64) ([]*models.DebtPayment, error) {
	query := `SELECT id, debt_id, payment_date, amount_ton, amount_money, payment_method, notes, created_by, created_at
		FROM debt_payments WHERE debt_id = $1 ORDER BY payment_date DESC`
	rows, err := r.pool.Query(ctx, query, debtID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var payments []*models.DebtPayment
	for rows.Next() {
		p := &models.DebtPayment{}
		if err := rows.Scan(
			&p.ID, &p.DebtID, &p.PaymentDate, &p.AmountTon, &p.AmountMoney,
			&p.PaymentMethod, &p.Notes, &p.CreatedBy, &p.CreatedAt,
		); err != nil {
			return nil, err
		}
		payments = append(payments, p)
	}
	return payments, rows.Err()
}

func (r *DebtPaymentRepo) GetTotalPaid(ctx context.Context, debtID int64) (ton, money float64, err error) {
	query := `SELECT COALESCE(SUM(amount_ton),0), COALESCE(SUM(amount_money),0) FROM debt_payments WHERE debt_id = $1`
	err = r.pool.QueryRow(ctx, query, debtID).Scan(&ton, &money)
	return
}