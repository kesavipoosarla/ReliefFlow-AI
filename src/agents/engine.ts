import { SIMULATED_WEATHER_PRESETS } from '../lib/seedData';
import type {
  AgentLog,
  AppNotification,
  Emergency,
  OrderItem,
  ReliefOrder,
  Resource,
  ResourceCategory,
  RoadReport,
  RouteCandidate,
  SeverityLevel,
  SimulatedWeatherCondition,
  Supplier,
  Vehicle,
  WorkflowResult,
} from '../types/domain';

const ROUTE_DISCLAIMER =
  'Estimated route recommendation only — not a verified safe route.';

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const CORRIDOR_OBSTRUCTION_KM = 2.5;

function pointToSegmentDistanceKm(
  pLat: number,
  pLng: number,
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number
): number {
  const midLatRad = (((aLat + bLat) / 2) * Math.PI) / 180;
  const kmPerDegLat = 111.32;
  const kmPerDegLng = 111.32 * Math.max(0.01, Math.cos(midLatRad));

  const bx = (bLng - aLng) * kmPerDegLng;
  const by = (bLat - aLat) * kmPerDegLat;
  const px = (pLng - aLng) * kmPerDegLng;
  const py = (pLat - aLat) * kmPerDegLat;

  const segLenSq = bx * bx + by * by;
  if (segLenSq === 0) return haversineKm(pLat, pLng, aLat, aLng);

  const t = Math.max(0, Math.min(1, (px * bx + py * by) / segLenSq));
  const projLat = aLat + t * (bLat - aLat);
  const projLng = aLng + t * (bLng - aLng);
  return haversineKm(pLat, pLng, projLat, projLng);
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

/**
 * AGENT 1: Weather Monitoring Agent
 * Evaluates simulated weather conditions for the disaster type & location,
 * determines transport speed penalty, demand multiplier, and priority boost.
 */
export function runWeatherAgent(emergency: Emergency): WorkflowResult['weatherOutput'] {
  const basePreset: SimulatedWeatherCondition =
    SIMULATED_WEATHER_PRESETS[emergency.type] ?? SIMULATED_WEATHER_PRESETS.Other;

  const weather: SimulatedWeatherCondition = {
    ...basePreset,
    region: `${emergency.location_name} (Simulated)`,
  };

  let demandMultiplier = 1.0;
  let speedPenaltyFactor = 1.0;
  let priorityRecommended: SeverityLevel = emergency.severity;
  let status: AgentLog['execution_status'] = 'Completed';

  if (weather.risk_level === 'Extreme') {
    demandMultiplier = 1.3;
    speedPenaltyFactor = 1.55;
    priorityRecommended = 'Critical';
    status = 'Warning';
  } else if (weather.risk_level === 'Severe') {
    demandMultiplier = 1.2;
    speedPenaltyFactor = 1.35;
    if (priorityRecommended === 'Low' || priorityRecommended === 'Medium') {
      priorityRecommended = 'High';
    }
    status = 'Warning';
  } else if (weather.risk_level === 'Elevated') {
    demandMultiplier = 1.1;
    speedPenaltyFactor = 1.15;
  }

  const recommendation = `${weather.condition} · ${weather.wind_kmh} km/h wind · ${weather.rainfall_mm_hr} mm/hr rain · Risk: ${weather.risk_level} (${demandMultiplier.toFixed(2)}x demand, Priority ${priorityRecommended})`;

  return {
    weather,
    demandMultiplier,
    speedPenaltyFactor,
    priorityRecommended,
    recommendation,
    status,
  };
}

/**
 * AGENT 2: Resource Allocation Agent
 * Collaborates with Agent 1's demandMultiplier to calculate essential supplies,
 * audit warehouse inventory, flag shortages, and rank suppliers by stock + proximity.
 */
export function runResourceAgent(
  emergency: Emergency,
  weatherOutput: WorkflowResult['weatherOutput'],
  suppliers: Supplier[],
  resources: Resource[]
): WorkflowResult['resourceOutput'] {
  const scale =
    Math.max(1, Math.round(emergency.affected_population / 25)) *
    weatherOutput.demandMultiplier;

  const demandProfile: Array<{ category: ResourceCategory; factor: number }> = [
    { category: 'Food', factor: 1.0 },
    { category: 'Drinking water', factor: 0.7 },
    { category: 'First-aid kits', factor: 0.25 },
    { category: 'Medicines', factor: 0.18 },
    { category: 'Blankets', factor: 0.5 },
    { category: 'Emergency equipment', factor: 0.08 },
  ];

  // Score operational suppliers by total stock coverage & inverse distance
  const operationalSuppliers = suppliers.filter((s) => s.status !== 'Offline');
  let bestSupplier: Supplier | null = null;
  let bestScore = -Infinity;

  for (const sup of operationalSuppliers) {
    const supResources = resources.filter((r) => r.supplier_id === sup.id);
    const totalQty = supResources.reduce((acc, r) => acc + r.quantity, 0);
    const dist = haversineKm(
      sup.latitude,
      sup.longitude,
      emergency.latitude,
      emergency.longitude
    );
    const score = totalQty * 0.6 - dist * 8 + (sup.is_warehouse ? 150 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestSupplier = sup;
    }
  }

  const requirements = demandProfile.map(({ category, factor }) => {
    const requiredQty = Math.max(15, Math.round(scale * factor));
    const categoryPool = resources.filter((r) => r.category === category);
    const availableFromSelected = bestSupplier
      ? categoryPool.find((r) => r.supplier_id === bestSupplier!.id) ?? null
      : null;
    const matchedResource =
      availableFromSelected ??
      categoryPool.sort((a, b) => b.quantity - a.quantity)[0] ??
      null;
    const availableQty = categoryPool.reduce((acc, r) => acc + r.quantity, 0);
    const shortageQty = Math.max(0, requiredQty - availableQty);

    return {
      category,
      requiredQty,
      availableQty,
      shortageQty,
      matchedResource,
    };
  });

  const shortages = requirements
    .filter(
      (req) =>
        req.shortageQty > 0 ||
        (req.matchedResource &&
          req.matchedResource.quantity <= req.matchedResource.reorder_threshold)
    )
    .map((req) => ({
      category: req.category,
      deficit:
        req.shortageQty > 0
          ? req.shortageQty
          : Math.max(
              0,
              (req.matchedResource?.reorder_threshold ?? 0) -
                (req.matchedResource?.quantity ?? 0)
            ),
    }));

  const distText = bestSupplier
    ? `${haversineKm(
        bestSupplier.latitude,
        bestSupplier.longitude,
        emergency.latitude,
        emergency.longitude
      ).toFixed(1)} km`
    : 'N/A';

  const status: AgentLog['execution_status'] =
    shortages.length > 0 ? 'Warning' : 'Completed';

  const recommendation = bestSupplier
    ? `Source: ${bestSupplier.name} (${distText}) · ${weatherOutput.demandMultiplier.toFixed(2)}x demand · ${
        shortages.length > 0
          ? `Shortages: ${shortages.map((s) => s.category).join(', ')}`
          : 'Stock sufficient'
      }`
    : 'No operational supplier available';

  return {
    selectedSupplier: bestSupplier,
    requirements,
    shortages,
    recommendation,
    status,
  };
}

/**
 * AGENT 3: Route Optimisation Agent
 * Evaluates 3 candidate routes between Agent 2's selected supplier and the emergency,
 * checks proximity to active road_reports + Agent 1's weather speed penalty.
 */
export function runRouteAgent(
  emergency: Emergency,
  supplier: Supplier | null,
  weatherOutput: WorkflowResult['weatherOutput'],
  roadReports: RoadReport[]
): WorkflowResult['routeOutput'] {
  const originLat = supplier?.latitude ?? emergency.latitude + 0.35;
  const originLng = supplier?.longitude ?? emergency.longitude - 0.15;
  const destLat = emergency.latitude;
  const destLng = emergency.longitude;

  const midLat = (originLat + destLat) / 2;
  const midLng = (originLng + destLng) / 2;
  const dLat = destLat - originLat;
  const dLng = destLng - originLng;

  const orthoLat = -dLng * 0.28;
  const orthoLng = dLat * 0.28;

  const rawCorridors: Array<{ id: string; label: string; waypoints: [number, number][] }> = [
    {
      id: 'corridor-direct',
      label: 'Direct Highway Corridor',
      waypoints: [
        [originLat, originLng],
        [midLat, midLng],
        [destLat, destLng],
      ],
    },
    {
      id: 'corridor-inland',
      label: 'Western Inland Bypass',
      waypoints: [
        [originLat, originLng],
        [midLat - Math.abs(orthoLat) * 0.9 - 0.08, midLng - Math.abs(orthoLng) * 1.15 - 0.14],
        [destLat, destLng],
      ],
    },
    {
      id: 'corridor-secondary',
      label: 'Eastern Secondary Route',
      waypoints: [
        [originLat, originLng],
        [midLat + Math.abs(orthoLat) * 0.9 + 0.06, midLng + Math.abs(orthoLng) * 1.1 + 0.12],
        [destLat, destLng],
      ],
    },
  ];

  const activeReports = roadReports.filter((r) => r.is_active);

  const candidates: RouteCandidate[] = rawCorridors.map((corridor) => {
    let totalDist = 0;
    for (let i = 0; i < corridor.waypoints.length - 1; i++) {
      totalDist += haversineKm(
        corridor.waypoints[i][0],
        corridor.waypoints[i][1],
        corridor.waypoints[i + 1][0],
        corridor.waypoints[i + 1][1]
      );
    }

    const warnings: string[] = [];
    let isBlocked = false;
    let isHazardous = false;

    for (const report of activeReports) {
      let minDist = Infinity;
      for (let i = 0; i < corridor.waypoints.length - 1; i++) {
        const d = pointToSegmentDistanceKm(
          report.latitude,
          report.longitude,
          corridor.waypoints[i][0],
          corridor.waypoints[i][1],
          corridor.waypoints[i + 1][0],
          corridor.waypoints[i + 1][1]
        );
        if (d < minDist) minDist = d;
      }

      const thresholdKm = Math.max(
        CORRIDOR_OBSTRUCTION_KM,
        Number(report.radius_km) || 0
      );

      if (minDist <= thresholdKm) {
        warnings.push(
          `${report.severity}: ${report.road_name} (${minDist.toFixed(1)} km from corridor)`
        );
        if (report.severity === 'Blocked') isBlocked = true;
        else isHazardous = true;
      }
    }

    if (weatherOutput.weather.risk_level === 'Extreme') {
      warnings.push(`Wind ${weatherOutput.weather.wind_kmh} km/h`);
    }

    const avgSpeedKmh = isBlocked ? 14 : isHazardous ? 28 : 42;
    const estimatedHours =
      (totalDist / avgSpeedKmh) * weatherOutput.speedPenaltyFactor;

    return {
      id: corridor.id,
      label: corridor.label,
      waypoints: corridor.waypoints,
      distance_km: Number(totalDist.toFixed(1)),
      estimated_hours: Number(estimatedHours.toFixed(1)),
      status: isBlocked ? 'Blocked' : isHazardous ? 'Affected' : 'Recommended',
      warnings,
      disclaimer: ROUTE_DISCLAIMER,
    };
  });

  const sorted = [...candidates].sort((a, b) => {
    const rank = { Recommended: 0, Affected: 1, Blocked: 2 };
    if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
    return a.estimated_hours - b.estimated_hours;
  });

  const recommendedRoute = sorted[0] ?? null;
  const affectedRoutesCount = candidates.filter((c) => c.status !== 'Recommended').length;
  const status: AgentLog['execution_status'] =
    recommendedRoute?.status === 'Blocked' || affectedRoutesCount > 0
      ? 'Warning'
      : 'Completed';

  const recommendation = recommendedRoute
    ? `${recommendedRoute.label} · ${recommendedRoute.distance_km} km · ~${recommendedRoute.estimated_hours} hrs · ${affectedRoutesCount} flagged. ${ROUTE_DISCLAIMER}`
    : ROUTE_DISCLAIMER;

  return {
    candidates,
    recommendedRoute,
    affectedRoutesCount,
    recommendation,
    status,
  };
}

/**
 * AGENT 4: Logistics Coordination Agent
 * Combines Agent 1 (weather), Agent 2 (supplier & supplies), and Agent 3 (route)
 * to assign the best vehicle and draft a Pending Relief Order requiring human approval.
 */
export function runLogisticsAgent(
  emergency: Emergency,
  weatherOutput: WorkflowResult['weatherOutput'],
  resourceOutput: WorkflowResult['resourceOutput'],
  routeOutput: WorkflowResult['routeOutput'],
  vehicles: Vehicle[],
  actorId: string | null
): WorkflowResult['logisticsOutput'] {
  const requiredLoadUnits = resourceOutput.requirements.reduce(
    (sum, r) => sum + Math.min(r.requiredQty, Math.max(20, r.availableQty)),
    0
  );

  const availableVehicles = vehicles.filter((v) => v.status === 'Available');
  const pool = availableVehicles.length > 0 ? availableVehicles : vehicles;

  const ranked = [...pool].sort((a, b) => {
    const aAvail = a.status === 'Available' ? 1 : 0;
    const bAvail = b.status === 'Available' ? 1 : 0;
    if (aAvail !== bAvail) return bAvail - aAvail;

    const needsAllTerrain =
      emergency.type === 'Flood' ||
      emergency.type === 'Cyclone' ||
      routeOutput.recommendedRoute?.status !== 'Recommended';

    const aBonus =
      needsAllTerrain && (a.type === 'Boat / Amphibious' || a.type === '4x4 Relief Van')
        ? 400
        : 0;
    const bBonus =
      needsAllTerrain && (b.type === 'Boat / Amphibious' || b.type === '4x4 Relief Van')
        ? 400
        : 0;

    const aCapScore = a.capacity_units >= requiredLoadUnits ? 200 : a.capacity_units / 20;
    const bCapScore = b.capacity_units >= requiredLoadUnits ? 200 : b.capacity_units / 20;

    return bBonus + bCapScore - (aBonus + aCapScore);
  });

  const selectedVehicle = ranked[0] ?? null;
  const orderId = makeUuid();
  const orderCode = `RLF-2026-${Math.floor(200 + Math.random() * 799)}`;
  const now = new Date().toISOString();

  const orderItems: OrderItem[] = resourceOutput.requirements
    .slice(0, 4)
    .map((req) => ({
      id: makeUuid(),
      order_id: orderId,
      resource_id: req.matchedResource?.id ?? null,
      resource_category: req.category,
      resource_name: req.matchedResource?.name ?? `${req.category} Kit`,
      quantity: Math.max(
        10,
        Math.min(req.requiredQty, req.matchedResource?.quantity ?? req.requiredQty)
      ),
      unit: req.matchedResource?.unit ?? 'units',
    }));

  const operationalSummary = `Dispatch ${selectedVehicle ? selectedVehicle.name : 'assigned vehicle'} from ${resourceOutput.selectedSupplier?.name ?? 'regional depot'} via ${routeOutput.recommendedRoute?.label ?? 'recommended corridor'} for ${emergency.title} (${weatherOutput.priorityRecommended} priority, human approval required).`;

  const generatedOrder: ReliefOrder = {
    id: orderId,
    order_code: orderCode,
    emergency_id: emergency.id,
    destination_name: emergency.location_name,
    destination_lat: emergency.latitude,
    destination_lng: emergency.longitude,
    priority: weatherOutput.priorityRecommended,
    supplier_id: resourceOutput.selectedSupplier?.id ?? null,
    vehicle_id: selectedVehicle?.id ?? null,
    status: 'Pending',
    ai_plan_summary: operationalSummary,
    approved_by: null,
    approved_at: null,
    created_by: actorId,
    created_at: now,
    updated_at: now,
  };

  const status: AgentLog['execution_status'] =
    selectedVehicle && selectedVehicle.status === 'Available'
      ? 'Completed'
      : 'Warning';

  const recommendation = `${orderCode} · ${selectedVehicle?.name ?? 'No vehicle'} · ${routeOutput.recommendedRoute?.label ?? 'Manual route'} · Approval pending`;

  return {
    selectedVehicle,
    generatedOrder,
    orderItems,
    operationalSummary,
    recommendation,
    status,
  };
}

/**
 * Executes the complete 4-agent collaborative workflow sequentially and returns
 * structured agent logs, generated pending relief order, and system notifications.
 */
export function executeMultiAgentWorkflow(params: {
  emergency: Emergency;
  suppliers: Supplier[];
  resources: Resource[];
  vehicles: Vehicle[];
  roadReports: RoadReport[];
  actorId: string | null;
}): WorkflowResult {
  const { emergency, suppliers, resources, vehicles, roadReports, actorId } = params;
  const now = new Date().toISOString();

  const weatherOutput = runWeatherAgent(emergency);
  const resourceOutput = runResourceAgent(emergency, weatherOutput, suppliers, resources);
  const routeOutput = runRouteAgent(
    emergency,
    resourceOutput.selectedSupplier,
    weatherOutput,
    roadReports
  );
  const logisticsOutput = runLogisticsAgent(
    emergency,
    weatherOutput,
    resourceOutput,
    routeOutput,
    vehicles,
    actorId
  );

  const orderId = logisticsOutput.generatedOrder.id;

  const logs: AgentLog[] = [
    {
      id: makeUuid(),
      emergency_id: emergency.id,
      order_id: orderId,
      agent_name: 'Weather Monitoring Agent',
      current_task: `Analyze simulated weather telemetry for ${emergency.location_name}`,
      execution_status: weatherOutput.status,
      recommendation: weatherOutput.recommendation,
      payload: {
        wind_kmh: weatherOutput.weather.wind_kmh,
        rainfall_mm_hr: weatherOutput.weather.rainfall_mm_hr,
        risk_level: weatherOutput.weather.risk_level,
        demandMultiplier: weatherOutput.demandMultiplier,
      },
      executed_at: now,
    },
    {
      id: makeUuid(),
      emergency_id: emergency.id,
      order_id: orderId,
      agent_name: 'Resource Allocation Agent',
      current_task: `Evaluate inventory & suppliers for ${emergency.affected_population.toLocaleString()} affected people`,
      execution_status: resourceOutput.status,
      recommendation: resourceOutput.recommendation,
      payload: {
        supplierId: resourceOutput.selectedSupplier?.id ?? null,
        shortages: resourceOutput.shortages,
      },
      executed_at: now,
    },
    {
      id: makeUuid(),
      emergency_id: emergency.id,
      order_id: orderId,
      agent_name: 'Route Optimisation Agent',
      current_task: `Compare delivery corridors & active road block reports`,
      execution_status: routeOutput.status,
      recommendation: routeOutput.recommendation,
      payload: {
        recommendedRoute: routeOutput.recommendedRoute?.label ?? null,
        distance_km: routeOutput.recommendedRoute?.distance_km ?? 0,
        affectedRoutesCount: routeOutput.affectedRoutesCount,
      },
      executed_at: now,
    },
    {
      id: makeUuid(),
      emergency_id: emergency.id,
      order_id: orderId,
      agent_name: 'Logistics Coordination Agent',
      current_task: `Synthesize multi-agent plan & generate ${logisticsOutput.generatedOrder.order_code}`,
      execution_status: logisticsOutput.status,
      recommendation: logisticsOutput.recommendation,
      payload: {
        orderCode: logisticsOutput.generatedOrder.order_code,
        vehicleId: logisticsOutput.selectedVehicle?.id ?? null,
      },
      executed_at: now,
    },
  ];

  const notifications: AppNotification[] = [];

  if (
    weatherOutput.weather.risk_level === 'Severe' ||
    weatherOutput.weather.risk_level === 'Extreme'
  ) {
    notifications.push({
      id: makeUuid(),
      category: 'weather',
      severity: weatherOutput.weather.risk_level === 'Extreme' ? 'critical' : 'warning',
      title: `${weatherOutput.weather.risk_level} Weather Alert: ${emergency.location_name}`,
      message: weatherOutput.weather.advisory,
      is_read: false,
      related_entity_id: emergency.id,
      created_at: now,
    });
  }

  if (resourceOutput.shortages.length > 0) {
    notifications.push({
      id: makeUuid(),
      category: 'shortage',
      severity: 'warning',
      title: `Resource Shortage Identified (${resourceOutput.shortages.length} categories)`,
      message: `Shortfall detected in ${resourceOutput.shortages
        .map((s) => s.category)
        .join(', ')} for ${emergency.title}.`,
      is_read: false,
      related_entity_id: emergency.id,
      created_at: now,
    });
  }

  notifications.push({
    id: makeUuid(),
    category: 'approval',
    severity: 'warning',
    title: `Pending Approval: ${logisticsOutput.generatedOrder.order_code}`,
    message: `Coordinated relief plan generated for ${emergency.title}. Coordinator approval required before dispatch.`,
    is_read: false,
    related_entity_id: orderId,
    created_at: now,
  });

  return {
    weatherOutput,
    resourceOutput,
    routeOutput,
    logisticsOutput,
    logs,
    notifications,
  };
}
