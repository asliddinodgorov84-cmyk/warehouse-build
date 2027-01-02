-- Receipt sale price, loader pay on a sale, and the loader rate.
-- Runs on every start. Nothing is dropped.

ALTER TABLE receipts ADD COLUMN IF NOT EXISTS sale_price_bag NUMERIC(14,2);
ALTER TABLE receipts ADD COLUMN IF NOT EXISTS batch_key TEXT;

ALTER TABLE sales ADD COLUMN IF NOT EXISTS loader_id BIGINT REFERENCES loaders(id);
ALTER TABLE sales ADD COLUMN IF NOT EXISTS loader_name TEXT NOT NULL DEFAULT '';
ALTER TABLE sales ADD COLUMN IF NOT EXISTS loader_bags NUMERIC(14,3) NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS loader_pay NUMERIC(14,2) NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_receipts_batch ON receipts (batch_key);
CREATE INDEX IF NOT EXISTS idx_sales_doc_date ON sales (doc_date);
