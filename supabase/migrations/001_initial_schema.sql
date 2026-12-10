-- ReliefFlow AI: Initial Supabase PostgreSQL Schema & Row Level Security
-- Run this migration in your Supabase SQL Editor or via `supabase db push`.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Profiles (extends auth.users with role-based access)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'coordinator' CHECK (role IN ('administrator', 'coordinator')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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

-- 9. Road Reports (Blocked or hazardous roads)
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

-- Indexes for fast dashboard queries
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

-- Helper function for RLS role checks
CREATE OR REPLACE FUNCTION public.get_user_role()
RETURNS TEXT AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER;

-- Automatically create a profile row whenever a new user signs up via Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email, 'Coordinator'),
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'role', 'coordinator')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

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

-- Policies: Authenticated coordinators & administrators can read operational data;
-- Administrators have full write/delete; Coordinators can create/update operational workflows.
CREATE POLICY "Profiles readable by authenticated users" ON public.profiles
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users can insert own profile" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
CREATE POLICY "Admins can update any profile" ON public.profiles
  FOR UPDATE TO authenticated USING (public.get_user_role() = 'administrator' OR auth.uid() = id);

CREATE POLICY "Authenticated read emergencies" ON public.emergencies FOR SELECT TO authenticated USING (true);
CREATE POLICY "Staff write emergencies" ON public.emergencies FOR INSERT TO authenticated WITH CHECK (public.get_user_role() IN ('administrator', 'coordinator'));
CREATE POLICY "Staff update emergencies" ON public.emergencies FOR UPDATE TO authenticated USING (public.get_user_role() IN ('administrator', 'coordinator'));
CREATE POLICY "Admin delete emergencies" ON public.emergencies FOR DELETE TO authenticated USING (public.get_user_role() = 'administrator');

CREATE POLICY "Authenticated read suppliers" ON public.suppliers FOR SELECT TO authenticated USING (true);
CREATE POLICY "Staff write suppliers" ON public.suppliers FOR INSERT TO authenticated WITH CHECK (public.get_user_role() IN ('administrator', 'coordinator'));
CREATE POLICY "Staff update suppliers" ON public.suppliers FOR UPDATE TO authenticated USING (public.get_user_role() IN ('administrator', 'coordinator'));

CREATE POLICY "Authenticated read resources" ON public.resources FOR SELECT TO authenticated USING (true);
CREATE POLICY "Staff write resources" ON public.resources FOR ALL TO authenticated USING (public.get_user_role() IN ('administrator', 'coordinator'));

CREATE POLICY "Authenticated read vehicles" ON public.vehicles FOR SELECT TO authenticated USING (true);
CREATE POLICY "Staff write vehicles" ON public.vehicles FOR ALL TO authenticated USING (public.get_user_role() IN ('administrator', 'coordinator'));

CREATE POLICY "Authenticated read relief_orders" ON public.relief_orders FOR SELECT TO authenticated USING (true);
CREATE POLICY "Staff write relief_orders" ON public.relief_orders FOR ALL TO authenticated USING (public.get_user_role() IN ('administrator', 'coordinator'));

CREATE POLICY "Authenticated read order_items" ON public.order_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "Staff write order_items" ON public.order_items FOR ALL TO authenticated USING (public.get_user_role() IN ('administrator', 'coordinator'));

CREATE POLICY "Authenticated read deliveries" ON public.deliveries FOR SELECT TO authenticated USING (true);
CREATE POLICY "Staff write deliveries" ON public.deliveries FOR ALL TO authenticated USING (public.get_user_role() IN ('administrator', 'coordinator'));

CREATE POLICY "Authenticated read road_reports" ON public.road_reports FOR SELECT TO authenticated USING (true);
CREATE POLICY "Staff write road_reports" ON public.road_reports FOR ALL TO authenticated USING (public.get_user_role() IN ('administrator', 'coordinator'));

CREATE POLICY "Authenticated read agent_logs" ON public.agent_logs FOR SELECT TO authenticated USING (true);
CREATE POLICY "Staff write agent_logs" ON public.agent_logs FOR ALL TO authenticated USING (public.get_user_role() IN ('administrator', 'coordinator'));

CREATE POLICY "Authenticated read notifications" ON public.notifications FOR SELECT TO authenticated USING (true);
CREATE POLICY "Staff write notifications" ON public.notifications FOR ALL TO authenticated USING (public.get_user_role() IN ('administrator', 'coordinator'));
