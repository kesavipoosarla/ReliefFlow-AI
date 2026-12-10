import { executeMultiAgentWorkflow } from '../agents/engine';
import { createInitialSeedData } from './seedData';
import { isSupabaseConfigured, supabase } from './supabase';
import type {
  AgentLog,
  AppDatabaseState,
  AppNotification,
  Delivery,
  Emergency,
  EmergencyStatus,
  EmergencyType,
  OrderItem,
  OrderStatus,
  Profile,
  ReliefOrder,
  Resource,
  ResourceCategory,
  RoadReport,
  SeverityLevel,
  Supplier,
  UserRole,
  Vehicle,
  VehicleStatus,
  VehicleType,
  WorkflowResult,
} from '../types/domain';

const LOCAL_DB_KEY = 'reliefflow_local_db_v1';
const LOCAL_AUTH_KEY = 'reliefflow_local_session_v1';
const LOCAL_USERS_KEY = 'reliefflow_local_users_v1';

interface LocalUserAccount {
  profile: Profile;
  passwordHash: string;
}

async function hashPasswordLocal(password: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(password);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return password;
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function readLocalDb(): AppDatabaseState {
  try {
    const raw = localStorage.getItem(LOCAL_DB_KEY);
    if (raw) {
      return JSON.parse(raw) as AppDatabaseState;
    }
  } catch {
    // Fallback to initial seed
  }
  const seed = createInitialSeedData();
  localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(seed));
  return seed;
}

function writeLocalDb(state: AppDatabaseState): void {
  localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(state));
}

function getLocalUsers(): LocalUserAccount[] {
  try {
    const raw = localStorage.getItem(LOCAL_USERS_KEY);
    if (raw) return JSON.parse(raw) as LocalUserAccount[];
  } catch {
    // Ignore
  }
  return [];
}

function formatSupabaseError(err: unknown): string {
  const msg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message: unknown }).message)
      : String(err ?? 'Unknown database error');
  if (
    /failed to fetch|networkerror|load failed|fetch|econnrefused|timeout/i.test(
      msg
    )
  ) {
    return 'Unable to reach Supabase server. Please verify VITE_SUPABASE_URL and your network connection.';
  }
  return msg;
}

async function fetchProfileByUserId(
  userId: string
): Promise<{ profile: Profile | null; error: string | null }> {
  if (!supabase) {
    return { profile: null, error: 'Supabase client is not configured.' };
  }

  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, email, role, created_at')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        return { profile: null, error: formatSupabaseError(error) };
      }

      if (data) {
        return { profile: data as Profile, error: null };
      }

      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }

    return {
      profile: null,
      error:
        'User profile not found in public.profiles. Please run supabase/migrations/002_supabase_auth_migration.sql in your Supabase SQL Editor so the auth.users profile trigger is active.',
    };
  } catch (err) {
    return { profile: null, error: formatSupabaseError(err) };
  }
}

export async function getCurrentSession(): Promise<{
  profile: Profile | null;
  error: string | null;
}> {
  if (isSupabaseConfigured && supabase) {
    try {
      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();

      if (error) {
        return { profile: null, error: formatSupabaseError(error) };
      }

      if (!session?.user) {
        return { profile: null, error: null };
      }

      return fetchProfileByUserId(session.user.id);
    } catch (err) {
      return { profile: null, error: formatSupabaseError(err) };
    }
  }

  try {
    const raw = localStorage.getItem(LOCAL_AUTH_KEY);
    if (!raw) return { profile: null, error: null };
    return { profile: JSON.parse(raw) as Profile, error: null };
  } catch {
    return { profile: null, error: null };
  }
}

export function subscribeToAuthChanges(
  callback: (profile: Profile | null, error?: string | null) => void
): () => void {
  if (!isSupabaseConfigured || !supabase) {
    return () => {};
  }

  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((_event, session) => {
    if (!session?.user) {
      callback(null, null);
      return;
    }

    void fetchProfileByUserId(session.user.id).then(({ profile, error }) => {
      callback(profile, error);
    });
  });

  return () => {
    subscription.unsubscribe();
  };
}

export function subscribeToLiveUpdates(onChange: () => void): () => void {
  if (!isSupabaseConfigured || !supabase) {
    return () => {};
  }

  const client = supabase;
  const channel = client
    .channel('reliefflow-live')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'emergencies' },
      onChange
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'relief_orders' },
      onChange
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'road_reports' },
      onChange
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'resources' },
      onChange
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<{ profile: Profile | null; error: string | null }> {
  const cleanEmail = email.trim().toLowerCase();
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error) {
        return { profile: null, error: formatSupabaseError(error) };
      }

      if (!data.session?.user) {
        return {
          profile: null,
          error: 'Sign in succeeded but no active JWT session was issued.',
        };
      }

      return fetchProfileByUserId(data.session.user.id);
    } catch (err) {
      return { profile: null, error: formatSupabaseError(err) };
    }
  }

  const users = getLocalUsers();
  const pwHash = await hashPasswordLocal(password);
  const matched = users.find(
    (u) => u.profile.email.toLowerCase() === cleanEmail && u.passwordHash === pwHash
  );
  if (!matched) {
    return {
      profile: null,
      error: 'Invalid email or password. Please register an account first.',
    };
  }
  localStorage.setItem(LOCAL_AUTH_KEY, JSON.stringify(matched.profile));
  return { profile: matched.profile, error: null };
}

export async function signUpWithEmail(params: {
  fullName: string;
  email: string;
  password: string;
  role: UserRole;
}): Promise<{ profile: Profile | null; error: string | null }> {
  const cleanEmail = params.email.trim().toLowerCase();
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password: params.password,
        options: {
          data: {
            full_name: params.fullName.trim(),
            role: params.role,
          },
        },
      });

      if (error) {
        return { profile: null, error: formatSupabaseError(error) };
      }

      if (data.user && !data.session) {
        return {
          profile: null,
          error:
            'Account created, but email confirmation is still enabled in Supabase. Turn off "Confirm email" under Authentication -> Providers -> Email to sign in without email codes.',
        };
      }

      if (!data.session?.user) {
        return { profile: null, error: 'Registration failed: no active session.' };
      }

      return fetchProfileByUserId(data.session.user.id);
    } catch (err) {
      return { profile: null, error: formatSupabaseError(err) };
    }
  }

  const users = getLocalUsers();
  if (users.some((u) => u.profile.email.toLowerCase() === cleanEmail)) {
    return { profile: null, error: 'An account with this email already exists.' };
  }
  const newProfile: Profile = {
    id: makeUuid(),
    full_name: params.fullName.trim(),
    email: cleanEmail,
    role: params.role,
    created_at: new Date().toISOString(),
  };
  const passwordHash = await hashPasswordLocal(params.password);
  users.push({ profile: newProfile, passwordHash });
  localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
  localStorage.setItem(LOCAL_AUTH_KEY, JSON.stringify(newProfile));

  const db = readLocalDb();
  db.profiles.push(newProfile);
  writeLocalDb(db);

  return { profile: newProfile, error: null };
}

export async function signOutUser(): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    await supabase.auth.signOut();
    return;
  }
  localStorage.removeItem(LOCAL_AUTH_KEY);
}

export async function resetDemonstrationData(): Promise<AppDatabaseState> {
  const seed = createInitialSeedData();
  if (!isSupabaseConfigured) {
    writeLocalDb(seed);
    return seed;
  }
  return loadAllData();
}

export async function loadAllData(): Promise<AppDatabaseState> {
  if (isSupabaseConfigured && supabase) {
    const [
      profilesRes,
      emergenciesRes,
      suppliersRes,
      resourcesRes,
      vehiclesRes,
      ordersRes,
      itemsRes,
      deliveriesRes,
      roadsRes,
      logsRes,
      notifRes,
    ] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, email, role, created_at')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('emergencies')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('suppliers')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('resources')
        .select('*')
        .order('updated_at', { ascending: false })
        .limit(100),
      supabase
        .from('vehicles')
        .select('*')
        .order('updated_at', { ascending: false })
        .limit(100),
      supabase
        .from('relief_orders')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase.from('order_items').select('*').limit(100),
      supabase
        .from('deliveries')
        .select('*')
        .order('updated_at', { ascending: false })
        .limit(100),
      supabase
        .from('road_reports')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('agent_logs')
        .select('*')
        .order('executed_at', { ascending: false })
        .limit(100),
      supabase
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    const firstError =
      emergenciesRes.error ||
      suppliersRes.error ||
      resourcesRes.error ||
      vehiclesRes.error ||
      ordersRes.error ||
      itemsRes.error ||
      deliveriesRes.error ||
      roadsRes.error ||
      logsRes.error ||
      notifRes.error ||
      profilesRes.error;

    if (firstError) {
      throw new Error(formatSupabaseError(firstError));
    }

    const existingEmergencies = (emergenciesRes.data ?? []) as Emergency[];
    if (existingEmergencies.length === 0) {
      // Seed demonstration records into empty Supabase project (null out demo user FKs)
      const seed = createInitialSeedData();
      const emergenciesSeed = seed.emergencies.map((e) => ({ ...e, created_by: null }));
      const ordersSeed = seed.relief_orders.map((o) => ({
        ...o,
        created_by: null,
        approved_by: null,
      }));
      const roadsSeed = seed.road_reports.map((r) => ({ ...r, reported_by: null }));

      await supabase.from('suppliers').upsert(seed.suppliers);
      await supabase.from('resources').upsert(seed.resources);
      await supabase.from('emergencies').upsert(emergenciesSeed);
      await supabase.from('vehicles').upsert(seed.vehicles);
      await supabase.from('relief_orders').upsert(ordersSeed);
      await supabase.from('order_items').upsert(seed.order_items);
      await supabase.from('deliveries').upsert(seed.deliveries);
      await supabase.from('road_reports').upsert(roadsSeed);
      await supabase.from('agent_logs').upsert(seed.agent_logs);
      await supabase.from('notifications').upsert(seed.notifications);
      return {
        ...seed,
        emergencies: emergenciesSeed,
        relief_orders: ordersSeed,
        road_reports: roadsSeed,
      };
    }

    return {
      profiles: (profilesRes.data ?? []) as Profile[],
      emergencies: existingEmergencies,
      suppliers: (suppliersRes.data ?? []) as Supplier[],
      resources: (resourcesRes.data ?? []) as Resource[],
      vehicles: (vehiclesRes.data ?? []) as Vehicle[],
      relief_orders: (ordersRes.data ?? []) as ReliefOrder[],
      order_items: (itemsRes.data ?? []) as OrderItem[],
      deliveries: (deliveriesRes.data ?? []) as Delivery[],
      road_reports: (roadsRes.data ?? []) as RoadReport[],
      agent_logs: (logsRes.data ?? []) as AgentLog[],
      notifications: (notifRes.data ?? []) as AppNotification[],
    };
  }

  return readLocalDb();
}

export async function createEmergencyWithWorkflow(params: {
  title: string;
  type: EmergencyType;
  location_name: string;
  latitude: number;
  longitude: number;
  severity: SeverityLevel;
  affected_population: number;
  actorId: string | null;
  autoRunAgents?: boolean;
}): Promise<{ emergency: Emergency; workflow: WorkflowResult | null }> {
  const now = new Date().toISOString();
  const emergency: Emergency = {
    id: makeUuid(),
    title: params.title.trim(),
    type: params.type,
    location_name: params.location_name.trim(),
    latitude: params.latitude,
    longitude: params.longitude,
    severity: params.severity,
    affected_population: params.affected_population,
    status: 'Active',
    weather_summary: 'Pending Weather Monitoring Agent evaluation...',
    created_by: params.actorId,
    created_at: now,
    updated_at: now,
  };

  const newNotif: AppNotification = {
    id: makeUuid(),
    category: 'emergency',
    severity:
      params.severity === 'Critical'
        ? 'critical'
        : params.severity === 'High'
        ? 'warning'
        : 'info',
    title: `New Emergency Reported: ${emergency.title}`,
    message: `${emergency.type} (${emergency.severity}) in ${emergency.location_name} affecting ~${emergency.affected_population.toLocaleString()} people.`,
    is_read: false,
    related_entity_id: emergency.id,
    created_at: now,
  };

  const db = await loadAllData();
  let workflow: WorkflowResult | null = null;

  if (params.autoRunAgents !== false) {
    workflow = executeMultiAgentWorkflow({
      emergency,
      suppliers: db.suppliers,
      resources: db.resources,
      vehicles: db.vehicles,
      roadReports: db.road_reports,
      actorId: params.actorId,
    });
    emergency.weather_summary = `Simulated: ${workflow.weatherOutput.weather.condition} (${workflow.weatherOutput.weather.wind_kmh} km/h wind, ${workflow.weatherOutput.weather.rainfall_mm_hr} mm/hr rain).`;
  }

  if (isSupabaseConfigured && supabase) {
    await supabase.from('emergencies').insert(emergency);
    await supabase.from('notifications').insert(newNotif);
    if (workflow) {
      await supabase.from('relief_orders').insert(workflow.logisticsOutput.generatedOrder);
      await supabase.from('order_items').insert(workflow.logisticsOutput.orderItems);
      await supabase.from('agent_logs').insert(workflow.logs);
      await supabase.from('notifications').insert(workflow.notifications);
    }
  } else {
    const local = readLocalDb();
    local.emergencies.unshift(emergency);
    local.notifications.unshift(newNotif);
    if (workflow) {
      local.relief_orders.unshift(workflow.logisticsOutput.generatedOrder);
      local.order_items.push(...workflow.logisticsOutput.orderItems);
      local.agent_logs.unshift(...workflow.logs);
      local.notifications.unshift(...workflow.notifications);
    }
    writeLocalDb(local);
  }

  return { emergency, workflow };
}

export async function updateEmergencyStatus(
  id: string,
  status: EmergencyStatus,
  severity?: SeverityLevel
): Promise<void> {
  const now = new Date().toISOString();
  if (isSupabaseConfigured && supabase) {
    await supabase
      .from('emergencies')
      .update({ status, ...(severity ? { severity } : {}), updated_at: now })
      .eq('id', id);
    return;
  }
  const db = readLocalDb();
  const target = db.emergencies.find((e) => e.id === id);
  if (target) {
    target.status = status;
    if (severity) target.severity = severity;
    target.updated_at = now;
    writeLocalDb(db);
  }
}

export async function triggerAgentWorkflowForEmergency(
  emergencyId: string,
  actorId: string | null,
  escalatePopFactor?: number
): Promise<WorkflowResult | null> {
  const db = await loadAllData();
  const baseEmergency = db.emergencies.find((e) => e.id === emergencyId);
  if (!baseEmergency) return null;

  const emergency: Emergency = escalatePopFactor
    ? {
        ...baseEmergency,
        affected_population: Math.round(
          baseEmergency.affected_population * escalatePopFactor
        ),
        severity: 'Critical',
      }
    : baseEmergency;

  const workflow = executeMultiAgentWorkflow({
    emergency,
    suppliers: db.suppliers,
    resources: db.resources,
    vehicles: db.vehicles,
    roadReports: db.road_reports,
    actorId,
  });

  const weatherSummary = `Simulated: ${workflow.weatherOutput.weather.condition} (${workflow.weatherOutput.weather.wind_kmh} km/h wind, ${workflow.weatherOutput.weather.rainfall_mm_hr} mm/hr rain).`;

  if (isSupabaseConfigured && supabase) {
    await supabase
      .from('emergencies')
      .update({
        affected_population: emergency.affected_population,
        severity: emergency.severity,
        weather_summary: weatherSummary,
        updated_at: new Date().toISOString(),
      })
      .eq('id', emergencyId);
    await supabase.from('relief_orders').insert(workflow.logisticsOutput.generatedOrder);
    await supabase.from('order_items').insert(workflow.logisticsOutput.orderItems);
    await supabase.from('agent_logs').insert(workflow.logs);
    await supabase.from('notifications').insert(workflow.notifications);
  } else {
    const local = readLocalDb();
    const em = local.emergencies.find((e) => e.id === emergencyId);
    if (em) {
      em.affected_population = emergency.affected_population;
      em.severity = emergency.severity;
      em.weather_summary = weatherSummary;
      em.updated_at = new Date().toISOString();
    }
    local.relief_orders.unshift(workflow.logisticsOutput.generatedOrder);
    local.order_items.push(...workflow.logisticsOutput.orderItems);
    local.agent_logs.unshift(...workflow.logs);
    local.notifications.unshift(...workflow.notifications);
    writeLocalDb(local);
  }

  return workflow;
}

export async function createSupplier(params: {
  name: string;
  contact_person: string;
  phone: string;
  location_name: string;
  latitude: number;
  longitude: number;
  is_warehouse: boolean;
}): Promise<Supplier> {
  const supplier: Supplier = {
    id: makeUuid(),
    name: params.name.trim(),
    contact_person: params.contact_person.trim(),
    phone: params.phone.trim(),
    location_name: params.location_name.trim(),
    latitude: params.latitude,
    longitude: params.longitude,
    is_warehouse: params.is_warehouse,
    status: 'Operational',
    created_at: new Date().toISOString(),
  };

  if (isSupabaseConfigured && supabase) {
    await supabase.from('suppliers').insert(supplier);
  } else {
    const db = readLocalDb();
    db.suppliers.unshift(supplier);
    writeLocalDb(db);
  }
  return supplier;
}

export async function addOrUpdateResource(params: {
  id?: string;
  supplier_id: string;
  category: ResourceCategory;
  name: string;
  quantity: number;
  unit: string;
  reorder_threshold: number;
}): Promise<void> {
  const now = new Date().toISOString();
  if (params.id) {
    if (isSupabaseConfigured && supabase) {
      await supabase
        .from('resources')
        .update({
          quantity: params.quantity,
          reorder_threshold: params.reorder_threshold,
          updated_at: now,
        })
        .eq('id', params.id);
    } else {
      const db = readLocalDb();
      const target = db.resources.find((r) => r.id === params.id);
      if (target) {
        target.quantity = params.quantity;
        target.reorder_threshold = params.reorder_threshold;
        target.updated_at = now;
        writeLocalDb(db);
      }
    }

    if (params.quantity <= params.reorder_threshold) {
      await pushNotification({
        category: 'shortage',
        severity: 'warning',
        title: `Low Stock Alert: ${params.name}`,
        message: `${params.category} quantity (${params.quantity} ${params.unit}) is at or below threshold (${params.reorder_threshold}).`,
        related_entity_id: params.id,
      });
    }
    return;
  }

  const item: Resource = {
    id: makeUuid(),
    supplier_id: params.supplier_id,
    category: params.category,
    name: params.name.trim(),
    quantity: params.quantity,
    unit: params.unit.trim(),
    reorder_threshold: params.reorder_threshold,
    updated_at: now,
  };

  if (isSupabaseConfigured && supabase) {
    await supabase.from('resources').insert(item);
  } else {
    const db = readLocalDb();
    db.resources.unshift(item);
    writeLocalDb(db);
  }
}

export async function registerVehicle(params: {
  registration_number: string;
  name: string;
  type: VehicleType;
  capacity_units: number;
  current_location_name: string;
  latitude: number;
  longitude: number;
}): Promise<Vehicle> {
  const vehicle: Vehicle = {
    id: makeUuid(),
    registration_number: params.registration_number.trim().toUpperCase(),
    name: params.name.trim(),
    type: params.type,
    capacity_units: params.capacity_units,
    status: 'Available',
    current_location_name: params.current_location_name.trim(),
    latitude: params.latitude,
    longitude: params.longitude,
    assigned_order_id: null,
    updated_at: new Date().toISOString(),
  };

  if (isSupabaseConfigured && supabase) {
    await supabase.from('vehicles').insert(vehicle);
  } else {
    const db = readLocalDb();
    db.vehicles.unshift(vehicle);
    writeLocalDb(db);
  }
  return vehicle;
}

export async function updateVehicleLocationAndStatus(params: {
  vehicleId: string;
  current_location_name: string;
  latitude: number;
  longitude: number;
  status?: VehicleStatus;
}): Promise<void> {
  const now = new Date().toISOString();
  if (isSupabaseConfigured && supabase) {
    await supabase
      .from('vehicles')
      .update({
        current_location_name: params.current_location_name,
        latitude: params.latitude,
        longitude: params.longitude,
        ...(params.status ? { status: params.status } : {}),
        updated_at: now,
      })
      .eq('id', params.vehicleId);
    return;
  }
  const db = readLocalDb();
  const v = db.vehicles.find((item) => item.id === params.vehicleId);
  if (v) {
    v.current_location_name = params.current_location_name;
    v.latitude = params.latitude;
    v.longitude = params.longitude;
    if (params.status) v.status = params.status;
    v.updated_at = now;
    writeLocalDb(db);
  }
}

export async function createManualReliefOrder(params: {
  emergency_id: string;
  supplier_id: string | null;
  vehicle_id: string | null;
  priority: SeverityLevel;
  resource_id: string;
  quantity: number;
  actorId: string | null;
}): Promise<void> {
  const db = await loadAllData();
  const emergency = db.emergencies.find((e) => e.id === params.emergency_id);
  const resource = db.resources.find((r) => r.id === params.resource_id);
  if (!emergency || !resource) return;

  const now = new Date().toISOString();
  const orderId = makeUuid();
  const orderCode = `RLF-2026-${Math.floor(200 + Math.random() * 799)}`;

  const order: ReliefOrder = {
    id: orderId,
    order_code: orderCode,
    emergency_id: emergency.id,
    destination_name: emergency.location_name,
    destination_lat: emergency.latitude,
    destination_lng: emergency.longitude,
    priority: params.priority,
    supplier_id: params.supplier_id ?? resource.supplier_id,
    vehicle_id: params.vehicle_id,
    status: 'Pending',
    ai_plan_summary: `Coordinator-created relief request for ${params.quantity} ${resource.unit} of ${resource.name}. Pending human approval before dispatch.`,
    approved_by: null,
    approved_at: null,
    created_by: params.actorId,
    created_at: now,
    updated_at: now,
  };

  const item: OrderItem = {
    id: makeUuid(),
    order_id: orderId,
    resource_id: resource.id,
    resource_category: resource.category,
    resource_name: resource.name,
    quantity: params.quantity,
    unit: resource.unit,
  };

  const notif: AppNotification = {
    id: makeUuid(),
    category: 'approval',
    severity: 'warning',
    title: `Pending Approval: ${orderCode}`,
    message: `New relief order ${orderCode} (${params.quantity} ${resource.unit} ${resource.name}) awaits approval.`,
    is_read: false,
    related_entity_id: orderId,
    created_at: now,
  };

  if (isSupabaseConfigured && supabase) {
    await supabase.from('relief_orders').insert(order);
    await supabase.from('order_items').insert(item);
    await supabase.from('notifications').insert(notif);
  } else {
    const local = readLocalDb();
    local.relief_orders.unshift(order);
    local.order_items.push(item);
    local.notifications.unshift(notif);
    writeLocalDb(local);
  }
}

export async function updateReliefOrderAssignmentAndStatus(params: {
  orderId: string;
  nextStatus: OrderStatus;
  supplier_id?: string | null;
  vehicle_id?: string | null;
  actorId: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const db = await loadAllData();
  const order = db.relief_orders.find((o) => o.id === params.orderId);
  if (!order) return { ok: false, error: 'Order not found.' };

  // Enforce human approval before dispatch/transit/delivery
  if (
    order.status === 'Pending' &&
    ['Preparing', 'Dispatched', 'In Transit', 'Delivered'].includes(params.nextStatus)
  ) {
    return {
      ok: false,
      error: 'Human approval is required before preparing or dispatching a relief order.',
    };
  }

  const now = new Date().toISOString();
  const supplierId =
    params.supplier_id !== undefined ? params.supplier_id : order.supplier_id;
  const vehicleId =
    params.vehicle_id !== undefined ? params.vehicle_id : order.vehicle_id;

  if (
    ['Dispatched', 'In Transit'].includes(params.nextStatus) &&
    !vehicleId
  ) {
    return {
      ok: false,
      error: 'Assign a vehicle before dispatching this relief order.',
    };
  }

  const updatedFields: Partial<ReliefOrder> = {
    status: params.nextStatus,
    supplier_id: supplierId,
    vehicle_id: vehicleId,
    updated_at: now,
  };

  if (params.nextStatus === 'Approved' && !order.approved_at) {
    updatedFields.approved_by = params.actorId;
    updatedFields.approved_at = now;
  }

  // Handle delivery record + vehicle state transitions
  const existingDelivery = db.deliveries.find((d) => d.order_id === order.id);
  const supplier = db.suppliers.find((s) => s.id === supplierId);
  const items = db.order_items.filter((i) => i.order_id === order.id);

  let notificationToAdd: AppNotification | null = null;

  if (params.nextStatus === 'Dispatched' || params.nextStatus === 'In Transit') {
    notificationToAdd = {
      id: makeUuid(),
      category: 'delivery',
      severity: 'info',
      title: `Order ${order.order_code} ${params.nextStatus}`,
      message: `Relief convoy heading to ${order.destination_name}.`,
      is_read: false,
      related_entity_id: order.id,
      created_at: now,
    };
  } else if (params.nextStatus === 'Delivered') {
    notificationToAdd = {
      id: makeUuid(),
      category: 'delivery',
      severity: 'success',
      title: `Delivery Completed: ${order.order_code}`,
      message: `Supplies delivered to ${order.destination_name}. Vehicle returned to Available status.`,
      is_read: false,
      related_entity_id: order.id,
      created_at: now,
    };
  }

  if (isSupabaseConfigured && supabase) {
    // Atomic PostgreSQL approval: validates stock, deducts inventory, marks Approved
    if (params.nextStatus === 'Approved' && order.status === 'Pending') {
      if (
        (params.supplier_id !== undefined && params.supplier_id !== order.supplier_id) ||
        (params.vehicle_id !== undefined && params.vehicle_id !== order.vehicle_id)
      ) {
        const { error: assignErr } = await supabase
          .from('relief_orders')
          .update({
            supplier_id: supplierId,
            vehicle_id: vehicleId,
            updated_at: now,
          })
          .eq('id', order.id);
        if (assignErr) {
          return { ok: false, error: formatSupabaseError(assignErr) };
        }
      }

      const { error: rpcError } = await supabase.rpc('approve_relief_order_atomic', {
        p_order_id: order.id,
      });

      if (rpcError) {
        return { ok: false, error: formatSupabaseError(rpcError) };
      }

      return { ok: true };
    }

    const { error: orderErr } = await supabase
      .from('relief_orders')
      .update(updatedFields)
      .eq('id', order.id);
    if (orderErr) {
      return { ok: false, error: formatSupabaseError(orderErr) };
    }

    if (vehicleId) {
      const vStatus: VehicleStatus =
        params.nextStatus === 'Delivered'
          ? 'Available'
          : params.nextStatus === 'In Transit' || params.nextStatus === 'Dispatched'
          ? 'In Transit'
          : 'Assigned';
      const { error: vehErr } = await supabase
        .from('vehicles')
        .update({
          status: vStatus,
          assigned_order_id: params.nextStatus === 'Delivered' ? null : order.id,
          ...(params.nextStatus === 'Delivered'
            ? {
                current_location_name: order.destination_name,
                latitude: order.destination_lat,
                longitude: order.destination_lng,
              }
            : {}),
          updated_at: now,
        })
        .eq('id', vehicleId);
      if (vehErr) {
        return { ok: false, error: formatSupabaseError(vehErr) };
      }
    }

    if (params.nextStatus === 'Dispatched' && !existingDelivery) {
      const { error: delErr } = await supabase.from('deliveries').insert({
        id: makeUuid(),
        order_id: order.id,
        vehicle_id: vehicleId,
        route_label: `${supplier?.name ?? 'Hub'} → ${order.destination_name} (Estimated Recommendation)`,
        estimated_distance_km: 58.5,
        progress_pct: 15,
        route_warning: null,
        started_at: now,
        completed_at: null,
        updated_at: now,
      });
      if (delErr) {
        return { ok: false, error: formatSupabaseError(delErr) };
      }
    } else if (existingDelivery) {
      const { error: delUpdateErr } = await supabase
        .from('deliveries')
        .update({
          vehicle_id: vehicleId,
          progress_pct:
            params.nextStatus === 'Delivered'
              ? 100
              : params.nextStatus === 'In Transit'
              ? Math.max(45, existingDelivery.progress_pct)
              : existingDelivery.progress_pct,
          completed_at: params.nextStatus === 'Delivered' ? now : null,
          updated_at: now,
        })
        .eq('id', existingDelivery.id);
      if (delUpdateErr) {
        return { ok: false, error: formatSupabaseError(delUpdateErr) };
      }
    }

    if (notificationToAdd) {
      await supabase.from('notifications').insert(notificationToAdd);
    }
    return { ok: true };
  }

  // Local mode update (only active when Supabase is not configured)
  const local = readLocalDb();

  if (params.nextStatus === 'Approved' && order.status === 'Pending') {
    for (const item of items) {
      if (item.resource_id) {
        const res = local.resources.find((r) => r.id === item.resource_id);
        if (!res) {
          return {
            ok: false,
            error: `Resource inventory record missing for ${item.resource_name}.`,
          };
        }
        if (res.quantity < item.quantity) {
          return {
            ok: false,
            error: `Insufficient stock for ${item.resource_name}: ${res.quantity} available, ${item.quantity} ${item.unit} required.`,
          };
        }
      }
    }
    for (const item of items) {
      if (item.resource_id) {
        const res = local.resources.find((r) => r.id === item.resource_id);
        if (res) {
          res.quantity -= item.quantity;
          res.updated_at = now;
        }
      }
    }
  }

  const localOrder = local.relief_orders.find((o) => o.id === order.id);
  if (localOrder) {
    Object.assign(localOrder, updatedFields);
  }

  if (vehicleId) {
    const v = local.vehicles.find((item) => item.id === vehicleId);
    if (v) {
      v.status =
        params.nextStatus === 'Delivered'
          ? 'Available'
          : params.nextStatus === 'In Transit' || params.nextStatus === 'Dispatched'
          ? 'In Transit'
          : 'Assigned';
      v.assigned_order_id = params.nextStatus === 'Delivered' ? null : order.id;
      if (params.nextStatus === 'Delivered') {
        v.current_location_name = order.destination_name;
        v.latitude = order.destination_lat;
        v.longitude = order.destination_lng;
      }
      v.updated_at = now;
    }
  }

  const localDel = local.deliveries.find((d) => d.order_id === order.id);
  if (params.nextStatus === 'Dispatched' && !localDel) {
    local.deliveries.unshift({
      id: makeUuid(),
      order_id: order.id,
      vehicle_id: vehicleId,
      route_label: `${supplier?.name ?? 'Hub'} → ${order.destination_name} (Estimated Recommendation)`,
      estimated_distance_km: 58.5,
      progress_pct: 15,
      route_warning: null,
      started_at: now,
      completed_at: null,
      updated_at: now,
    });
  } else if (localDel) {
    localDel.vehicle_id = vehicleId;
    if (params.nextStatus === 'In Transit') {
      localDel.progress_pct = Math.max(45, localDel.progress_pct);
    } else if (params.nextStatus === 'Delivered') {
      localDel.progress_pct = 100;
      localDel.completed_at = now;
    }
    localDel.updated_at = now;
  }

  if (notificationToAdd) {
    local.notifications.unshift(notificationToAdd);
  }
  writeLocalDb(local);
  return { ok: true };
}

export async function deleteEmergency(
  emergencyId: string
): Promise<{ ok: boolean; error?: string }> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from('emergencies')
      .delete()
      .eq('id', emergencyId);
    if (error) {
      return { ok: false, error: formatSupabaseError(error) };
    }
    return { ok: true };
  }
  const db = readLocalDb();
  db.emergencies = db.emergencies.filter((e) => e.id !== emergencyId);
  db.relief_orders = db.relief_orders.filter((o) => o.emergency_id !== emergencyId);
  writeLocalDb(db);
  return { ok: true };
}

export async function deleteSupplier(
  supplierId: string
): Promise<{ ok: boolean; error?: string }> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from('suppliers')
      .delete()
      .eq('id', supplierId);
    if (error) {
      return { ok: false, error: formatSupabaseError(error) };
    }
    return { ok: true };
  }
  const db = readLocalDb();
  db.suppliers = db.suppliers.filter((s) => s.id !== supplierId);
  db.resources = db.resources.filter((r) => r.supplier_id !== supplierId);
  writeLocalDb(db);
  return { ok: true };
}

export async function deleteVehicle(
  vehicleId: string
): Promise<{ ok: boolean; error?: string }> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from('vehicles')
      .delete()
      .eq('id', vehicleId);
    if (error) {
      return { ok: false, error: formatSupabaseError(error) };
    }
    return { ok: true };
  }
  const db = readLocalDb();
  db.vehicles = db.vehicles.filter((v) => v.id !== vehicleId);
  writeLocalDb(db);
  return { ok: true };
}

export async function advanceSimulatedDelivery(
  deliveryId: string,
  actorId: string | null
): Promise<void> {
  const db = await loadAllData();
  const delivery = db.deliveries.find((d) => d.id === deliveryId);
  if (!delivery) return;

  const order = db.relief_orders.find((o) => o.id === delivery.order_id);
  const vehicle = db.vehicles.find((v) => v.id === delivery.vehicle_id);
  if (!order || !vehicle) return;

  const nextPct = Math.min(100, delivery.progress_pct + 25);
  const now = new Date().toISOString();

  // Interpolate vehicle coordinates 35% closer to destination
  const nextLat = Number(
    (vehicle.latitude + (order.destination_lat - vehicle.latitude) * 0.4).toFixed(4)
  );
  const nextLng = Number(
    (vehicle.longitude + (order.destination_lng - vehicle.longitude) * 0.4).toFixed(4)
  );

  if (nextPct >= 100) {
    await updateReliefOrderAssignmentAndStatus({
      orderId: order.id,
      nextStatus: 'Delivered',
      actorId,
    });
    return;
  }

  if (isSupabaseConfigured && supabase) {
    await supabase
      .from('deliveries')
      .update({ progress_pct: nextPct, updated_at: now })
      .eq('id', deliveryId);
    await supabase
      .from('vehicles')
      .update({
        latitude: nextLat,
        longitude: nextLng,
        current_location_name: `Simulated GPS (${nextPct}% to ${order.destination_name})`,
        updated_at: now,
      })
      .eq('id', vehicle.id);
    if (order.status === 'Dispatched') {
      await supabase
        .from('relief_orders')
        .update({ status: 'In Transit', updated_at: now })
        .eq('id', order.id);
    }
  } else {
    const local = readLocalDb();
    const d = local.deliveries.find((item) => item.id === deliveryId);
    const v = local.vehicles.find((item) => item.id === vehicle.id);
    const o = local.relief_orders.find((item) => item.id === order.id);
    if (d) {
      d.progress_pct = nextPct;
      d.updated_at = now;
    }
    if (v) {
      v.latitude = nextLat;
      v.longitude = nextLng;
      v.current_location_name = `Simulated GPS (${nextPct}% to ${order.destination_name})`;
      v.updated_at = now;
    }
    if (o && o.status === 'Dispatched') {
      o.status = 'In Transit';
      o.updated_at = now;
    }
    writeLocalDb(local);
  }
}

export async function createRoadReport(params: {
  road_name: string;
  description: string;
  severity: 'Blocked' | 'Hazardous' | 'Slow';
  latitude: number;
  longitude: number;
  radius_km: number;
  actorId: string | null;
}): Promise<RoadReport> {
  const report: RoadReport = {
    id: makeUuid(),
    road_name: params.road_name.trim(),
    description: params.description.trim(),
    severity: params.severity,
    latitude: params.latitude,
    longitude: params.longitude,
    radius_km: params.radius_km,
    is_active: true,
    reported_by: params.actorId,
    created_at: new Date().toISOString(),
  };

  if (isSupabaseConfigured && supabase) {
    await supabase.from('road_reports').insert(report);
  } else {
    const db = readLocalDb();
    db.road_reports.unshift(report);
    writeLocalDb(db);
  }
  return report;
}

export async function toggleRoadReportStatus(reportId: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase
      .from('road_reports')
      .select('is_active')
      .eq('id', reportId)
      .single();
    if (data) {
      await supabase
        .from('road_reports')
        .update({ is_active: !data.is_active })
        .eq('id', reportId);
    }
    return;
  }
  const db = readLocalDb();
  const r = db.road_reports.find((item) => item.id === reportId);
  if (r) {
    r.is_active = !r.is_active;
    writeLocalDb(db);
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
    return;
  }
  const db = readLocalDb();
  const n = db.notifications.find((item) => item.id === id);
  if (n) {
    n.is_read = true;
    writeLocalDb(db);
  }
}

export async function markAllNotificationsRead(): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    await supabase.from('notifications').update({ is_read: true }).eq('is_read', false);
    return;
  }
  const db = readLocalDb();
  db.notifications.forEach((n) => {
    n.is_read = true;
  });
  writeLocalDb(db);
}

async function pushNotification(params: {
  category: AppNotification['category'];
  severity: AppNotification['severity'];
  title: string;
  message: string;
  related_entity_id: string | null;
}): Promise<void> {
  const notif: AppNotification = {
    id: makeUuid(),
    category: params.category,
    severity: params.severity,
    title: params.title,
    message: params.message,
    is_read: false,
    related_entity_id: params.related_entity_id,
    created_at: new Date().toISOString(),
  };

  if (isSupabaseConfigured && supabase) {
    await supabase.from('notifications').insert(notif);
  } else {
    const db = readLocalDb();
    db.notifications.unshift(notif);
    writeLocalDb(db);
  }
}
