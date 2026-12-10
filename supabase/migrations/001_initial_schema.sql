-- ReliefFlow AI: Complete Supabase PostgreSQL Schema (JWT Auth + Atomic Approval + Realtime)
-- Run this entire script in your Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Also ensure: Authentication -> Providers -> Email -> "Confirm email" is OFF for instant code-free signup.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Clean up legacy password-RPC functions if present
DROP FUNCTION IF EXISTS public.register_user_account(TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.verify_user_login(TEXT, TEXT);

-- 1. Profiles / User Accounts Table (Linked to auth.users JWT sessions)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'coordinator' CHECK (role IN ('administrator', 'coordinator')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade existing profiles table safely if migrated from an earlier schema
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS password_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_id_fkey;

-- 2. Emergencies
CREATE TABLE IF NOT EXISTS public.emergencies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('Flood', 'Cyclone', 'Earthquake', 'Landslide', 'Heatwave', 'Wildfire', 'Other')),
  location_name TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('Low', 'Medium', 'High', 'Critical')),
  affected_population INTEGER NOT NULL DEFAULT 0 CHECK (affected_population >= 0),
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Monitoring', 'Contained', 'Resolved')),
  weather_summary TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Suppliers & Warehouses
CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  contact_person TEXT NOT NULL,
  phone TEXT NOT NULL,
  location_name TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  is_warehouse BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'Operational' CHECK (status IN ('Operational', 'Limited', 'Offline')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Resources (Inventory per supplier)
CREATE TABLE IF NOT EXISTS public.resources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('Food', 'Drinking water', 'Medicines', 'First-aid kits', 'Blankets', 'Emergency equipment')),
  name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  unit TEXT NOT NULL,
  reorder_threshold INTEGER NOT NULL DEFAULT 50 CHECK (reorder_threshold >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Vehicles
CREATE TABLE IF NOT EXISTS public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_number TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('Heavy Truck', '4x4 Relief Van', 'Refrigerated Truck', 'Boat / Amphibious', 'Rescue Helicopter')),
  capacity_units INTEGER NOT NULL CHECK (capacity_units > 0),
  status TEXT NOT NULL DEFAULT 'Available' CHECK (status IN ('Available', 'Assigned', 'In Transit', 'Maintenance')),
  current_location_name TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  assigned_order_id UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Relief Orders
CREATE TABLE IF NOT EXISTS public.relief_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code TEXT NOT NULL UNIQUE,
  emergency_id UUID NOT NULL REFERENCES public.emergencies(id) ON DELETE CASCADE,
  destination_name TEXT NOT NULL,
  destination_lat DOUBLE PRECISION NOT NULL,
  destination_lng DOUBLE PRECISION NOT NULL,
  priority TEXT NOT NULL CHECK (priority IN ('Low', 'Medium', 'High', 'Critical')),
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Preparing', 'Dispatched', 'In Transit', 'Delivered')),
  ai_plan_summary TEXT,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Order Items
CREATE TABLE IF NOT EXISTS public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.relief_orders(id) ON DELETE CASCADE,
  resource_id UUID REFERENCES public.resources(id) ON DELETE SET NULL,
  resource_category TEXT NOT NULL,
  resource_name TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL
);

-- 8. Deliveries
CREATE TABLE IF NOT EXISTS public.deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.relief_orders(id) ON DELETE CASCADE,
  vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE SET NULL,
  route_label TEXT NOT NULL,
  estimated_distance_km NUMERIC(8,2) NOT NULL DEFAULT 0,
  progress_pct INTEGER NOT NULL DEFAULT 0 CHECK (progress_pct >= 0 AND progress_pct <= 100),
  route_warning TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Road Reports
CREATE TABLE IF NOT EXISTS public.road_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  road_name TEXT NOT NULL,
  description TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('Blocked', 'Hazardous', 'Slow')),
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  radius_km NUMERIC(6,2) NOT NULL DEFAULT 5.0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  reported_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Agent Execution Logs
CREATE TABLE IF NOT EXISTS public.agent_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  emergency_id UUID REFERENCES public.emergencies(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.relief_orders(id) ON DELETE SET NULL,
  agent_name TEXT NOT NULL,
  current_task TEXT NOT NULL,
  execution_status TEXT NOT NULL CHECK (execution_status IN ('Idle', 'Running', 'Completed', 'Warning')),
  recommendation TEXT NOT NULL,
  payload JSONB DEFAULT '{}'::jsonb,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category TEXT NOT NULL CHECK (category IN ('emergency', 'weather', 'shortage', 'approval', 'delivery')),
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical', 'success')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  related_entity_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for bounded & fast queries
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_emergencies_created_at ON public.emergencies(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_emergencies_status ON public.emergencies(status);
CREATE INDEX IF NOT EXISTS idx_resources_supplier ON public.resources(supplier_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.relief_orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.relief_orders(status);
CREATE INDEX IF NOT EXISTS idx_deliveries_order ON public.deliveries(order_id);
CREATE INDEX IF NOT EXISTS idx_road_reports_active ON public.road_reports(is_active, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_logs_emergency ON public.agent_logs(emergency_id, executed_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON public.notifications(is_read, created_at DESC);

-- Auto-create / sync public.profiles when a user signs up via Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  v_role TEXT;
BEGIN
  v_role := COALESCE(NEW.raw_user_meta_data->>'role', 'coordinator');
  IF v_role NOT IN ('administrator', 'coordinator') THEN
    v_role := 'coordinator';
  END IF;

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

-- Role helper for RLS
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'administrator'
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Atomic Relief Order Approval RPC (Stock check + deduction + order status update in single transaction)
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

-- Column-safe grants (profiles created strictly via auth.users SECURITY DEFINER trigger)
REVOKE ALL ON public.profiles FROM anon, authenticated;
GRANT SELECT (id, full_name, email, role, created_at) ON public.profiles TO authenticated;
GRANT UPDATE (full_name) ON public.profiles TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_relief_order_atomic(UUID) TO authenticated;

-- Enable Row Level Security on all tables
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

-- Drop any legacy policies from earlier schema versions
DROP POLICY IF EXISTS "Profiles readable by authenticated users" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins can update any profile" ON public.profiles;
DROP POLICY IF EXISTS "Public read safe profile fields" ON public.profiles;

DROP POLICY IF EXISTS "Authenticated read emergencies" ON public.emergencies;
DROP POLICY IF EXISTS "Staff write emergencies" ON public.emergencies;
DROP POLICY IF EXISTS "Staff update emergencies" ON public.emergencies;
DROP POLICY IF EXISTS "Admin delete emergencies" ON public.emergencies;
DROP POLICY IF EXISTS "App access emergencies" ON public.emergencies;

DROP POLICY IF EXISTS "Authenticated read suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Staff write suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Staff update suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Admin delete suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "App access suppliers" ON public.suppliers;

DROP POLICY IF EXISTS "Authenticated read resources" ON public.resources;
DROP POLICY IF EXISTS "Staff write resources" ON public.resources;
DROP POLICY IF EXISTS "App access resources" ON public.resources;

DROP POLICY IF EXISTS "Authenticated read vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Staff write vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Staff update vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Admin delete vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "App access vehicles" ON public.vehicles;

DROP POLICY IF EXISTS "Authenticated read relief_orders" ON public.relief_orders;
DROP POLICY IF EXISTS "Staff write relief_orders" ON public.relief_orders;
DROP POLICY IF EXISTS "App access relief_orders" ON public.relief_orders;

DROP POLICY IF EXISTS "Authenticated read order_items" ON public.order_items;
DROP POLICY IF EXISTS "Staff write order_items" ON public.order_items;
DROP POLICY IF EXISTS "App access order_items" ON public.order_items;

DROP POLICY IF EXISTS "Authenticated read deliveries" ON public.deliveries;
DROP POLICY IF EXISTS "Staff write deliveries" ON public.deliveries;
DROP POLICY IF EXISTS "App access deliveries" ON public.deliveries;

DROP POLICY IF EXISTS "Authenticated read road_reports" ON public.road_reports;
DROP POLICY IF EXISTS "Staff write road_reports" ON public.road_reports;
DROP POLICY IF EXISTS "App access road_reports" ON public.road_reports;

DROP POLICY IF EXISTS "Authenticated read agent_logs" ON public.agent_logs;
DROP POLICY IF EXISTS "Staff write agent_logs" ON public.agent_logs;
DROP POLICY IF EXISTS "App access agent_logs" ON public.agent_logs;

DROP POLICY IF EXISTS "Authenticated read notifications" ON public.notifications;
DROP POLICY IF EXISTS "Staff write notifications" ON public.notifications;
DROP POLICY IF EXISTS "App access notifications" ON public.notifications;

-- Authenticated JWT RLS policies + Administrator-only delete policies
CREATE POLICY "Profiles readable by authenticated users" ON public.profiles
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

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

CREATE POLICY "App access resources" ON public.resources
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "App access relief_orders" ON public.relief_orders
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "App access order_items" ON public.order_items
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "App access deliveries" ON public.deliveries
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "App access road_reports" ON public.road_reports
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "App access agent_logs" ON public.agent_logs
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "App access notifications" ON public.notifications
  FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');

-- Enable Supabase Realtime on live coordination tables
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
