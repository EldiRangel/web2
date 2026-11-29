-- ============================================================================
-- Migracion 008 - solicitudes de prestamo del portal del empleado
--
-- Un préstamo puede nacer como PENDIENTE, esperando la decision de nomina.
-- Al aprobarlo pasa a ACTIVO y se generan sus cuotas; al rechazarse pasa a
-- CANCELADO. No se editan migraciones ya aplicadas.
-- ============================================================================

BEGIN;

ALTER TABLE employee_loans
    DROP CONSTRAINT IF EXISTS employee_loans_status_check;

ALTER TABLE employee_loans
    ADD CONSTRAINT employee_loans_status_check
    CHECK (status IN ('PENDIENTE', 'ACTIVO', 'PAGADO', 'CANCELADO'));

ALTER TABLE employee_loans
    ADD COLUMN IF NOT EXISTS requested_installments INTEGER,
    ADD COLUMN IF NOT EXISTS request_note TEXT,
    ADD COLUMN IF NOT EXISTS decision_note TEXT,
    ADD COLUMN IF NOT EXISTS approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'employee_loans_requested_installments_check'
    ) THEN
        ALTER TABLE employee_loans
            ADD CONSTRAINT employee_loans_requested_installments_check
            CHECK (requested_installments IS NULL OR requested_installments > 0);
    END IF;
END $$;

COMMIT;
