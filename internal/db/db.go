package db

import (
	"context"
	_ "embed"
	"fmt"
	"os"
	"strconv"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"warehouse/config"
	"warehouse/internal/actor"
)

//go:embed ensure_audit.sql
var ensureAuditSQL string

//go:embed ensure_ledger.sql
var ensureLedgerSQL string

//go:embed ensure_security.sql
var ensureSecuritySQL string

//go:embed ensure_brands.sql
var ensureBrandsSQL string

//go:embed ensure_ops.sql
var ensureOpsSQL string

func NewPool(ctx context.Context, cfg *config.DatabaseConfig) (*pgxpool.Pool, error) {
	poolConfig, err := pgxpool.ParseConfig(cfg.DSN())
	if err != nil {
		return nil, fmt.Errorf("parse config: %w", err)
	}

	poolConfig.MaxConns = int32(cfg.PoolSize)
	poolConfig.MinConns = int32(cfg.PoolSize / 4)
	poolConfig.BeforeAcquire = prepareActor
	poolConfig.AfterRelease = clearActor

	pool, err := pgxpool.NewWithConfig(ctx, poolConfig)
	if err != nil {
		return nil, fmt.Errorf("create pool: %w", err)
	}

	if err := pool.Ping(ctx); err != nil {
		return nil, fmt.Errorf("ping: %w", err)
	}
	if err := applySchemaIfEmpty(ctx, pool); err != nil {
		pool.Close()
		return nil, fmt.Errorf("base schema: %w", err)
	}
	if _, err := pool.Exec(ctx, ensureAuditSQL); err != nil {
		pool.Close()
		return nil, fmt.Errorf("audit schema: %w", err)
	}
	if _, err := pool.Exec(ctx, ensureLedgerSQL); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ledger schema: %w", err)
	}
	if _, err := pool.Exec(ctx, ensureSecuritySQL); err != nil {
		pool.Close()
		return nil, fmt.Errorf("security schema: %w", err)
	}
	if _, err := pool.Exec(ctx, ensureBrandsSQL); err != nil {
		pool.Close()
		return nil, fmt.Errorf("brand schema: %w", err)
	}
	if _, err := pool.Exec(ctx, ensureOpsSQL); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ops schema: %w", err)
	}

	return pool, nil
}

// applySchemaIfEmpty runs warehouse_schema.sql only when audit_log is missing,
// so a live database is never touched. The schema has no IF NOT EXISTS guards,
// hence the whole file runs in one transaction: either all of it or nothing.
func applySchemaIfEmpty(ctx context.Context, pool *pgxpool.Pool) error {
	var exists bool
	if err := pool.QueryRow(ctx, `SELECT to_regclass('public.audit_log') IS NOT NULL`).Scan(&exists); err != nil {
		return fmt.Errorf("check audit_log: %w", err)
	}
	if exists {
		return nil
	}

	path := os.Getenv("SCHEMA_PATH")
	if path == "" {
		path = "warehouse_schema.sql"
	}
	schema, err := os.ReadFile(path)
	if err != nil {
		return fmt.Errorf("audit_log is missing and schema file %q is unreadable: %w", path, err)
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	// Two instances starting at once must not both create the schema.
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(7316001)`); err != nil {
		return err
	}
	if err := tx.QueryRow(ctx, `SELECT to_regclass('public.audit_log') IS NOT NULL`).Scan(&exists); err != nil {
		return err
	}
	if exists {
		return nil
	}
	if _, err := tx.Exec(ctx, string(schema)); err != nil {
		return fmt.Errorf("apply %s: %w", path, err)
	}
	return tx.Commit(ctx)
}

func prepareActor(ctx context.Context, conn *pgx.Conn) bool {
	user := ""
	if id, ok := actor.UserID(ctx); ok {
		user = strconv.FormatInt(id, 10)
	}
	_, err := conn.Exec(ctx, `
		SELECT set_config('app.current_user_id', $1, false),
		       set_config('app.change_reason', $2, false),
		       set_config('app.client_ip', $3, false),
		       set_config('app.user_agent', $4, false)`,
		user, actor.Reason(ctx), actor.IP(ctx), actor.UserAgent(ctx))
	return err == nil
}

func clearActor(conn *pgx.Conn) bool {
	_, err := conn.Exec(context.Background(), `
		SELECT set_config('app.current_user_id', '', false),
		       set_config('app.change_reason', '', false),
		       set_config('app.client_ip', '', false),
		       set_config('app.user_agent', '', false)`)
	return err == nil
}
