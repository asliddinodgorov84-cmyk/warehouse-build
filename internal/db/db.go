package db

import (
	"context"
	_ "embed"
	"fmt"
	"strconv"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"warehouse/config"
	"warehouse/internal/actor"
)

//go:embed ensure_audit.sql
var ensureAuditSQL string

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
	if _, err := pool.Exec(ctx, ensureAuditSQL); err != nil {
		pool.Close()
		return nil, fmt.Errorf("audit schema: %w", err)
	}

	return pool, nil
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