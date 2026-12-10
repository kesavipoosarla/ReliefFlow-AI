-- ReliefFlow AI: Complete Supabase PostgreSQL Schema (Idempotent & Upgrade-Safe)
-- Run this entire script in your Supabase Dashboard -> SQL Editor -> New query -> Run.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Clean up old auth trigger from previous schema if present
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP FUNCTION IF EXISTS public.handle_new_user();

-- 1. Profiles / User Accounts Table (No email verification or auth.users dependency)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'coordinator' CHECK (role IN ('administrator', 'coordinator')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade existing profiles table safely if created by an earlier script
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_id_fkey;
ALTER TABLE public.profiles ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS password_hash TEXT NOT NULL DEFAULT '';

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

-- Indexes for fast queries
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_emergencies_status ON public.emergencies(status);
CREATE INDEX IF NOT EXISTS idx_emergencies_severity ON public.emergencies(severity);
CREATE INDEX IF NOT EXISTS idx_resources_supplier ON public.resources(supplier_id);
CREATE INDEX IF NOT EXISTS idx_resources_category ON public.resources(category);
CREATE INDEX IF NOT EXISTS idx_orders_emergency ON public.relief_orders(emergency_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.relief_orders(status);
CREATE INDEX IF NOT EXISTS idx_deliveries_order ON public.deliveries(order_id);
CREATE INDEX IF NOT EXISTS idx_road_reports_active ON public.road_reports(is_active);
CREATE INDEX IF NOT EXISTS idx_agent_logs_emergency ON public.agent_logs(emergency_id, executed_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON public.notifications(is_read, created_at DESC);

-- Direct Sign-Up Function (Stores user name, email, role, and bcrypt password hash; no email verification)
CREATE OR REPLACE FUNCTION public.register_user_account(
  p_full_name TEXT,
  p_email TEXT,
  p_password TEXT,
  p_role TEXT DEFAULT 'coordinator'
)
RETURNS TABLE (
  id UUID,
  full_name TEXT,
  email TEXT,
  role TEXT,
  created_at TIMESTAMPTZ
) AS $$
DECLARE
  v_clean_email TEXT := LOWER(TRIM(p_email));
  v_clean_role TEXT := CASE WHEN p_role IN ('administrator', 'coordinator') THEN p_role ELSE 'coordinator' END;
  v_new_id UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles p WHERE LOWER(p.email) = v_clean_email) THEN
    RAISE EXCEPTION 'An account with this email already exists.';
  END IF;

  INSERT INTO public.profiles (full_name, email, password_hash, role)
  VALUES (
    TRIM(p_full_name),
    v_clean_email,
    crypt(p_password, gen_salt('bf')),
    v_clean_role
  )
  RETURNING public.profiles.id INTO v_new_id;

  RETURN QUERY
  SELECT p.id, p.full_name, p.email, p.role, p.created_at
  FROM public.profiles p
  WHERE p.id = v_new_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Direct Sign-In Verification Function (Verifies email & password against profiles table)
CREATE OR REPLACE FUNCTION public.verify_user_login(
  p_email TEXT,
  p_password TEXT
)
RETURNS TABLE (
  id UUID,
  full_name TEXT,
  email TEXT,
  role TEXT,
  created_at TIMESTAMPTZ
) AS $$
BEGIN
  RETURN QUERY
  SELECT p.id, p.full_name, p.email, p.role, p.created_at
  FROM public.profiles p
  WHERE LOWER(p.email) = LOWER(TRIM(p_email))
    AND p.password_hash <> ''
    AND p.password_hash = crypt(p_password, p.password_hash)
  LIMIT 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Protect password_hash column from direct table queries
REVOKE ALL ON public.profiles FROM anon, authenticated;
GRANT SELECT (id, full_name, email, role, created_at) ON public.profiles TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_user_account(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_user_login(TEXT, TEXT) TO anon, authenticated;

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
DROP POLICY IF EXISTS "App access suppliers" ON public.suppliers;

DROP POLICY IF EXISTS "Authenticated read resources" ON public.resources;
DROP POLICY IF EXISTS "Staff write resources" ON public.resources;
DROP POLICY IF EXISTS "App access resources" ON public.resources;

DROP POLICY IF EXISTS "Authenticated read vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Staff write vehicles" ON public.vehicles;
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

-- Create clean policies for direct database-backed app access
CREATE POLICY "Public read safe profile fields" ON public.profiles FOR SELECT USING (true);
CREATE POLICY "App access emergencies" ON public.emergencies FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "App access suppliers" ON public.suppliers FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "App access resources" ON public.resources FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "App access vehicles" ON public.vehicles FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "App access relief_orders" ON public.relief_orders FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "App access order_items" ON public.order_items FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "App access deliveries" ON public.deliveries FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "App access road_reports" ON public.road_reports FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "App access agent_logs" ON public.agent_logs FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "App access notifications" ON public.notifications FOR ALL USING (true) WITH CHECK (true);
