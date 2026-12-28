import IntroSlider from "./intro-slider";
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  AlertTriangle,
  Database,
  Droplets,
  Gauge,
  ShieldCheck,
  Waves,
  Zap,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRefresh } from '../../app/use-refresh'

interface IndustrialRecord {
  bucket_start: string
  machine_state: string
  pump_speed_rpm: number | null
  pump_current_a: number | null
  line_pressure_kpa: number | null
  inlet_flow_lpm: number | null
  outlet_flow_lpm: number | null
  tank_level_pct: number | null
  bearing_temperature_c: number | null
  bearing_vibration_mms: number | null
  alarm_code: number | null
  quality_flag: boolean
  available_tags: number
  complete_tags: number
  clean_available_tags: number
  invalid_samples: number
  missing_samples: number
}

interface LiveTelemetry {
  recorded_at: string
  machine_state: string
  pump_speed: number | null
  pump_current: number | null
  line_pressure: number | null
  inlet_flow: number | null
  outlet_flow: number | null
  tank_level: number | null
  bearing_temperature: number | null
  bearing_vibration: number | null
  alarm_code: number | null
  quality_flag: boolean | null
  available_tags: number
}

interface LivePoint {
  timestamp: string
  time: string
  pumpSpeed: number | null
  pumpCurrent: number | null
  pressure: number | null
  inletFlow: number | null
  outletFlow: number | null
  tankLevel: number | null
  temperature: number | null
  vibration: number | null
  alarmCode: number | null
}

interface ApiResponse<T> {
  data: T
  count?: number
}

async function fetchApi<T>(path: string): Promise<T> {
  const response = await fetch(path)
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`)
  }
  return response.json() as Promise<T>
}

function formatValue(value: number | null | undefined, digits = 1) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value)
}

function formatTimestamp(value?: string) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'medium',
  }).format(new Date(value))
}

function Sparkline({ data, tone }: { data: (number | null)[]; tone: string }) {
  const values = data.filter((v): v is number => v !== null && Number.isFinite(v));
  if (values.length < 2) return <div className="metric-sparkline-layout metric-sparkline-empty" />;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = (max - min) * 0.12 || Math.max(Math.abs(max) * 0.05, 0.5);
  const low = min - pad;
  const high = max + pad;
  const top = 8, bottom = 65;
  const height = bottom - top;
  const points = values.map((v, i) => ({
    x: (i / (values.length - 1)) * 1000,
    y: bottom - ((v - low) / (high - low)) * height,
  }));
  const line = points.map(p => p.x + "," + p.y).join(" ");
  const last = points[points.length - 1];
  const fmt = (v: number) => Number(v.toFixed(Math.abs(v) < 10 ? 2 : 1)).toLocaleString();

  return (
    <div className="metric-sparkline-layout">
      <svg className="metric-sparkline-axis" viewBox="0 0 52 88" preserveAspectRatio="none" aria-hidden="true">
        {[0, 0.25, 0.5, 0.75, 1].map(step => {
          const y = top + height * step;
          return <text key={step} x="48" y={y + 3} textAnchor="end" className="sparkline-axis-label">{fmt(high - (high - low) * step)}</text>;
        })}
      </svg>
      <svg className={"metric-sparkline metric-sparkline-" + tone} viewBox="0 0 1000 88" preserveAspectRatio="none">
        {[0, 0.25, 0.5, 0.75, 1].map(step => {
          const y = top + height * step;
          return <line key={step} x1="0" x2="1000" y1={y} y2={y} className="sparkline-grid" />;
        })}
        {[0, 0.25, 0.5, 0.75, 1].map(step => {
          const x = step * 1000;
          return <line key={step} x1={x} x2={x} y1={top} y2={bottom} className="sparkline-grid sparkline-grid-vertical" />;
        })}
        <polyline points={line} className="sparkline-line" />
        <circle cx={last.x} cy={last.y} r="2.4" className="sparkline-point" />
      </svg>
    </div>
  );
}
export default function DashboardPage() {
  const { t } = useTranslation()
  const { interval } = useRefresh()
  const [liveData, setLiveData] = useState<LiveTelemetry | null>(null)
  const [streamConnected, setStreamConnected] = useState(false)
  const [livePoints, setLivePoints] = useState<LivePoint[]>([])
  const latestIncomingRef = useRef<LiveTelemetry | null>(null)
  const lastAppliedTimestampRef = useRef<string | null>(null)

  useEffect(() => {
    const eventSource = new EventSource('/api/v1/industrial/stream')

    eventSource.onopen = () => setStreamConnected(true)

    eventSource.onmessage = (event) => {
      try {
        const incoming = JSON.parse(event.data) as LiveTelemetry
        latestIncomingRef.current = incoming
      } catch {
        // Ignore malformed stream messages.
      }
    }

    eventSource.onerror = () => setStreamConnected(false)

    return () => {
      eventSource.close()
      setStreamConnected(false)
    }
  }, [])

  useEffect(() => {
    const applyLatest = () => {
      const incoming = latestIncomingRef.current
      if (!incoming || incoming.recorded_at === lastAppliedTimestampRef.current) return

      lastAppliedTimestampRef.current = incoming.recorded_at
      setLiveData(incoming)
      setLivePoints((previous) => {
        const next = previous.filter((point) => point.timestamp !== incoming.recorded_at)
        next.push({
          timestamp: incoming.recorded_at,
          time: new Date(incoming.recorded_at).toLocaleTimeString(),
          pumpSpeed: incoming.pump_speed,
          pumpCurrent: incoming.pump_current,
          pressure: incoming.line_pressure,
          inletFlow: incoming.inlet_flow,
          outletFlow: incoming.outlet_flow,
          tankLevel: incoming.tank_level,
          temperature: incoming.bearing_temperature,
          vibration: incoming.bearing_vibration,
          alarmCode: incoming.alarm_code,
        })
        return next.slice(-120)
      })
    }

    applyLatest()
    const timer = window.setInterval(applyLatest, interval * 1000)
    return () => window.clearInterval(timer)
  }, [interval])


  const latestQuery = useQuery({
    queryKey: ['industrial', 'latest'],
    queryFn: () => fetchApi<ApiResponse<IndustrialRecord>>('/api/v1/industrial/latest'),
    retry: 2,
  })

  const historyQuery = useQuery({
    queryKey: ['industrial', 'history', 60],
    queryFn: () => fetchApi<ApiResponse<IndustrialRecord[]>>('/api/v1/industrial/history?limit=60'),
    refetchInterval: 60000,
    retry: 2,
  })

  const historicalLatest = latestQuery.data?.data
  const latest = liveData
    ? {
        ...historicalLatest,
        bucket_start: liveData.recorded_at,
        machine_state: liveData.machine_state,
        pump_speed_rpm: liveData.pump_speed,
        pump_current_a: liveData.pump_current,
        line_pressure_kpa: liveData.line_pressure,
        inlet_flow_lpm: liveData.inlet_flow,
        outlet_flow_lpm: liveData.outlet_flow,
        tank_level_pct: liveData.tank_level,
        bearing_temperature_c: liveData.bearing_temperature,
        bearing_vibration_mms: liveData.bearing_vibration,
        alarm_code: liveData.alarm_code ?? 0,
        quality_flag: liveData.quality_flag ?? false,
        available_tags: liveData.available_tags,
        complete_tags: liveData.available_tags,
      }
    : historicalLatest

  const history = useMemo(
    () => [...(historyQuery.data?.data ?? [])].reverse(),
    [historyQuery.data],
  )

  const chartData = useMemo(() => {
    const historicalPoints = history.map((item) => ({
      timestamp: item.bucket_start,
      time: new Date(item.bucket_start).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
      pumpSpeed: item.pump_speed_rpm,
      pumpCurrent: item.pump_current_a,
      pressure: item.line_pressure_kpa,
      inletFlow: item.inlet_flow_lpm,
      outletFlow: item.outlet_flow_lpm,
      tankLevel: item.tank_level_pct,
      temperature: item.bearing_temperature_c,
      vibration: item.bearing_vibration_mms,
      alarmCode: item.alarm_code,
    }))

    const pointsByTimestamp = new Map(
      historicalPoints.map((point) => [point.timestamp, point]),
    )

    for (const point of livePoints) {
      pointsByTimestamp.set(point.timestamp, point)
    }

    return [...pointsByTimestamp.values()]
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
      .slice(-120)
  }, [history, livePoints])

  const metrics = [
    {
      key: 'pumpSpeed',
      value: formatValue(latest?.pump_speed_rpm, 0),
      unit: 'RPM',
      icon: Gauge,
      tone: 'blue',
      trend: chartData.map((point) => point.pumpSpeed),
    },
    {
      key: 'pressure',
      value: formatValue(latest?.line_pressure_kpa, 1),
      unit: 'kPa',
      icon: Waves,
      tone: 'cyan',
      trend: chartData.map((point) => point.pressure),
    },
    {
      key: 'tankLevel',
      value: formatValue(latest?.tank_level_pct, 1),
      unit: '%',
      icon: Database,
      tone: 'green',
      trend: chartData.map((point) => point.tankLevel),
    },
    {
      key: 'bearingTemperature',
      value: formatValue(latest?.bearing_temperature_c, 1),
      unit: '°C',
      icon: Activity,
      tone: 'orange',
      trend: chartData.map((point) => point.temperature),
    },
    {
      key: 'pumpCurrent',
      value: formatValue(latest?.pump_current_a, 1),
      unit: 'A',
      icon: Zap,
      tone: 'blue',
      trend: chartData.map((point) => point.pumpCurrent),
    },
    {
      key: 'inletFlow',
      value: formatValue(latest?.inlet_flow_lpm, 1),
      unit: 'L/min',
      icon: Droplets,
      tone: 'cyan',
      trend: chartData.map((point) => point.inletFlow),
    },
    {
      key: 'outletFlow',
      value: formatValue(latest?.outlet_flow_lpm, 1),
      unit: 'L/min',
      icon: Droplets,
      tone: 'green',
      trend: chartData.map((point) => point.outletFlow),
    },
    {
      key: 'bearingVibration',
      value: formatValue(latest?.bearing_vibration_mms, 2),
      unit: 'mm/s',
      icon: Activity,
      tone: 'orange',
      trend: chartData.map((point) => point.vibration),
    },
    {
      key: 'alarmCode',
      value: formatValue(latest?.alarm_code, 0),
      unit: 'ID',
      icon: AlertTriangle,
      tone: 'orange',
      trend: chartData.map((point) => point.alarmCode),
    },
  ] as const

  const isConnected = streamConnected

  const machineState = latest?.machine_state ?? '—'

  return (
    <div className="dashboard-page">
      <section className="welcome-section">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-line" />
            {t('dashboard.eyebrow')}
          </div>
          <h2>{t('dashboard.title')}</h2>
          <p>{t('dashboard.subtitle')}</p>
        </div>
        <div className={`live-badge ${isConnected ? 'live-badge-connected' : 'live-badge-disconnected'}`}>
          <span className="status-dot" />
          {latestQuery.isLoading && !liveData
            ? t('common.loading')
            : isConnected
              ? t('dashboard.live')
              : t('dashboard.disconnected')}
        </div>
      </section>

      <div className="data-notice">
        <span className="notice-icon"><ShieldCheck size={18} /></span>
        <p>{t('dashboard.dataNotice')}</p>
      </div>

      <IntroSlider />

      {latestQuery.isError && (
        <div className="dashboard-error" role="alert">
          <AlertTriangle size={18} />
          <span>{t('dashboard.connectionError')}</span>
          <button onClick={() => void latestQuery.refetch()}>{t('common.retry')}</button>
        </div>
      )}

      <section className="dashboard-content-grid system-overview">
        <article className="panel system-panel">
          <div className="panel-heading">
            <div>
              <h3>{t('dashboard.systemStatus')}</h3>
              <p>{t('dashboard.systemDescription')}</p>
            </div>
            <span className="panel-icon"><Activity size={19} /></span>
          </div>

          <div className="system-info-list">
            <div className="system-info-row">
              <span>{t('dashboard.machineState')}</span>
              <strong className="system-value">{machineState}</strong>
            </div>
            <div className="system-info-row">
              <span>{t('dashboard.simulator')}</span>
              <strong className="system-value">
                <span className="status-dot" /> OPC UA
              </strong>
            </div>
            <div className="system-info-row">
              <span>{t('dashboard.dataSource')}</span>
              <strong>{t('dashboard.dataSourceValue')}</strong>
            </div>
            <div className="system-info-row">
              <span>{t('dashboard.dataCompleteness')}</span>
              <strong>
                {latest ? `${latest.complete_tags}/${latest.available_tags}` : '—'}
              </strong>
            </div>
            <div className="system-info-row">
              <span>{t('dashboard.invalidSamples')}</span>
              <strong>{latest?.invalid_samples ?? '—'}</strong>
            </div>
            <div className="system-info-row">
              <span>{t('dashboard.lastUpdate')}</span>
              <strong>{formatTimestamp(latest?.bucket_start)}</strong>
            </div>
            <div className="system-info-row">
              <span>{t('dashboard.connection')}</span>
              <strong className={isConnected ? 'system-value' : ''}>
                {isConnected ? t('dashboard.connected') : t('dashboard.disconnected')}
              </strong>
            </div>
          </div>
        </article>
      </section>

      <section className="metrics-grid" aria-label={t('dashboard.metricsLabel')}>
        {metrics.map(({ key, value, unit, icon: Icon, tone, trend }) => (
          <article className="metric-card" key={key}>
            <div className="metric-card-header">
  <span className={"metric-icon metric-icon-" + tone}><Icon size={19} /></span>
  <span className="metric-label">{t("dashboard." + key)}</span>
  <div className="metric-reading">
    <span className="metric-value">{latestQuery.isLoading && !liveData ? "…" : value}</span>
    <span className="metric-unit">{unit}</span>
  </div>
</div>
<Sparkline data={trend} tone={tone} />
          </article>
        ))}
      </section>

      {historyQuery.isError && (
        <div className="chart-error">
          <span>{t('dashboard.historyError')}</span>
          <button onClick={() => void historyQuery.refetch()}>{t('common.retry')}</button>
        </div>
      )}




    </div>
  )
}
