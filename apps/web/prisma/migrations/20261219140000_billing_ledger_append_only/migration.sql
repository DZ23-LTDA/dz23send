-- Billing ledger entries are immutable financial facts. Corrections must be
-- compensating entries, never UPDATE/DELETE of an existing ledger row.
CREATE OR REPLACE FUNCTION "dz23_reject_billing_ledger_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'BillingLedgerEntry is append-only; % is not permitted', TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER "BillingLedgerEntry_append_only"
BEFORE UPDATE OR DELETE ON "BillingLedgerEntry"
FOR EACH ROW
EXECUTE FUNCTION "dz23_reject_billing_ledger_mutation"();
