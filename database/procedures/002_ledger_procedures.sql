-- Controlled Double-Entry Ledger Posting & Balance Reconstruction Procedures
-- Enforces cross-row Debit == Credit per currency, ordered row locks, and non-negative invariants.

CREATE OR REPLACE FUNCTION post_ledger_transaction(
  p_merchant_id UUID,
  p_posting_ref TEXT,
  p_idempotency_key TEXT,
  p_reference TEXT,
  p_description TEXT,
  p_currency TEXT,
  p_entries JSONB,
  p_reverses_tx_id UUID DEFAULT NULL
) RETURNS UUID AS $$
DECLARE
  v_tx_id UUID;
  v_debit_total BIGINT := 0;
  v_credit_total BIGINT := 0;
  v_entry JSONB;
  v_acc_id UUID;
  v_dir TEXT;
  v_amt BIGINT;
  v_normal TEXT;
  v_disallow_neg BOOLEAN;
  v_curr_posted BIGINT;
  v_delta BIGINT;
  v_new_posted BIGINT;
  v_account_ids UUID[];
BEGIN
  -- 1. Check permanent posting_ref uniqueness (idempotent replay if already posted)
  SELECT id INTO v_tx_id
  FROM ledger_transactions
  WHERE merchant_id = p_merchant_id AND posting_ref = p_posting_ref;

  IF v_tx_id IS NOT NULL THEN
    RETURN v_tx_id;
  END IF;

  -- 2. Validate entry count & debit/credit balance per currency
  IF jsonb_array_length(p_entries) < 2 THEN
    RAISE EXCEPTION 'Ledger transaction must contain at least 2 journal entries';
  END IF;

  FOR v_entry IN SELECT * FROM jsonb_array_elements(p_entries) LOOP
    v_dir := v_entry->>'direction';
    v_amt := (v_entry->>'amountMinor')::BIGINT;
    IF v_amt <= 0 THEN
      RAISE EXCEPTION 'Journal entry amount must be strictly positive';
    END IF;
    IF v_dir = 'debit' THEN
      v_debit_total := v_debit_total + v_amt;
    ELSIF v_dir = 'credit' THEN
      v_credit_total := v_credit_total + v_amt;
    ELSE
      RAISE EXCEPTION 'Invalid journal direction: %', v_dir;
    END IF;
  END LOOP;

  IF v_debit_total <> v_credit_total OR v_debit_total = 0 THEN
    RAISE EXCEPTION 'Unbalanced ledger transaction: debits (%) <> credits (%)', v_debit_total, v_credit_total;
  END IF;

  -- 3. Collect distinct account IDs sorted deterministically to avoid deadlocks
  SELECT ARRAY_AGG(DISTINCT (e->>'accountId')::UUID ORDER BY (e->>'accountId')::UUID)
  INTO v_account_ids
  FROM jsonb_array_elements(p_entries) AS e;

  -- Lock accounts in ascending UUID order
  PERFORM 1
  FROM account_balances
  WHERE account_id = ANY(v_account_ids)
  ORDER BY account_id ASC
  FOR UPDATE;

  -- 4. Insert immutable transaction header
  INSERT INTO ledger_transactions (
    merchant_id, posting_ref, idempotency_key, reference, description, status, currency, reverses_transaction_id
  ) VALUES (
    p_merchant_id, p_posting_ref, p_idempotency_key, p_reference, p_description, 'posted', p_currency, p_reverses_tx_id
  ) RETURNING id INTO v_tx_id;

  -- 5. Insert journal entries and atomically update account_balances
  FOR v_entry IN SELECT * FROM jsonb_array_elements(p_entries) LOOP
    v_acc_id := (v_entry->>'accountId')::UUID;
    v_dir := v_entry->>'direction';
    v_amt := (v_entry->>'amountMinor')::BIGINT;

    SELECT a.normal_balance, a.disallow_negative, ab.posted_minor
    INTO v_normal, v_disallow_neg, v_curr_posted
    FROM accounts a
    JOIN account_balances ab ON ab.account_id = a.id
    WHERE a.id = v_acc_id AND a.merchant_id = p_merchant_id AND a.currency = p_currency;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Account % not found for merchant % currency %', v_acc_id, p_merchant_id, p_currency;
    END IF;

    IF v_normal = v_dir THEN
      v_delta := v_amt;
    ELSE
      v_delta := -v_amt;
    END IF;

    v_new_posted := v_curr_posted + v_delta;

    IF v_disallow_neg AND v_new_posted < 0 THEN
      RAISE EXCEPTION 'Insufficient balance invariant violated on account % (current %, delta %)', v_acc_id, v_curr_posted, v_delta;
    END IF;

    INSERT INTO journal_entries (
      transaction_id, merchant_id, account_id, direction, amount_minor, currency, reference
    ) VALUES (
      v_tx_id, p_merchant_id, v_acc_id, v_dir, v_amt, p_currency, p_reference
    );

    UPDATE account_balances
    SET posted_minor = v_new_posted, updated_at = NOW()
    WHERE account_id = v_acc_id;
  END LOOP;

  RETURN v_tx_id;
END;
$$ LANGUAGE plpgsql;

-- Balance reconstruction verifier & reconciler
CREATE OR REPLACE FUNCTION reconstruct_merchant_balances(p_merchant_id UUID)
RETURNS TABLE(account_id UUID, stored_minor BIGINT, reconstructed_minor BIGINT, matched BOOLEAN) AS $$
BEGIN
  RETURN QUERY
  SELECT
    a.id AS account_id,
    ab.posted_minor AS stored_minor,
    COALESCE(SUM(
      CASE
        WHEN je.direction = a.normal_balance THEN je.amount_minor
        ELSE -je.amount_minor
      END
    ), 0)::BIGINT AS reconstructed_minor,
    ab.posted_minor = COALESCE(SUM(
      CASE
        WHEN je.direction = a.normal_balance THEN je.amount_minor
        ELSE -je.amount_minor
      END
    ), 0)::BIGINT AS matched
  FROM accounts a
  JOIN account_balances ab ON ab.account_id = a.id
  LEFT JOIN journal_entries je ON je.account_id = a.id
  WHERE a.merchant_id = p_merchant_id
  GROUP BY a.id, ab.posted_minor;
END;
$$ LANGUAGE plpgsql;
