-- A stale imported account snapshot must not rewind rewarded referral history.
CREATE FUNCTION guard_referral_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE milestone record;
BEGIN
 IF NEW.data->>'id' IS DISTINCT FROM NEW.invitee_id OR
    NEW.data->>'referrerId' IS DISTINCT FROM NEW.referrer_id OR
    NEW.data->>'status' IS DISTINCT FROM NEW.status THEN
  RAISE EXCEPTION 'Referral identity does not match its normalized record' USING ERRCODE='23514';
 END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.referrer_id<>OLD.referrer_id OR NEW.invitee_id<>OLD.invitee_id OR NEW.created_at<>OLD.created_at THEN
   RAISE EXCEPTION 'Referral attribution is immutable' USING ERRCODE='23514';
  END IF;
  IF (NEW.data #>> '{stats,incomeMicros}')::numeric < (OLD.data #>> '{stats,incomeMicros}')::numeric OR
     (NEW.data #>> '{stats,commissionPaidCents}')::numeric < (OLD.data #>> '{stats,commissionPaidCents}')::numeric OR
     (NEW.data #>> '{stats,captures}')::numeric < (OLD.data #>> '{stats,captures}')::numeric OR
     (NEW.data #>> '{stats,activeMs}')::numeric < (OLD.data #>> '{stats,activeMs}')::numeric OR
     (NEW.data #>> '{stats,activeDays}')::numeric < (OLD.data #>> '{stats,activeDays}')::numeric THEN
   RAISE EXCEPTION 'Referral economic and qualification history cannot move backwards' USING ERRCODE='23514';
  END IF;
  FOR milestone IN SELECT key,value FROM jsonb_each(OLD.data->'milestones') LOOP
   IF milestone.value ? 'claimedAt' AND
      (NEW.data->'milestones'->milestone.key->'claimedAt') IS DISTINCT FROM (milestone.value->'claimedAt') THEN
    RAISE EXCEPTION 'Claimed referral rewards cannot be reset' USING ERRCODE='23514';
   END IF;
  END LOOP;
  IF OLD.data ? 'welcomeClaimedAt' AND NEW.data->'welcomeClaimedAt' IS DISTINCT FROM OLD.data->'welcomeClaimedAt' THEN
   RAISE EXCEPTION 'Claimed welcome reward cannot be reset' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER referral_history_integrity BEFORE INSERT OR UPDATE ON referral_links
FOR EACH ROW EXECUTE FUNCTION guard_referral_history();
