-- ============================================================================
-- Migracion 009 - retira la recuperacion de contrasena
--
-- La recuperacion de contrasena fue eliminada del sistema. Esta migracion
-- limpia la tabla de tokens y las columnas auxiliares que quedaron en users.
-- No se editan migraciones ya aplicadas.
-- ============================================================================

BEGIN;

DROP TABLE IF EXISTS password_recovery;

ALTER TABLE users
    DROP COLUMN IF EXISTS password_reset_token,
    DROP COLUMN IF EXISTS password_reset_expires;

COMMIT;
