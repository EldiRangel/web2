BEGIN;

-- Nueva operacion para corregir la ficha del empleado y asignar/cambiar su
-- salario base sin editar migraciones ya aplicadas.
INSERT INTO method (class_id, name, description)
SELECT c.id,
       'actualizar',
       'Actualiza la ficha del empleado y su salario base'
  FROM "class" c
 INNER JOIN subsystem s ON s.id = c.subsystem_id AND s.name = 'Nomina'
 WHERE c.name = 'Empleados'
ON CONFLICT (class_id, name) DO NOTHING;

-- admin y editor pueden corregir empleados; viewer y el portal del empleado
-- no reciben fila, por lo que la autorizacion por defecto los deniega.
INSERT INTO permission_method
    (subsystem_id, class_id, method_id, profile_id, allowed)
SELECT c.subsystem_id, c.id, m.id, p.id, TRUE
  FROM "class" c
 INNER JOIN subsystem s ON s.id = c.subsystem_id AND s.name = 'Nomina'
 INNER JOIN method m ON m.class_id = c.id AND m.name = 'actualizar'
 INNER JOIN profiles p ON p.name IN ('admin', 'editor')
 WHERE c.name = 'Empleados'
ON CONFLICT (subsystem_id, class_id, method_id, profile_id) DO NOTHING;

COMMIT;
