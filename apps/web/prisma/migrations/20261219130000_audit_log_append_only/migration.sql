-- The audit trail is append-only at the database boundary as well as in the
-- application service. A reviewed retention/archive migration may replace
-- this trigger explicitly; ordinary application credentials cannot mutate the
-- history or bypass the hash-chain verification contract.
CREATE OR REPLACE FUNCTION "dz23_reject_audit_log_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only; % is not permitted', TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER "AuditLog_append_only"
BEFORE UPDATE OR DELETE ON "AuditLog"
FOR EACH ROW
EXECUTE FUNCTION "dz23_reject_audit_log_mutation"();
