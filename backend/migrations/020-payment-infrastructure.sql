-- Schema qualification is required by PG17 restricted maintenance search_path.
-- Non-destructive: original world_records payloads and the prior 19 migrations
-- are untouched. All new projections are bounded and immutable index inputs.
CREATE FUNCTION public.pvp_payment_integer(value text, fallback bigint DEFAULT 0)
RETURNS bigint LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
BEGIN
 IF value IS NULL OR value !~ '^[0-9]{1,16}$' THEN RETURN fallback; END IF;
 IF value::numeric > 9007199254740991 THEN RETURN fallback; END IF;
 RETURN value::bigint;
END $$;

-- Preserve JavaScript's historical settled-proof truthiness even for malformed
-- legacy timestamps. Invalid evidence must never restore first-deposit bonus.
CREATE FUNCTION public.pvp_payment_truthy(value jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT coalesce(value NOT IN ('null'::jsonb,'false'::jsonb,'0'::jsonb,'""'::jsonb),false)
$$;

CREATE FUNCTION public.pvp_payment_active_until(data jsonb)
RETURNS bigint LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
DECLARE maximum constant bigint := 9007199254740991; paid text; attempt jsonb; expiry bigint;
BEGIN
 IF data->>'recordType'='coinremitterBinding' THEN RETURN 0; END IF;
 IF public.pvp_payment_integer(data->>'creditedAt')>0 OR public.pvp_payment_integer(data->>'testCreditedAt')>0 THEN RETURN 0; END IF;
 IF data->>'status' IN ('credited','test_credited') THEN RETURN maximum; END IF;
 IF data->>'status' IN ('creating','creation_unknown') THEN RETURN maximum; END IF;
 paid := data#>>'{observation,money,paid}';
 IF data#>'{observation,money,paid}'='null'::jsonb THEN RETURN maximum; END IF;
 IF paid IS NOT NULL THEN
  IF length(paid)>100 OR paid !~ '^[0-9]+(\.[0-9]+)?$' THEN RETURN maximum; END IF;
  IF paid::numeric>0 THEN RETURN maximum; END IF;
 END IF;
 IF data ? 'attempts' AND data->'attempts'<>'null'::jsonb AND jsonb_typeof(data->'attempts')<>'object' THEN RETURN maximum; END IF;
 IF jsonb_typeof(data->'attempts')='object' THEN
  FOR attempt IN SELECT value FROM jsonb_each(data->'attempts') LOOP
   paid:=attempt->>'actuallyPaid';
   IF paid IS NULL OR length(paid)>100 OR paid !~ '^[0-9]+(\.[0-9]+)?$' THEN RETURN maximum; END IF;
   IF paid::numeric>0 THEN RETURN maximum; END IF;
  END LOOP;
 END IF;
 IF data#>>'{observation,status}' IN ('Expired','Cancelled') OR data->>'status' IN ('expired','failed','cancelled','sandbox_finished','creation_rejected') THEN RETURN 0; END IF;
 IF data#>>'{observation,status}' IN ('Paid','Under Paid','Over Paid') THEN RETURN maximum; END IF;
 expiry:=public.pvp_payment_integer(data->>'compatibilityExpiresAt');
 IF expiry>0 THEN RETURN expiry; END IF;
 expiry:=public.pvp_payment_integer(data->>'createdAt');
 IF expiry=0 OR expiry>maximum-(CASE WHEN data->>'provider'='coinremitter' THEN 1800000 ELSE 86400000 END) THEN RETURN maximum; END IF;
 RETURN expiry+CASE WHEN data->>'provider'='coinremitter' THEN 1800000 ELSE 86400000 END;
END $$;

CREATE FUNCTION public.pvp_payment_due_at(data jsonb)
RETURNS bigint LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
DECLARE dirty boolean;
BEGIN
 IF data->>'provider'<>'coinremitter' OR data->>'recordType'<>'coinremitterOrder' OR data->>'invoice' IS NULL THEN RETURN 9007199254740991; END IF;
 IF data#>>'{reconciliation,halted}'='true' THEN RETURN 9007199254740991; END IF;
 dirty:=public.pvp_payment_integer(data->>'generation')>public.pvp_payment_integer(data#>>'{reconciliation,checkedGeneration}',-1);
 IF NOT dirty AND (public.pvp_payment_integer(data->>'creditedAt')>0 OR public.pvp_payment_active_until(data)=0) THEN RETURN 9007199254740991; END IF;
 RETURN public.pvp_payment_integer(data#>>'{reconciliation,nextAt}',public.pvp_payment_integer(data->>'createdAt'));
END $$;

CREATE FUNCTION public.pvp_payment_priority(data jsonb)
RETURNS integer LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT CASE
 WHEN public.pvp_payment_integer(data->>'generation')>0 AND public.pvp_payment_integer(data->>'generation')>public.pvp_payment_integer(data#>>'{reconciliation,checkedGeneration}',-1) THEN 0
 WHEN data#>'{observation,issues}' ? 'awaiting_independent_paid_recheck' THEN 1
 WHEN public.pvp_payment_active_until(data)=9007199254740991 THEN 2
 ELSE 3 END
$$;

CREATE INDEX payment_active_idx ON world_records(world_id,public.pvp_payment_active_until(data)) WHERE kind='paymentOrders';
CREATE INDEX payment_player_active_idx ON world_records(world_id,(data->>'player'),public.pvp_payment_active_until(data)) WHERE kind='paymentOrders';
CREATE INDEX payment_player_history_idx ON world_records(world_id,(data->>'player'),(coalesce(data->>'provider','nowpayments')),public.pvp_payment_integer(data->>'createdAt') DESC,id) WHERE kind='paymentOrders';
CREATE INDEX payment_player_recent_idx ON world_records(world_id,(data->>'player'),public.pvp_payment_integer(data->>'createdAt') DESC) WHERE kind='paymentOrders';
CREATE INDEX payment_due_idx ON world_records(world_id,public.pvp_payment_priority(data),public.pvp_payment_due_at(data),id) WHERE kind='paymentOrders';
CREATE INDEX payment_recent_idx ON world_records(world_id,(coalesce(data->>'provider','nowpayments')),public.pvp_payment_integer(data->>'createdAt') DESC,id) WHERE kind='paymentOrders';
CREATE UNIQUE INDEX payment_request_identity_idx ON world_records(world_id,(coalesce(data->>'provider','nowpayments')),(data->>'player'),(data->>'requestId'))
 WHERE kind='paymentOrders' AND data ? 'player' AND data ? 'requestId';
CREATE UNIQUE INDEX payment_coin_invoice_idx ON world_records(world_id,(data->>'wallet'),(data->>'invoice'))
 WHERE kind='paymentOrders' AND data->>'provider'='coinremitter' AND data->>'recordType'='coinremitterOrder' AND data ? 'invoice';
CREATE UNIQUE INDEX payment_coin_provider_idx ON world_records(world_id,(data->>'wallet'),(data->>'providerId'))
 WHERE kind='paymentOrders' AND data->>'provider'='coinremitter' AND data->>'recordType'='coinremitterOrder' AND data ? 'providerId';
CREATE INDEX payment_coin_lookup_idx ON world_records(world_id,(data->>'providerId'),(data->>'invoice'))
 WHERE kind='paymentOrders' AND data->>'provider'='coinremitter';
CREATE INDEX payment_prior_paid_idx ON world_records(world_id,(data->>'player'))
 WHERE kind='paymentOrders' AND data->>'mode'='live' AND public.pvp_payment_truthy(data->'creditedAt');

CREATE FUNCTION public.pvp_payment_review(data jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT EXISTS(SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(data->'reviews')='object' THEN data->'reviews' ELSE '{}'::jsonb END) r
  WHERE ((r.value->>'code' IN ('late_or_unqualified_expiry','recovery_after_expiry') AND public.pvp_payment_integer(data->>'creditedAt')=0)
   OR (coalesce(r.value->>'code','')<>'observation' AND coalesce(r.value->>'state','')<>'reviewed')))
$$;

-- A payment ID nested in legacy attempt maps cannot be protected by a UNIQUE
-- JSONB/GIN expression index. This small association table holds no balances.
CREATE TABLE payment_bindings (
 world_id text NOT NULL,provider text NOT NULL,mode text NOT NULL,
 payment_id text NOT NULL,order_id text NOT NULL,kind text NOT NULL DEFAULT 'paymentOrders' CHECK(kind='paymentOrders'),
 PRIMARY KEY(world_id,provider,mode,payment_id),
 FOREIGN KEY(world_id,kind,order_id) REFERENCES world_records(world_id,kind,id)
);
INSERT INTO payment_bindings(world_id,provider,mode,payment_id,order_id)
 SELECT world_id,'nowpayments',coalesce(data->>'mode',''),data->>'paymentId',id FROM world_records
 WHERE kind='paymentOrders' AND coalesce(data->>'provider','nowpayments')='nowpayments' AND data->>'paymentId' IS NOT NULL
 UNION
 SELECT r.world_id,'nowpayments',coalesce(r.data->>'mode',''),attempt.key,r.id FROM world_records r
 CROSS JOIN LATERAL jsonb_object_keys(CASE WHEN jsonb_typeof(r.data->'attempts')='object' THEN r.data->'attempts' ELSE '{}'::jsonb END) AS attempt(key)
 WHERE r.kind='paymentOrders' AND coalesce(r.data->>'provider','nowpayments')='nowpayments';

-- Match unpaidArchiveAt, including attempt creation and notification activity.
-- Unknown/malformed evidence stays eligible rather than being treated as unpaid.
CREATE FUNCTION public.pvp_legacy_archive_at(data jsonb)
RETURNS bigint LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
DECLARE maximum constant bigint:=9007199254740991; last_at bigint; id text; a jsonb; e jsonb; paid text;
BEGIN
 IF public.pvp_payment_truthy(data->'creditedAt') OR data->>'status' IS DISTINCT FROM 'waiting' THEN RETURN maximum; END IF;
 last_at:=public.pvp_payment_integer(data->>'createdAt',maximum);
 IF jsonb_typeof(data->'checks') IS DISTINCT FROM 'array' OR (data ? 'events' AND jsonb_typeof(data->'events')<>'array') THEN RETURN maximum; END IF;
 FOR id IN SELECT value FROM jsonb_array_elements_text(data->'checks') LOOP
  a:=data->'attempts'->id;paid:=a->>'actuallyPaid';
  IF a IS NULL OR coalesce(a->>'status','') NOT IN ('waiting','expired','failed') OR paid IS NULL OR length(paid)>100 OR paid !~ '^[0-9]+(\.[0-9]+)?$' THEN RETURN maximum; END IF;
  IF paid::numeric<>0 THEN RETURN maximum; END IF;
  last_at:=greatest(last_at,public.pvp_payment_integer(a->>'createdAt'));
  FOR e IN SELECT value FROM jsonb_array_elements(coalesce(data->'events','[]'::jsonb)) WHERE value->>'paymentId'=id LOOP
   IF public.pvp_payment_integer(e->>'at')>public.pvp_payment_integer(a->>'checkedAt') THEN RETURN maximum; END IF;
  END LOOP;
  SELECT value INTO e FROM jsonb_array_elements(coalesce(data->'events','[]'::jsonb)) WHERE value->>'paymentId'=id LIMIT 1;
  last_at:=greatest(last_at,public.pvp_payment_integer(e->>'at'));
 END LOOP;
 RETURN CASE WHEN last_at>maximum-86400000 THEN maximum ELSE last_at+86400000 END;
END $$;

CREATE FUNCTION public.pvp_legacy_due_at(data jsonb)
RETURNS bigint LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
DECLARE id text;r jsonb;a jsonb;dirty boolean;next_at bigint;answer bigint:=9007199254740991;
BEGIN
 IF coalesce(data->>'provider','nowpayments')<>'nowpayments' OR data->>'invoiceId' IS NULL THEN RETURN answer; END IF;
 FOR id IN SELECT value FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(data->'checks')='array' THEN data->'checks' ELSE '[]'::jsonb END) LOOP
  r:=data->'reconciliation'->id;a:=data->'attempts'->id;
  IF r->>'halted'='true' THEN CONTINUE; END IF;
  dirty:=public.pvp_payment_integer(data->'notificationVersions'->>id)>public.pvp_payment_integer(r->>'checkedGeneration',-1);
  IF NOT dirty THEN
   IF public.pvp_payment_truthy(data->'creditedAt') OR a->>'status' IN ('failed','expired','refunded','partially_refunded') THEN CONTINUE; END IF;
   IF public.pvp_payment_integer(r->>'nextAt')>=public.pvp_legacy_archive_at(data) THEN CONTINUE; END IF;
  END IF;
  next_at:=public.pvp_payment_integer(r->>'nextAt');answer:=least(answer,next_at);
 END LOOP;
 RETURN answer;
END $$;
CREATE FUNCTION public.pvp_legacy_should_check(data jsonb, at_time bigint)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT EXISTS(SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(data->'checks')='array' THEN data->'checks' ELSE '[]'::jsonb END) ids(id)
 WHERE data->>'invoiceId' IS NOT NULL
 AND coalesce(data->'reconciliation'->id->>'halted','false')<>'true'
 AND public.pvp_payment_integer(data->'reconciliation'->id->>'nextAt')<=at_time
 AND (public.pvp_payment_integer(data->'notificationVersions'->>id)>public.pvp_payment_integer(data->'reconciliation'->id->>'checkedGeneration',-1)
 OR (NOT public.pvp_payment_truthy(data->'creditedAt') AND
 (data->'attempts'->id IS NULL OR (coalesce(data->'attempts'->id->>'status','') NOT IN ('failed','expired','refunded','partially_refunded') AND public.pvp_legacy_archive_at(data)>at_time)))))
$$;
CREATE INDEX payment_legacy_due_idx ON world_records(world_id,(coalesce(data->>'mode','')),public.pvp_legacy_due_at(data),id) WHERE kind='paymentOrders';

CREATE FUNCTION public.pvp_payment_needs_attention(data jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT public.pvp_payment_review(data) OR EXISTS(SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(data->'reconciliation')='object' THEN data->'reconciliation' ELSE '{}'::jsonb END) r WHERE r.value->>'halted'='true')
 OR (NOT public.pvp_payment_truthy(data->'creditedAt') AND coalesce(data->>'recordType','')<>'coinremitterBinding' AND coalesce(data->>'status','') NOT IN ('expired','failed','cancelled','creation_rejected','refunded','sandbox_finished'))
$$;
CREATE INDEX payment_player_attention_idx ON world_records(world_id,(data->>'player'),(coalesce(data->>'provider','nowpayments')),public.pvp_payment_integer(data->>'createdAt') DESC,id)
 WHERE kind='paymentOrders' AND public.pvp_payment_needs_attention(data);
CREATE INDEX payment_operator_attention_idx ON world_records(world_id,(coalesce(data->>'provider','nowpayments')),public.pvp_payment_integer(data->>'createdAt') DESC,id)
 WHERE kind='paymentOrders' AND public.pvp_payment_needs_attention(data);
