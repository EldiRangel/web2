-- ============================================================================
-- Migracion 006 - integridad de datos
--
-- Corrige problemas detectados en bases ya migradas:
--   * secuencia de `method` desalineada tras insertar el id 47 a mano;
--   * columnas legacy duplicadas en employees;
--   * regex del periodo SEMANAL incoherente con el codigo del periodo;
--   * duplicados y dos porcentajes distintos para APORTE_PATRONAL_SSO.
--
-- Idempotente: se puede ejecutar varias veces.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Secuencia de method
-- ----------------------------------------------------------------------------
SELECT setval(
    pg_get_serial_sequence('method', 'id'),
    GREATEST((SELECT COALESCE(MAX(id), 1) FROM method), 1),
    true
);

-- ----------------------------------------------------------------------------
-- 2. Columnas legacy de employees
--    Las columnas canonicas son hire_date, payment_type y monthly_hours.
--    fecha_cese se conserva porque el registro de despidos la actualiza.
-- ----------------------------------------------------------------------------
ALTER TABLE employees
    DROP COLUMN IF EXISTS fecha_ingreso,
    DROP COLUMN IF EXISTS tipo_pago,
    DROP COLUMN IF EXISTS horas_mensuales;

UPDATE employees
   SET fecha_cese = termination_date
 WHERE fecha_cese IS NULL
   AND termination_date IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. Codigos de periodo: YYYY-MM, YYYY-MM-Qn y YYYY-MM-Wnn
-- ----------------------------------------------------------------------------
ALTER TABLE pay_periods DROP CONSTRAINT IF EXISTS pay_periods_code_check;
ALTER TABLE pay_periods DROP CONSTRAINT IF EXISTS pay_periods_type_check;
ALTER TABLE pay_periods DROP CONSTRAINT IF EXISTS pay_periods_type_code_check;

ALTER TABLE pay_periods
    ADD CONSTRAINT pay_periods_code_check
    CHECK (code ~ '^[0-9]{4}-(0[1-9]|1[0-2])(-Q[1-2]|-W(0[1-9]|[1-4][0-9]|5[0-3]))?$');

ALTER TABLE pay_periods
    ADD CONSTRAINT pay_periods_type_check
    CHECK (period_type IN ('MENSUAL', 'QUINCENAL', 'SEMANAL'));

ALTER TABLE pay_periods
    ADD CONSTRAINT pay_periods_type_code_check
    CHECK (
        (period_type = 'MENSUAL' AND code ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
        OR (period_type = 'QUINCENAL' AND code ~ '^[0-9]{4}-(0[1-9]|1[0-2])-Q[1-2]$')
        OR (period_type = 'SEMANAL'
            AND code ~ '^[0-9]{4}-(0[1-9]|1[0-2])-W(0[1-9]|[1-4][0-9]|5[0-3])$')
    );

-- ----------------------------------------------------------------------------
-- 4. Aportes de ley: un solo registro por concepto/nombre y un solo porcentaje
--    0.09 + 0.04 + 0.02 + 0.01 + 0.005 + 0.0025 + 0.005 = 0.1725
-- ----------------------------------------------------------------------------
DELETE FROM tipo_aporte_ley a
 USING tipo_aporte_ley b
 WHERE a.id < b.id
   AND a.concepto_id = b.concepto_id
   AND a.nombre = b.nombre;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'tipo_aporte_ley_concepto_nombre_key'
    ) THEN
        ALTER TABLE tipo_aporte_ley
            ADD CONSTRAINT tipo_aporte_ley_concepto_nombre_key
            UNIQUE (concepto_id, nombre);
    END IF;
END $$;

UPDATE concepto
   SET porcentaje = 0.1725
 WHERE codigo = 'APORTE_PATRONAL_SSO'
   AND (porcentaje IS NULL OR porcentaje <> 0.1725);

UPDATE tipo_aporte_ley
   SET porcentaje = 0.1725
 WHERE concepto_id IN (SELECT id FROM concepto WHERE codigo = 'APORTE_PATRONAL_SSO')
   AND (porcentaje IS NULL OR porcentaje <> 0.1725);

COMMIT;
