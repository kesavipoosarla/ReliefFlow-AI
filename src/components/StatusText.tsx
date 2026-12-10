import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  Truck,
} from 'lucide-react';
import React from 'react';

export function SemanticStatus({
  label,
  tone,
}: {
  label: string;
  tone: 'critical' | 'warning' | 'success' | 'info' | 'neutral';
}) {
  const styles: Record<typeof tone, string> = {
    critical: 'text-red-700 bg-red-50 border-red-200',
    warning: 'text-orange-700 bg-orange-50 border-orange-200',
    success: 'text-green-700 bg-green-50 border-green-200',
    info: 'text-slate-700 bg-slate-100 border-slate-300',
    neutral: 'text-slate-600 bg-slate-50 border-slate-200',
  };

  const Icon =
    tone === 'critical'
      ? AlertOctagon
      : tone === 'warning'
      ? AlertTriangle
      : tone === 'success'
      ? CheckCircle2
      : tone === 'info'
      ? Truck
      : Clock;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium border rounded whitespace-nowrap shrink-0 ${styles[tone]}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function severityToTone(
  severity: string
): 'critical' | 'warning' | 'success' | 'info' | 'neutral' {
  switch (severity) {
    case 'Critical':
    case 'Blocked':
    case 'Extreme':
      return 'critical';
    case 'High':
    case 'Warning':
    case 'Hazardous':
    case 'Severe':
    case 'Pending':
    case 'Limited':
      return 'warning';
    case 'Delivered':
    case 'Resolved':
    case 'Completed':
    case 'Operational':
    case 'Available':
    case 'Recommended':
      return 'success';
    case 'In Transit':
    case 'Dispatched':
    case 'Approved':
    case 'Preparing':
    case 'Active':
    case 'Assigned':
      return 'info';
    default:
      return 'neutral';
  }
}

export function formatShortTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function SimulatedBanner({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-2 px-3 py-2 text-xs text-slate-700 bg-slate-100 border border-slate-200 rounded">
      <Info className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}
