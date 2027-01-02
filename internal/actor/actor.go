package actor

import "context"

type ctxKey int

const (
	userKey ctxKey = iota
	roleKey
	reasonKey
	ipKey
	uaKey
)

func With(ctx context.Context, userID int64, reason, ip, ua string) context.Context {
	return WithRole(ctx, userID, "", reason, ip, ua)
}

func WithRole(ctx context.Context, userID int64, role, reason, ip, ua string) context.Context {
	ctx = context.WithValue(ctx, userKey, userID)
	ctx = context.WithValue(ctx, roleKey, role)
	ctx = context.WithValue(ctx, reasonKey, reason)
	ctx = context.WithValue(ctx, ipKey, ip)
	ctx = context.WithValue(ctx, uaKey, ua)
	return ctx
}

func Role(ctx context.Context) string {
	s, _ := ctx.Value(roleKey).(string)
	return s
}

func UserID(ctx context.Context) (int64, bool) {
	id, ok := ctx.Value(userKey).(int64)
	return id, ok && id > 0
}

func Reason(ctx context.Context) string {
	s, _ := ctx.Value(reasonKey).(string)
	return s
}

func IP(ctx context.Context) string {
	s, _ := ctx.Value(ipKey).(string)
	return s
}

func UserAgent(ctx context.Context) string {
	s, _ := ctx.Value(uaKey).(string)
	return s
}
