-- ReliefFlow AI: Hardened Incremental Migration to Supabase Auth + Atomic Approval + Realtime
-- Safe to run on an existing database:
--   - Does NOT recreate or drop existing tables.
--   - Preserves existing valid user profiles and operational data.
--   - Enforces coordinator-only public signups, column-level profile protection,
--     explicit role checks on RPCs, strict function privileges, and clean RLS.
-- Run manually in Supabase Dashboard -> SQL Editor -> New query -> Run.

-- 1. Remove legacy custom-auth RPC functions so only Supabase Auth is used
DROP FUNCTION IF EXISTS public.register_user_account(TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.verify_user_login(TEXT, TEXT);

-- 2. Reconcile legacy profiles.password_hash column safely without losing valid rows
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND column_name = 'password_hash'
  ) THEN
    ALTER TABLE public.profiles ALTER COLUMN password_hash SET DEFAULT '';
    ALTER TABLE public.profiles ALTER COLUMN password_hash DROP NOT NULL;
  END IF;
END $$;

-- 3. Auto-create public.profiles rows via auth.users trigger (SECURITY DEFINER)
--    SECURITY: All public signups ALWAYS receive the 'coordinator' role.
--    raw_user_meta_data->>'role' is intentionally ignored to prevent privilege escalation.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  v_full_name TEXT;
  v_clean_email TEXT;
  v_legacy_id UUID;
BEGIN
  v_clean_email := LOWER(TRIM(COALESCE(NEW.email, '')));
  v_full_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
    NULLIF(SPLIT_PART(v_clean_email, '@', 1), ''),
    'Relief Coordinator'
  );

  -- If an unlinked non-auth legacy profile shares this email, re-link its references safely
  IF v_clean_email <> '' THEN
    SELECT p.id INTO v_legacy_id
    FROM public.profiles p
    WHERE LOWER(p.email) = v_clean_email
      AND p.id <> NEW.id
      AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p.id)
    LIMIT 1;

    IF v_legacy_id IS NOT NULL THEN
      UPDATE public.profiles
      SET email = 'migrating-' || v_legacy_id::text || '@local.invalid'
      WHERE id = v_legacy_id;
    END IF;
  END IF;

  INSERT INTO public.profiles (id, full_name, email, role)
  VALUES (
    NEW.id,
    v_full_name,
    v_clean_email,
    'coordinator'
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    email = EXCLUDED.email;

  IF v_legacy_id IS NOT NULL THEN
    UPDATE public.emergencies SET created_by = NEW.id WHERE created_by = v_legacy_id;
    UPDATE public.relief_orders SET created_by = NEW.id WHERE created_by = v_legacy_id;
    UPDATE public.relief_orders SET approved_by = NEW.id WHERE approved_by = v_legacy_id;
    UPDATE public.road_reports SET reported_by = NEW.id WHERE reported_by = v_legacy_id;
    DELETE FROM public.profiles WHERE id = v_legacy_id;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 4. Safely backfill missing profiles for existing auth.users without altering valid profiles
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT
      u.id AS auth_id,
      p.id AS legacy_id,
      LOWER(TRIM(u.email)) AS clean_email,
      COALESCE(
        NULLIF(TRIM(u.raw_user_meta_data->>'full_name'), ''),
        NULLIF(p.full_name, ''),
        SPLIT_PART(LOWER(TRIM(u.email)), '@', 1)
      ) AS resolved_name
    FROM auth.users u
    JOIN public.profiles p ON LOWER(p.email) = LOWER(TRIM(u.email))
    WHERE u.email IS NOT NULL
      AND p.id <> u.id
      AND NOT EXISTS (SELECT 1 FROM auth.users u2 WHERE u2.id = p.id)
  LOOP
    UPDATE public.profiles
    SET email = 'migrating-' || r.legacy_id::text || '@local.invalid'
    WHERE id = r.legacy_id;

    INSERT INTO public.profiles (id, full_name, email, role)
    VALUES (r.auth_id, r.resolved_name, r.clean_email, 'coordinator')
    ON CONFLICT (id) DO NOTHING;

    UPDATE public.emergencies SET created_by = r.auth_id WHERE created_by = r.legacy_id;
    UPDATE public.relief_orders SET created_by = r.auth_id WHERE created_by = r.legacy_id;
    UPDATE public.relief_orders SET approved_by = r.auth_id WHERE approved_by = r.legacy_id;
    UPDATE public.road_reports SET reported_by = r.auth_id WHERE reported_by = r.legacy_id;

    DELETE FROM public.profiles WHERE id = r.legacy_id;
  END LOOP;
END $$;

INSERT INTO public.profiles (id, full_name, email, role)
SELECT
  u.id,
  COALESCE(
    NULLIF(TRIM(u.raw_user_meta_data->>'full_name'), ''),
    NULLIF(SPLIT_PART(LOWER(TRIM(u.email)), '@', 1), ''),
    'Relief Coordinator'
  ),
  LOWER(TRIM(u.email)),
  'coordinator'
FROM auth.users u
WHERE u.email IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = u.id OR LOWER(p.email) = LOWER(TRIM(u.email))
  )
ON CONFLICT (id) DO NOTHING;

-- 5. Prevent users from modifying their own role, id, or password_hash (defense-in-depth trigger)
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_columns()
RETURNS TRIGGER AS $$
BEGIN
  IF COALESCE(auth.role(), '') IN ('authenticated', 'anon') THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Profile ID cannot be modified.';
    END IF;
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Unauthorized: users cannot modify their own role.';
    END IF;
    IF (to_jsonb(NEW)->>'password_hash') IS DISTINCT FROM (to_jsonb(OLD)->>'password_hash') THEN
      RAISE EXCEPTION 'Unauthorized: password_hash cannot be modified.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.protect_profile_sensitive_columns() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_protect_profile_sensitive_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_sensitive_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_sensitive_columns();

-- 6. Role helper for RLS
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'administrator'
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- 7. Atomic Relief Order Approval RPC with explicit role verification
CREATE OR REPLACE FUNCTION public.approve_relief_order_atomic(p_order_id UUID)
RETURNS JSONB AS $$
DECLARE
  v_order public.relief_orders%ROWTYPE;
  v_item RECORD;
  v_available INTEGER;
  v_actor UUID := auth.uid();
  v_actor_role TEXT;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required to approve relief orders.';
  END IF;

  SELECT p.role INTO v_actor_role
  FROM public.profiles p
  WHERE p.id = v_actor;

  IF v_actor_role IS NULL OR v_actor_role NOT IN ('administrator', 'coordinator') THEN
    RAISE EXCEPTION 'Unauthorized: administrator or coordinator role required to approve relief orders.';
  END IF;

  SELECT * INTO v_order
  FROM public.relief_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Relief order not found.';
  END IF;

  IF v_order.status <> 'Pending' THEN
    RAISE EXCEPTION 'Order % is already % and cannot be re-approved.', v_order.order_code, v_order.status;
  END IF;

  FOR v_item IN
    SELECT oi.id, oi.resource_id, oi.resource_name, oi.quantity, oi.unit
    FROM public.order_items oi
    WHERE oi.order_id = p_order_id
    ORDER BY oi.id
  LOOP
    IF v_item.resource_id IS NOT NULL THEN
      SELECT r.quantity INTO v_available
      FROM public.resources r
      WHERE r.id = v_item.resource_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Resource inventory record missing for %.', v_item.resource_name;
      END IF;

      IF v_available < v_item.quantity THEN
        RAISE EXCEPTION 'Insufficient stock for %: % available, % % required.',
          v_item.resource_name, v_available, v_item.quantity, v_item.unit;
      END IF;

      UPDATE public.resources
      SET quantity = quantity - v_item.quantity,
          updated_at = NOW()
      WHERE id = v_item.resource_id;
    END IF;
  END LOOP;

  UPDATE public.relief_orders
  SET status = 'Approved',
      approved_by = v_actor,
      approved_at = NOW(),
      updated_at = NOW()
  WHERE id = p_order_id;

  IF v_order.vehicle_id IS NOT NULL THEN
    UPDATE public.vehicles
    SET status = 'Assigned',
        assigned_order_id = p_order_id,
        updated_at = NOW()
    WHERE id = v_order.vehicle_id;
  END IF;

  INSERT INTO public.notifications (category, severity, title, message, is_read, related_entity_id)
  VALUES (
    'approval',
    'success',
    'Order Approved: ' || v_order.order_code,
    'Human approval confirmed and inventory reserved atomically.',
    FALSE,
    p_order_id
  );

  RETURN jsonb_build_object(
    'ok', TRUE,
    'order_id', p_order_id,
    'order_code', v_order.order_code,
    'status', 'Approved'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.approve_relief_order_atomic(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_relief_order_atomic(UUID) TO authenticated;

-- 8. Column-safe grants on profiles (never expose password_hash or allow role/hash updates)
REVOKE ALL ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, full_name, email, role, created_at) ON public.profiles TO authenticated;
GRANT UPDATE (full_name) ON public.profiles TO authenticated;

-- 9. Ensure RLS is enabled on all tables and purge any obsolete permissive policies
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.relief_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.road_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'profiles',
        'emergencies',
        'suppliers',
        'resources',
        'vehicles',
        'relief_orders',
        'order_items',
        'deliveries',
        'road_reports',
        'agent_logs',
        'notifications'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

-- Profiles: authenticated users may read safe columns and update only their own full_name
CREATE POLICY "Profiles readable by authenticated users" ON public.profiles
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- Emergencies, Suppliers, Vehicles: authenticated read/write, administrator-only delete
CREATE POLICY "Authenticated read emergencies" ON public.emergencies
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Staff write emergencies" ON public.emergencies
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Staff update emergencies" ON public.emergencies
  FOR UPDATE USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Admin delete emergencies" ON public.emergencies
  FOR DELETE USING (public.is_admin());

CREATE POLICY "Authenticated read suppliers" ON public.suppliers
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Staff write suppliers" ON public.suppliers
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Staff update suppliers" ON public.suppliers
  FOR UPDATE USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Admin delete suppliers" ON public.suppliers
  FOR DELETE USING (public.is_admin());

CREATE POLICY "Authenticated read vehicles" ON public.vehicles
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Staff write vehicles" ON public.vehicles
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Staff update vehicles" ON public.vehicles
  FOR UPDATE USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Admin delete vehicles" ON public.vehicles
  FOR DELETE USING (public.is_admin());

-- Operational tables: authenticated access only (no anon/public access)
CREATE POLICY "Authenticated access resources" ON public.resources
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access relief_orders" ON public.relief_orders
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access order_items" ON public.order_items
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access deliveries" ON public.deliveries
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access road_reports" ON public.road_reports
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access agent_logs" ON public.agent_logs
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated access notifications" ON public.notifications
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');

-- 10. Idempotent Realtime publication configuration
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'emergencies'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.emergencies;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'relief_orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.relief_orders;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'road_reports'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.road_reports;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'resources'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.resources;
  END IF;
END $$;
