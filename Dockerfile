# Boss web (Vite) — same origin as API when STATIC_DIR is used
FROM node:20-alpine AS web
WORKDIR /web
COPY web-boss/package.json web-boss/package-lock.json ./
RUN npm ci
COPY web-boss/ ./
# Empty VITE_API_URL → browser calls /api/v1 on the same host
ENV VITE_API_URL=
RUN npm run build

# Go API
FROM golang:1.23-alpine AS builder
WORKDIR /app
RUN apk add --no-cache git
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -a -installsuffix cgo -o warehouse-server ./cmd/server

FROM alpine:3.20
WORKDIR /app
RUN apk add --no-cache ca-certificates tzdata python3 py3-pip lame \
 && pip install --no-cache-dir --break-system-packages edge-tts==7.4.2
COPY --from=builder /app/warehouse-server .
COPY --from=web /web/dist /app/static
COPY warehouse_schema.sql /app/warehouse_schema.sql
ENV STATIC_DIR=/app/static
RUN adduser -D -g '' appuser && chown -R appuser:appuser /app
USER appuser
# Render sets PORT; local/docker often uses 8080
EXPOSE 8080
ENTRYPOINT ["./warehouse-server"]
