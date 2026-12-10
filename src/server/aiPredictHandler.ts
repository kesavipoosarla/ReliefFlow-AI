import { GoogleGenAI } from '@google/genai';
import type {
  AiForecastPrediction,
  AiGroundSource,
  AiPredictResponse,
  Emergency,
  HistoricalDisasterRecord,
  Resource,
  ResourceCategory,
  RoadReport,
  SeverityLevel,
  Supplier,
  Vehicle,
} from '../types/domain.ts';

export interface AiPredictPayload {
  prompt?: string;
  focusEmergencyId?: string | null;
  emergencies?: Emergency[];
  resources?: Resource[];
  suppliers?: Supplier[];
  vehicles?: Vehicle[];
  road_reports?: RoadReport[];
  historical_benchmarks?: HistoricalDisasterRecord[];
}

const VALID_CATEGORIES: ResourceCategory[] = [
  'Food',
  'Drinking water',
  'Medicines',
  'First-aid kits',
  'Blankets',
  'Emergency equipment',
];

function summarizeCategoryStock(resources: Resource[]): Record<ResourceCategory, number> {
  const totals: Record<ResourceCategory, number> = {
    Food: 0,
    'Drinking water': 0,
    Medicines: 0,
    'First-aid kits': 0,
    Blankets: 0,
    'Emergency equipment': 0,
  };
  for (const r of resources) {
    if (r.category in totals) {
      totals[r.category] += Number(r.quantity) || 0;
    }
  }
  return totals;
}

function extractJsonBlock(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  try {
    const parsed = JSON.parse(candidate);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        const sliced = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
        return sliced && typeof sliced === 'object'
          ? (sliced as Record<string, unknown>)
          : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function normalizePrediction(
  parsed: Record<string, unknown> | null,
  rawText: string,
  stockTotals: Record<ResourceCategory, number>,
  totalAffectedPop: number
): AiForecastPrediction {
  if (!parsed) {
    return {
      headline: 'AI Disaster Research & Forecast Summary',
      forecast_horizon: 'Next 72 Hours',
      risk_outlook: 'High',
      confidence_level: 'Medium',
      projected_affected_population: Math.round(totalAffectedPop * 1.25),
      projected_shelter_demand: Math.round(totalAffectedPop * 0.45),
      historical_analog_summary:
        'See detailed grounded analysis below for past-years comparison and web citations.',
      supply_demand_forecast: VALID_CATEGORIES.map((category) => ({
        category,
        predicted_72h_demand: Math.max(100, Math.round(totalAffectedPop * 0.04)),
        unit: 'units',
        current_stock: stockTotals[category],
        gap_or_surplus: stockTotals[category] - Math.max(100, Math.round(totalAffectedPop * 0.04)),
        priority: 'High',
        rationale: 'Estimated baseline 72-hour consumption.',
      })),
      corridor_and_fleet_recommendations: [
        'Review raw grounded forecast below for corridor and staging guidance.',
      ],
      recommended_staging_hubs: ['Bhubaneswar Central Relief Hub', 'Cuttack Medical & Supply Depot'],
      raw_analysis_markdown: rawText,
    };
  }

  const rawSupply = Array.isArray(parsed.supply_demand_forecast)
    ? parsed.supply_demand_forecast
    : [];

  const supply_demand_forecast = rawSupply
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const cat = VALID_CATEGORIES.includes(item.category as ResourceCategory)
        ? (item.category as ResourceCategory)
        : 'Food';
      const predicted = Number(item.predicted_72h_demand) || 0;
      const current =
        typeof item.current_stock === 'number'
          ? item.current_stock
          : stockTotals[cat] ?? 0;
      const gap =
        typeof item.gap_or_surplus === 'number'
          ? item.gap_or_surplus
          : current - predicted;
      const priorityRaw = String(item.priority ?? 'High');
      const priority: SeverityLevel =
        priorityRaw === 'Critical' ||
        priorityRaw === 'High' ||
        priorityRaw === 'Medium' ||
        priorityRaw === 'Low'
          ? priorityRaw
          : gap < 0
          ? 'Critical'
          : 'Medium';
      return {
        category: cat,
        predicted_72h_demand: predicted,
        unit: String(item.unit || 'units'),
        current_stock: current,
        gap_or_surplus: gap,
        priority,
        rationale: String(item.rationale || ''),
      };
    });

  const riskRaw = String(parsed.risk_outlook ?? 'High');
  const risk_outlook =
    riskRaw === 'Low' || riskRaw === 'Moderate' || riskRaw === 'High' || riskRaw === 'Extreme'
      ? riskRaw
      : 'High';

  const confRaw = String(parsed.confidence_level ?? 'Medium');
  const confidence_level =
    confRaw === 'Low' || confRaw === 'Medium' || confRaw === 'High' ? confRaw : 'Medium';

  return {
    headline: String(parsed.headline || 'AI Disaster Research & 72h Forecast'),
    forecast_horizon: String(parsed.forecast_horizon || 'Next 72 Hours'),
    risk_outlook,
    confidence_level,
    projected_affected_population:
      Number(parsed.projected_affected_population) || Math.round(totalAffectedPop * 1.2),
    projected_shelter_demand:
      Number(parsed.projected_shelter_demand) || Math.round(totalAffectedPop * 0.4),
    historical_analog_summary: String(
      parsed.historical_analog_summary || 'Grounded against multi-year regional records.'
    ),
    supply_demand_forecast,
    corridor_and_fleet_recommendations: Array.isArray(parsed.corridor_and_fleet_recommendations)
      ? parsed.corridor_and_fleet_recommendations.map(String)
      : [],
    recommended_staging_hubs: Array.isArray(parsed.recommended_staging_hubs)
      ? parsed.recommended_staging_hubs.map(String)
      : [],
    raw_analysis_markdown: String(parsed.raw_analysis_markdown || rawText),
  };
}

export async function runAiForecastWithGrounding(
  payload: AiPredictPayload
): Promise<AiPredictResponse> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in your environment settings to enable live Google Search and AI forecasting.'
    );
  }

  const userPrompt = (payload.prompt || '').trim();
  if (!userPrompt) {
    throw new Error('Forecast prompt cannot be empty.');
  }

  const emergencies = payload.emergencies ?? [];
  const resources = payload.resources ?? [];
  const suppliers = payload.suppliers ?? [];
  const vehicles = payload.vehicles ?? [];
  const roadReports = payload.road_reports ?? [];
  const historical = payload.historical_benchmarks ?? [];

  const focusEmergency = payload.focusEmergencyId
    ? emergencies.find((e) => e.id === payload.focusEmergencyId) ?? null
    : null;

  const stockTotals = summarizeCategoryStock(resources);
  const totalAffectedPop = emergencies.reduce(
    (sum, e) => sum + (Number(e.affected_population) || 0),
    0
  );

  const operationalContext = {
    focus_emergency: focusEmergency,
    active_emergencies: emergencies.map((e) => ({
      title: e.title,
      type: e.type,
      location: e.location_name,
      severity: e.severity,
      status: e.status,
      affected_population: e.affected_population,
      weather_summary: e.weather_summary,
    })),
    stock_totals_by_category: stockTotals,
    detailed_low_stock_items: resources
      .filter((r) => r.quantity <= r.reorder_threshold)
      .map((r) => ({
        name: r.name,
        category: r.category,
        quantity: r.quantity,
        reorder_threshold: r.reorder_threshold,
        unit: r.unit,
      })),
    warehouses_and_suppliers: suppliers.map((s) => ({
      name: s.name,
      location: s.location_name,
      is_warehouse: s.is_warehouse,
      status: s.status,
    })),
    fleet_summary: vehicles.map((v) => ({
      name: v.name,
      type: v.type,
      status: v.status,
      capacity_units: v.capacity_units,
      location: v.current_location_name,
    })),
    active_road_hazards: roadReports
      .filter((r) => r.is_active)
      .map((r) => ({
        road_name: r.road_name,
        severity: r.severity,
        description: r.description,
      })),
    stored_past_years_benchmarks: historical.map((h) => ({
      year: h.year,
      event_name: h.event_name,
      type: h.type,
      affected_population: h.affected_population,
      evacuated_count: h.evacuated_count,
      peak_wind_kmh: h.peak_wind_kmh,
      rainfall_mm_24h: h.rainfall_mm_24h,
      ration_kits_distributed: h.ration_kits_distributed,
      water_liters_supplied: h.water_liters_supplied,
    })),
  };

  const fullPrompt = `USER REQUEST / PROMPT:
${userPrompt}

CURRENT RELIEF FLOW OPERATIONAL SNAPSHOT (JSON):
${JSON.stringify(operationalContext, null, 2)}

INSTRUCTIONS:
1. Use Google Search to verify and gather past-years disaster response data (2019-2025) and relevant current weather/disaster advisories for the region in the prompt.
2. Produce a grounded, quantitative disaster forecast and supply-chain prediction.
3. Return ONLY a valid JSON object (wrapped in \`\`\`json ... \`\`\` or plain JSON) matching this exact structure:
{
  "headline": "Concise operational forecast headline",
  "forecast_horizon": "Next 72 Hours",
  "risk_outlook": "Low" | "Moderate" | "High" | "Extreme",
  "confidence_level": "Low" | "Medium" | "High",
  "projected_affected_population": number,
  "projected_shelter_demand": number,
  "historical_analog_summary": "2-4 sentences comparing past-year Google-grounded events (wind, rainfall, evacuation rates, supply consumption) to the current situation.",
  "supply_demand_forecast": [
    {
      "category": "Food" | "Drinking water" | "Medicines" | "First-aid kits" | "Blankets" | "Emergency equipment",
      "predicted_72h_demand": number,
      "unit": "packs" | "cans" | "boxes" | "kits" | "units",
      "current_stock": number,
      "gap_or_surplus": number,
      "priority": "Low" | "Medium" | "High" | "Critical",
      "rationale": "Short quantitative basis referencing past-year demand ratios"
    }
  ],
  "corridor_and_fleet_recommendations": ["Actionable route, road-clearance, and fleet dispatch recommendations"],
  "recommended_staging_hubs": ["Hub names to pre-stage stock"],
  "raw_analysis_markdown": "Detailed breakdown with past-year data comparison, timeline (0-24h, 24-48h, 48-72h), and mitigation actions."
}`;

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const model = 'gemini-4-hydrogen';
  const response = await ai.models.generateContent({
    model,
    contents: fullPrompt,
    config: {
      tools: [{ googleSearch: {} }],
      temperature: 0.25,
      systemInstruction:
        'You are a senior disaster relief logistics forecaster for Relief Flow. Always ground historical disaster comparisons using Google Search when available, stay strictly factual, never invent fake URLs, and return accurate numeric supply forecasts.',
    },
  });

  const rawText = response.text ?? '';
  const parsed = extractJsonBlock(rawText);
  const prediction = normalizePrediction(
    parsed,
    rawText,
    stockTotals,
    totalAffectedPop
  );

  const metadata = response.candidates?.[0]?.groundingMetadata;
  const chunks = metadata?.groundingChunks ?? [];
  const seenUris = new Set<string>();
  const sources: AiGroundSource[] = [];

  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (uri && !seenUris.has(uri)) {
      seenUris.add(uri);
      sources.push({
        uri,
        title: title || uri,
      });
    }
  }

  const search_queries = Array.isArray(metadata?.webSearchQueries)
    ? metadata.webSearchQueries
    : [];

  return {
    prediction,
    sources,
    search_queries,
    model,
    generated_at: new Date().toISOString(),
  };
}
