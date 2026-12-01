-- Aislamiento por negocio (D9). La API ejecuta cada petición como `app_api` dentro de una transacción
-- que fija app.org_id y app.user_id; estas políticas solo dejan ver y escribir filas de ese contexto.
-- Toda tabla nueva del esquema pos debe habilitar y forzar RLS: una prueba lo verifica.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_api') THEN
    CREATE ROLE app_api NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;

-- Quien corre las migraciones, y la API con la misma conexión, puede bajar a app_api con SET ROLE.
GRANT app_api TO CURRENT_USER;

GRANT USAGE ON SCHEMA pos TO app_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA pos TO app_api;
ALTER DEFAULT PRIVILEGES IN SCHEMA pos GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_api;

-- La bitácora solo se inserta y se lee.
REVOKE UPDATE, DELETE ON pos.audit_log FROM app_api;

-- Un usuario solo cambia su nombre y su correo; is_platform_admin nunca se toca desde la API.
REVOKE UPDATE ON pos.users FROM app_api;
GRANT UPDATE (email, full_name, updated_at) ON pos.users TO app_api;

-- Contexto de la transacción. Vacío equivale a NULL, y NULL no coincide con ninguna fila.
CREATE OR REPLACE FUNCTION pos.current_org_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.org_id', true), '')::uuid $$;

CREATE OR REPLACE FUNCTION pos.current_user_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;

GRANT EXECUTE ON FUNCTION pos.current_org_id(), pos.current_user_id() TO app_api;

-- Tablas del negocio: solo filas del negocio activo, para leer y para escribir.
ALTER TABLE pos.locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE pos.locations FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON pos.locations TO app_api
  USING (org_id = pos.current_org_id()) WITH CHECK (org_id = pos.current_org_id());

ALTER TABLE pos.registers ENABLE ROW LEVEL SECURITY;
ALTER TABLE pos.registers FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON pos.registers TO app_api
  USING (org_id = pos.current_org_id()) WITH CHECK (org_id = pos.current_org_id());

ALTER TABLE pos.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE pos.categories FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON pos.categories TO app_api
  USING (org_id = pos.current_org_id()) WITH CHECK (org_id = pos.current_org_id());

ALTER TABLE pos.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE pos.products FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON pos.products TO app_api
  USING (org_id = pos.current_org_id()) WITH CHECK (org_id = pos.current_org_id());

ALTER TABLE pos.variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE pos.variants FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON pos.variants TO app_api
  USING (org_id = pos.current_org_id()) WITH CHECK (org_id = pos.current_org_id());

ALTER TABLE pos.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE pos.audit_log FORCE ROW LEVEL SECURITY;
CREATE POLICY audit_read ON pos.audit_log FOR SELECT TO app_api
  USING (org_id = pos.current_org_id());
CREATE POLICY audit_insert ON pos.audit_log FOR INSERT TO app_api
  WITH CHECK (org_id = pos.current_org_id());

-- Negocios: el activo, más los del usuario, para que pueda elegir en cuál trabajar.
-- No hay política de DELETE: un negocio no se borra desde la API.
ALTER TABLE pos.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE pos.organizations FORCE ROW LEVEL SECURITY;
CREATE POLICY org_read ON pos.organizations FOR SELECT TO app_api
  USING (
    id = pos.current_org_id()
    OR id IN (SELECT m.org_id FROM pos.memberships m WHERE m.user_id = pos.current_user_id())
  );
CREATE POLICY org_insert ON pos.organizations FOR INSERT TO app_api
  WITH CHECK (id = pos.current_org_id());
CREATE POLICY org_update ON pos.organizations FOR UPDATE TO app_api
  USING (id = pos.current_org_id()) WITH CHECK (id = pos.current_org_id());

-- Membresías: las del negocio activo, más las propias del usuario.
ALTER TABLE pos.memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE pos.memberships FORCE ROW LEVEL SECURITY;
CREATE POLICY membership_read ON pos.memberships FOR SELECT TO app_api
  USING (org_id = pos.current_org_id() OR user_id = pos.current_user_id());
CREATE POLICY membership_insert ON pos.memberships FOR INSERT TO app_api
  WITH CHECK (org_id = pos.current_org_id());
CREATE POLICY membership_update ON pos.memberships FOR UPDATE TO app_api
  USING (org_id = pos.current_org_id()) WITH CHECK (org_id = pos.current_org_id());
CREATE POLICY membership_delete ON pos.memberships FOR DELETE TO app_api
  USING (org_id = pos.current_org_id());

-- Usuarios: el propio, y los miembros del negocio activo.
ALTER TABLE pos.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE pos.users FORCE ROW LEVEL SECURITY;
CREATE POLICY user_read ON pos.users FOR SELECT TO app_api
  USING (
    id = pos.current_user_id()
    OR id IN (SELECT m.user_id FROM pos.memberships m WHERE m.org_id = pos.current_org_id())
  );
CREATE POLICY user_insert ON pos.users FOR INSERT TO app_api
  WITH CHECK (id = pos.current_user_id() AND NOT is_platform_admin);
CREATE POLICY user_update ON pos.users FOR UPDATE TO app_api
  USING (id = pos.current_user_id()) WITH CHECK (id = pos.current_user_id());
