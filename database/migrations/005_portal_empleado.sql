-- ============================================================================
-- 005_portal_empleado.sql
-- Perfil y usuario demo para el portal movil del empleado.
-- Idempotente: se puede ejecutar varias veces sin duplicar registros.
-- Credenciales demo: empleado@example.com / password123
-- ============================================================================

BEGIN;

INSERT INTO profiles (name, description, active)
VALUES ('empleado', 'Portal del empleado: consulta su propia informacion', TRUE)
ON CONFLICT (LOWER(name)) DO UPDATE
SET active = TRUE,
    description = EXCLUDED.description;

INSERT INTO users (name, email, password, person_id, active)
SELECT p.name,
       'empleado@example.com',
       '$2b$10$Oj5SGrfF5evcRmnQVnnOUugoecUq8bN.StDbtefFpCsK0oXrS2CSK',
       p.id,
       TRUE
FROM person p
INNER JOIN employees e ON e.person_id = p.id
WHERE e.employee_code = 'DEMO-002'
ON CONFLICT (email) DO UPDATE
SET name = EXCLUDED.name,
    password = EXCLUDED.password,
    person_id = EXCLUDED.person_id,
    active = TRUE;

INSERT INTO user_profiles (user_id, profile_id, active)
SELECT u.id, p.id, TRUE
FROM users u
CROSS JOIN profiles p
WHERE u.email = 'empleado@example.com'
  AND LOWER(p.name) = 'empleado'
ON CONFLICT (user_id, profile_id) DO UPDATE
SET active = TRUE;

COMMIT;
