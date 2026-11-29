-- ============================================================================
-- 004_empleados_crear.sql
-- Registro de personal desde el panel, con permisos admin/editor.
-- Idempotente: no elimina ni sobrescribe permisos existentes.
-- ============================================================================

BEGIN;

INSERT INTO method (id, class_id, name, description, active)
VALUES (47, 1, 'crear', 'Registrar un nuevo empleado y su salario inicial', TRUE)
ON CONFLICT (id) DO NOTHING;

-- Administrador y editor pueden crear empleados; lector no.
INSERT INTO permission_method (subsystem_id, class_id, method_id, profile_id, allowed)
VALUES
    (1, 1, 47, 1, TRUE),
    (1, 1, 47, 2, TRUE),
    (1, 1, 47, 3, FALSE)
ON CONFLICT (subsystem_id, class_id, method_id, profile_id) DO NOTHING;

-- El id 47 se inserto explicitamente: la secuencia debe quedar alineada para
-- que el siguiente metodo no choque con ese id.
SELECT setval(
    pg_get_serial_sequence('method', 'id'),
    GREATEST((SELECT COALESCE(MAX(id), 1) FROM method), 1),
    true
);

COMMIT;
