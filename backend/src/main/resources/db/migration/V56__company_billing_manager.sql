ALTER TABLE companies ADD COLUMN billing_assignment_required boolean NOT NULL DEFAULT false;
ALTER TABLE recruiter_profiles ADD COLUMN billing_manager boolean NOT NULL DEFAULT false;

CREATE FUNCTION clear_billing_manager_on_membership_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.company_id IS DISTINCT FROM OLD.company_id OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
        NEW.billing_manager := false;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER recruiter_clear_billing_manager
BEFORE UPDATE OF company_id, user_id ON recruiter_profiles
FOR EACH ROW EXECUTE FUNCTION clear_billing_manager_on_membership_change();
