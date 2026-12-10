export type UserRole = 'administrator' | 'coordinator';

export type EmergencyType =
  | 'Flood'
  | 'Cyclone'
  | 'Earthquake'
  | 'Landslide'
  | 'Heatwave'
  | 'Wildfire'
  | 'Other';

export type SeverityLevel = 'Low' | 'Medium' | 'High' | 'Critical';

export type EmergencyStatus = 'Active' | 'Monitoring' | 'Contained' | 'Resolved';

export type ResourceCategory =
  | 'Food'
  | 'Drinking water'
  | 'Medicines'
  | 'First-aid kits'
  | 'Blankets'
  | 'Emergency equipment';

export type VehicleType =
  | 'Heavy Truck'
  | '4x4 Relief Van'
  | 'Refrigerated Truck'
  | 'Boat / Amphibious'
  | 'Rescue Helicopter';

export type VehicleStatus = 'Available' | 'Assigned' | 'In Transit' | 'Maintenance';

export type OrderStatus =
  | 'Pending'
  | 'Approved'
  | 'Preparing'
  | 'Dispatched'
  | 'In Transit'
  | 'Delivered';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  created_at: string;
}

export interface Emergency {
  id: string;
  title: string;
  type: EmergencyType;
  location_name: string;
  latitude: number;
  longitude: number;
  severity: SeverityLevel;
  affected_population: number;
  status: EmergencyStatus;
  weather_summary: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Supplier {
  id: string;
  name: string;
  contact_person: string;
  phone: string;
  location_name: string;
  latitude: number;
  longitude: number;
  is_warehouse: boolean;
  status: 'Operational' | 'Limited' | 'Offline';
  created_at: string;
}

export interface Resource {
  id: string;
  supplier_id: string;
  category: ResourceCategory;
  name: string;
  quantity: number;
  unit: string;
  reorder_threshold: number;
  updated_at: string;
}

export interface Vehicle {
  id: string;
  registration_number: string;
  name: string;
  type: VehicleType;
  capacity_units: number;
  status: VehicleStatus;
  current_location_name: string;
  latitude: number;
  longitude: number;
  assigned_order_id: string | null;
  updated_at: string;
}

export interface ReliefOrder {
  id: string;
  order_code: string;
  emergency_id: string;
  destination_name: string;
  destination_lat: number;
  destination_lng: number;
  priority: SeverityLevel;
  supplier_id: string | null;
  vehicle_id: string | null;
  status: OrderStatus;
  ai_plan_summary: string;
  approved_by: string | null;
  approved_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  resource_id: string | null;
  resource_category: ResourceCategory;
  resource_name: string;
  quantity: number;
  unit: string;
}

export interface Delivery {
  id: string;
  order_id: string;
  vehicle_id: string | null;
  route_label: string;
  estimated_distance_km: number;
  progress_pct: number;
  route_warning: string | null;
  started_at: string | null;
  completed_at: string | null;
  updated_at: string;
}

export interface RoadReport {
  id: string;
  road_name: string;
  description: string;
  severity: 'Blocked' | 'Hazardous' | 'Slow';
  latitude: number;
  longitude: number;
  radius_km: number;
  is_active: boolean;
  reported_by: string | null;
  created_at: string;
}

export interface AgentLog {
  id: string;
  emergency_id: string | null;
  order_id: string | null;
  agent_name:
    | 'Weather Monitoring Agent'
    | 'Resource Allocation Agent'
    | 'Route Optimisation Agent'
    | 'Logistics Coordination Agent';
  current_task: string;
  execution_status: 'Idle' | 'Running' | 'Completed' | 'Warning';
  recommendation: string;
  payload: Record<string, unknown>;
  executed_at: string;
}

export interface AppNotification {
  id: string;
  category: 'emergency' | 'weather' | 'shortage' | 'approval' | 'delivery';
  severity: 'info' | 'warning' | 'critical' | 'success';
  title: string;
  message: string;
  is_read: boolean;
  related_entity_id: string | null;
  created_at: string;
}

export interface SimulatedWeatherCondition {
  region: string;
  condition: string;
  wind_kmh: number;
  rainfall_mm_hr: number;
  visibility_km: number;
  risk_level: 'Normal' | 'Elevated' | 'Severe' | 'Extreme';
  advisory: string;
  is_simulated: true;
}

export interface RouteCandidate {
  id: string;
  label: string;
  waypoints: [number, number][];
  distance_km: number;
  estimated_hours: number;
  status: 'Recommended' | 'Affected' | 'Blocked';
  warnings: string[];
  disclaimer: string;
}

export interface WorkflowResult {
  weatherOutput: {
    weather: SimulatedWeatherCondition;
    demandMultiplier: number;
    speedPenaltyFactor: number;
    priorityRecommended: SeverityLevel;
    recommendation: string;
    status: AgentLog['execution_status'];
  };
  resourceOutput: {
    selectedSupplier: Supplier | null;
    requirements: Array<{
      category: ResourceCategory;
      requiredQty: number;
      availableQty: number;
      shortageQty: number;
      matchedResource: Resource | null;
    }>;
    shortages: Array<{ category: ResourceCategory; deficit: number }>;
    recommendation: string;
    status: AgentLog['execution_status'];
  };
  routeOutput: {
    candidates: RouteCandidate[];
    recommendedRoute: RouteCandidate | null;
    affectedRoutesCount: number;
    recommendation: string;
    status: AgentLog['execution_status'];
  };
  logisticsOutput: {
    selectedVehicle: Vehicle | null;
    generatedOrder: ReliefOrder;
    orderItems: OrderItem[];
    operationalSummary: string;
    recommendation: string;
    status: AgentLog['execution_status'];
  };
  logs: AgentLog[];
  notifications: AppNotification[];
}

export interface HistoricalDisasterRecord {
  id: string;
  year: number;
  month: string;
  event_name: string;
  type: EmergencyType;
  region: string;
  affected_districts: number;
  affected_population: number;
  evacuated_count: number;
  peak_wind_kmh: number | null;
  rainfall_mm_24h: number | null;
  shelters_activated: number;
  relief_teams_deployed: number;
  ration_kits_distributed: number;
  water_liters_supplied: number;
  medical_camps: number;
  corridors_disrupted: string;
  operational_lesson: string;
  source_note: string;
}

export interface AiGroundSource {
  title: string;
  uri: string;
}

export interface AiForecastSupplyItem {
  category: ResourceCategory;
  predicted_72h_demand: number;
  unit: string;
  current_stock: number;
  gap_or_surplus: number;
  priority: SeverityLevel;
  rationale: string;
}

export interface AiForecastPrediction {
  headline: string;
  forecast_horizon: string;
  risk_outlook: 'Low' | 'Moderate' | 'High' | 'Extreme';
  confidence_level: 'Low' | 'Medium' | 'High';
  projected_affected_population: number;
  projected_shelter_demand: number;
  historical_analog_summary: string;
  supply_demand_forecast: AiForecastSupplyItem[];
  corridor_and_fleet_recommendations: string[];
  recommended_staging_hubs: string[];
  raw_analysis_markdown: string;
}

export interface AiPredictResponse {
  prediction: AiForecastPrediction;
  sources: AiGroundSource[];
  search_queries: string[];
  model: string;
  generated_at: string;
}

export interface AppDatabaseState {
  profiles: Profile[];
  emergencies: Emergency[];
  suppliers: Supplier[];
  resources: Resource[];
  vehicles: Vehicle[];
  relief_orders: ReliefOrder[];
  order_items: OrderItem[];
  deliveries: Delivery[];
  road_reports: RoadReport[];
  agent_logs: AgentLog[];
  notifications: AppNotification[];
}
