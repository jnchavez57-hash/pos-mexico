-- Solo el dueño administra el equipo. Antes, cualquier miembro del negocio activo (un cajero
-- incluido) podía agregar, cambiar o quitar membresías desde la base, y la única defensa era que la
-- API todavía no tiene esas rutas. Ahora la regla vive en la base, como el resto del aislamiento:
--   * insertar: el dueño del negocio activo; o, en un negocio sin miembros (al darlo de alta), solo
--     el propio usuario de la sesión y solo como dueño.
--   * cambiar o quitar: solo el dueño del negocio activo.
--
-- Revisar "¿es dueño?" exige leer memberships desde una política de memberships, lo que en Postgres
-- es recursión infinita. Se resuelve con dos funciones SECURITY DEFINER que corren como un rol
-- propio, sin login, sin BYPASSRLS, que solo puede leer memberships.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pos_membership_reader') THEN
    CREATE ROLE pos_membership_reader NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;

-- Quien corre las migraciones necesita poder asignarle funciones a ese rol.
GRANT pos_membership_reader TO CURRENT_USER;

GRANT USAGE ON SCHEMA pos TO pos_membership_reader;
GRANT SELECT ON pos.memberships TO pos_membership_reader;
GRANT EXECUTE ON FUNCTION pos.current_org_id(), pos.current_user_id() TO pos_membership_reader;

-- RLS está forzado en memberships: el rol lector necesita su propia política (solo lectura).
CREATE POLICY membership_reader ON pos.memberships FOR SELECT TO pos_membership_reader USING (true);

CREATE OR REPLACE FUNCTION pos.is_org_owner() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pos, pg_temp
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM pos.memberships m
      WHERE m.org_id = pos.current_org_id()
        AND m.user_id = pos.current_user_id()
        AND m.role = 'owner'
    )
  $$;

CREATE OR REPLACE FUNCTION pos.org_has_members() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pos, pg_temp
  AS $$
    SELECT EXISTS (SELECT 1 FROM pos.memberships m WHERE m.org_id = pos.current_org_id())
  $$;

-- Para ser dueño de una función, el rol necesita CREATE en el esquema; se le quita en seguida.
GRANT CREATE ON SCHEMA pos TO pos_membership_reader;
ALTER FUNCTION pos.is_org_owner() OWNER TO pos_membership_reader;
ALTER FUNCTION pos.org_has_members() OWNER TO pos_membership_reader;
REVOKE CREATE ON SCHEMA pos FROM pos_membership_reader;
REVOKE ALL ON FUNCTION pos.is_org_owner(), pos.org_has_members() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pos.is_org_owner(), pos.org_has_members() TO app_api;

DROP POLICY membership_insert ON pos.memberships;
DROP POLICY membership_update ON pos.memberships;
DROP POLICY membership_delete ON pos.memberships;

CREATE POLICY membership_insert ON pos.memberships FOR INSERT TO app_api
  WITH CHECK (
    org_id = pos.current_org_id()
    AND (
      pos.is_org_owner()
      OR (NOT pos.org_has_members() AND user_id = pos.current_user_id() AND role = 'owner')
    )
  );

CREATE POLICY membership_update ON pos.memberships FOR UPDATE TO app_api
  USING (org_id = pos.current_org_id() AND pos.is_org_owner())
  WITH CHECK (org_id = pos.current_org_id() AND pos.is_org_owner());

CREATE POLICY membership_delete ON pos.memberships FOR DELETE TO app_api
  USING (org_id = pos.current_org_id() AND pos.is_org_owner());
