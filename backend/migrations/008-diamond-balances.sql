CREATE VIEW diamond_wallet_balances AS
SELECT c.world_id, c.id AS character_id,
 COALESCE(sum(w.balance) FILTER (WHERE w.currency='diamonds'),0) AS purchased_cents,
 COALESCE(sum(w.balance) FILTER (WHERE w.currency='bonus_diamonds'),0) AS bonus_cents,
 COALESCE(sum(w.balance),0) AS non_withdrawable_cents,
 0::numeric AS withdrawable_cents, false AS withdrawal_allowed
FROM characters c LEFT JOIN wallets w ON w.world_id=c.world_id AND w.character_id=c.id AND w.currency IN ('diamonds','bonus_diamonds')
GROUP BY c.world_id,c.id;
