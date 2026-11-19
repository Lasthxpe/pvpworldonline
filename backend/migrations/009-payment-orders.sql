-- Operational reporting; fulfillment and wallet credit share the world transaction.
CREATE INDEX IF NOT EXISTS payment_orders_player_idx
 ON world_records(world_id,(data->>'player')) WHERE kind='paymentOrders';
CREATE VIEW payment_order_report AS
 SELECT world_id,id AS order_id,data->>'player' AS character_id,
 data->>'mode' AS mode,(data->>'cents')::bigint AS amount_usd_cents,
 data->>'invoiceId' AS provider_invoice_id,data->>'paymentId' AS provider_payment_id,
 data->>'status' AS status,
 to_timestamp((data->>'createdAt')::double precision/1000) AS created_at,
 to_timestamp((data->>'creditedAt')::double precision/1000) AS credited_at
 FROM world_records WHERE kind='paymentOrders';
