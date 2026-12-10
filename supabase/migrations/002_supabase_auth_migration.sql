-- ReliefFlow AI: Incremental Migration to Supabase Auth + Atomic Approval + Realtime
-- Safe to run on an existing database: DOES NOT recreate any existing tables.
-- Run this script in Supabase Dashboard -> SQL Editor -> New query -> Run.

-- 1. Remove legacy custom-auth RPC functions so only Supabase Auth is used
DROP FUNCTION IF EXISTS public.register_user_account(TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.verify_user_login(TEXT, TEXT);

-- 2. Auto-create public.profiles rows via auth.users trigger (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  v_role TEXT;
BEGIN
  v_role := COALESCE(NEW.raw_user_meta_data->>'role', 'coordinator');
  IF v_role NOT IN ('administrator', 'coordinator') THEN
    v_role := 'coordinator';
  END IF;

  -- Clean up any legacy non-auth profile with the same email to prevent unique constraint failure
  DELETE FROM public.profiles p
  WHERE LOWER(p.email) = LOWER(COALESCE(NEW.email, ''))
    AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p.id);

  INSERT INTO public.profiles (id, full_name, email, role)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''), SPLIT_PART(COALESCE(NEW.email, 'User'), '@', 1)),
    LOWER(COALESCE(NEW.email, '')),
    v_role
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    email = EXCLUDED.email,
    role = EXCLUDED.role;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Backfill profiles for any auth.users accounts created prior to this migration
DELETE FROM public.profiles p
WHERE EXISTS (SELECT 1 FROM auth.users u WHERE LOWER(u.email) = LOWER(p.email) AND u.id <> p.id)
  AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p.id);

INSERT INTO public.profiles (id, full_name, email, role)
SELECT
  u.id,
  COALESCE(NULLIF(TRIM(u.raw_user_meta_data->>'full_name'), ''), SPLIT_PART(COALESCE(u.email, 'User'), '@', 1)),
  LOWER(COALESCE(u.email, '')),
  CASE WHEN u.raw_user_meta_data->>'role' IN ('administrator', 'coordinator') THEN u.raw_user_meta_data->>'role' ELSE 'coordinator' END
FROM auth.users u
WHERE u.email IS NOT NULL
ON CONFLICT (id) DO NOTHING;

-- 3. Role helper for RLS
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'administrator'
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- 4. Atomic Relief Order Approval RPC
CREATE OR REPLACE FUNCTION public.approve_relief_order_atomic(p_order_id UUID)
RETURNS JSONB AS $$
DECLARE
  v_order public.relief_orders%ROWTYPE;
  v_item RECORD;
  v_available INTEGER;
  v_actor UUID := auth.uid();
BEGIN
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

  IF v_actor IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_actor) THEN
    v_actor := NULL;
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

-- 5. Column-safe grants (never expose password_hash or allow direct client inserts into profiles)
REVOKE ALL ON public.profiles FROM anon, authenticated;
GRANT SELECT (id, full_name, email, role, created_at) ON public.profiles TO authenticated;
GRANT UPDATE (full_name) ON public.profiles TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_relief_order_atomic(UUID) TO authenticated;

-- 6. Ensure RLS is enabled on all tables and apply idempotent JWT policies + admin-only deletes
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

DROP POLICY IF EXISTS "Profiles readable by authenticated users" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins can update any profile" ON public.profiles;
DROP POLICY IF EXISTS "Public read safe profile fields" ON public.profiles;

CREATE POLICY "Profiles readable by authenticated users" ON public.profiles
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Authenticated read emergencies" ON public.emergencies;
DROP POLICY IF EXISTS "Staff write emergencies" ON public.emergencies;
DROP POLICY IF EXISTS "Staff update emergencies" ON public.emergencies;
DROP POLICY IF EXISTS "Admin delete emergencies" ON public.emergencies;
DROP POLICY IF EXISTS "App access emergencies" ON public.emergencies;

CREATE POLICY "Authenticated read emergencies" ON public.emergencies
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Staff write emergencies" ON public.emergencies
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Staff update emergencies" ON public.emergencies
  FOR UPDATE USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Admin delete emergencies" ON public.emergencies
  FOR DELETE USING (public.is_admin());

DROP POLICY IF EXISTS "Authenticated read suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Staff write suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Staff update suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Admin delete suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "App access suppliers" ON public.suppliers;

CREATE POLICY "Authenticated read suppliers" ON public.suppliers
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Staff write suppliers" ON public.suppliers
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Staff update suppliers" ON public.suppliers
  FOR UPDATE USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Admin delete suppliers" ON public.suppliers
  FOR DELETE USING (public.is_admin());

DROP POLICY IF EXISTS "Authenticated read vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Staff write vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Staff update vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Admin delete vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "App access vehicles" ON public.vehicles;

CREATE POLICY "Authenticated read vehicles" ON public.vehicles
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Staff write vehicles" ON public.vehicles
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Staff update vehicles" ON public.vehicles
  FOR UPDATE USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Admin delete vehicles" ON public.vehicles
  FOR DELETE USING (public.is_admin());

DROP POLICY IF EXISTS "App access resources" ON public.resources;
CREATE POLICY "App access resources" ON public.resources
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "App access relief_orders" ON public.relief_orders;
CREATE POLICY "App access relief_orders" ON public.relief_orders
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "App access order_items" ON public.order_items;
CREATE POLICY "App access order_items" ON public.order_items
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "App access deliveries" ON public.deliveries;
CREATE POLICY "App access deliveries" ON public.deliveries
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "App access road_reports" ON public.road_reports;
CREATE POLICY "App access road_reports" ON public.road_reports
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "App access agent_logs" ON public.agent_logs;
CREATE POLICY "App access agent_logs" ON public.agent_logs
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "App access notifications" ON public.notifications;
CREATE POLICY "App access notifications" ON public.notifications
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');

-- 7. Enable Realtime on coordination tables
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
