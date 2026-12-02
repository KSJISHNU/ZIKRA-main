import type {
  DashboardTelemetry,
  MemoryRecord,
  OverviewStats,
  ProjectRecord,
} from "../types";

interface OverviewPageProps {
  displayName: string;
  overview: OverviewStats;
  telemetry: DashboardTelemetry;
  telemetryDays: 7 | 30;
  onChangeTelemetryDays: (days: 7 | 30) => void;
  projects: ProjectRecord[];
  onNavigate: (tab: "Import" | "Memory Library" | "Memory Connections" | "Memory History", opts?: { status?: "Pending" | "Approved" | "All"; openAdd?: boolean; projectId?: number | null }) => void;
  onOpenMemory: (id: number) => void;
}

function Sparkline({ color, points }: { color: string; points: number[] }) {
  const max = Math.max(1, ...points);
  const w = 78;
  const h = 28;
  const coords = points
    .map((v, i) => {
      const x = (i / Math.max(1, points.length - 1)) * w;
      const y = h - (v / max) * (h - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords}
      />
    </svg>
  );
}

export function OverviewPage({
  displayName,
  overview,
  telemetry,
  telemetryDays,
  onChangeTelemetryDays,
  projects,
  onNavigate,
  onOpenMemory,
}: OverviewPageProps) {
  const seriesCounts = telemetry.series.map((s) => s.count);
  const maxChart = Math.max(4, ...seriesCounts);
  const chartW = 460;
  const chartH = 165;
  const padX = 22;
  const padY = 18;
  const innerW = chartW - padX * 2;
  const innerH = chartH - padY * 2;

  const chartPoints = telemetry.series.map((s, idx) => {
    const x =
      padX + (idx / Math.max(1, telemetry.series.length - 1)) * innerW;
    const y = padY + innerH - (s.count / maxChart) * innerH;
    return { x, y, ...s };
  });

  const linePath = chartPoints
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");

  const areaPath =
    chartPoints.length > 0
      ? `${linePath} L ${chartPoints[chartPoints.length - 1].x.toFixed(1)} ${(padY + innerH).toFixed(1)} L ${chartPoints[0].x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`
      : "";

  const topProjects = [...projects]
    .sort((a, b) => (b.memory_count ?? 0) - (a.memory_count ?? 0))
    .slice(0, 4);
  const maxProjCount = Math.max(1, ...topProjects.map((p) => p.memory_count ?? 0));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Welcome back, <span className="page-title-accent">{displayName}!</span>
          </h1>
          <p className="muted" style={{ marginTop: 4 }}>
            Your AI memory workspace is ready.
          </p>
        </div>
        <div className="muted" style={{ fontSize: 12.5, letterSpacing: "0.04em" }}>
          Remember. Relate. Reimagine.
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="kpi-grid">
        <div
          className="glass-card glass-card-hover kpi-card"
          onClick={() => onNavigate("Memory Library", { status: "All" })}
        >
          <div className="kpi-top">
            <div className="kpi-icon-box" style={{ background: "rgba(139,92,246,0.18)", color: "#c084fc" }}>
              ⛁
            </div>
            <span className="muted" style={{ fontSize: 12.5 }}>Total Memories</span>
          </div>
          <div className="kpi-bottom">
            <div>
              <div className="kpi-value">{overview.total}</div>
              <span className="muted" style={{ fontSize: 11.5 }}>
                {overview.projects} projects · {overview.folders} folders
              </span>
            </div>
            <Sparkline color="#a855f7" points={seriesCounts.length ? seriesCounts : [1, 2, 1, 3, 2, 4]} />
          </div>
        </div>

        <div
          className="glass-card glass-card-hover kpi-card"
          onClick={() => onNavigate("Memory Library", { status: "Approved" })}
        >
          <div className="kpi-top">
            <div className="kpi-icon-box" style={{ background: "rgba(52,211,153,0.16)", color: "#34d399" }}>
              ✓
            </div>
            <span className="muted" style={{ fontSize: 12.5 }}>Approved</span>
          </div>
          <div className="kpi-bottom">
            <div>
              <div className="kpi-value">{overview.approved}</div>
              <span style={{ fontSize: 11.5, color: "#34d399" }}>
                {overview.total > 0
                  ? `${Math.round((overview.approved / overview.total) * 100)}% of total`
                  : "Ready"}
              </span>
            </div>
            <Sparkline color="#34d399" points={[2, 3, 4, 4, 5, Math.max(1, overview.approved)]} />
          </div>
        </div>

        <div
          className="glass-card glass-card-hover kpi-card"
          onClick={() => onNavigate("Memory Library", { status: "Pending" })}
        >
          <div className="kpi-top">
            <div className="kpi-icon-box" style={{ background: "rgba(251,191,36,0.16)", color: "#fbbf24" }}>
              ◷
            </div>
            <span className="muted" style={{ fontSize: 12.5 }}>Pending Review</span>
          </div>
          <div className="kpi-bottom">
            <div>
              <div className="kpi-value">{overview.pending}</div>
              <span style={{ fontSize: 11.5, color: overview.pending > 0 ? "#fbbf24" : "var(--text-muted)" }}>
                {overview.pending > 0 ? "Needs review" : "All caught up"}
              </span>
            </div>
            <Sparkline color="#fbbf24" points={[1, 2, 1, 2, 1, Math.max(1, overview.pending)]} />
          </div>
        </div>

        <div
          className="glass-card glass-card-hover kpi-card"
          onClick={() => onNavigate("Memory Connections")}
        >
          <div className="kpi-top">
            <div className="kpi-icon-box" style={{ background: "rgba(56,189,248,0.16)", color: "#38bdf8" }}>
              ☍
            </div>
            <span className="muted" style={{ fontSize: 12.5 }}>Connections</span>
          </div>
          <div className="kpi-bottom">
            <div>
              <div className="kpi-value">{overview.relationships}</div>
              <span className="muted" style={{ fontSize: 11.5 }}>
                {overview.confirmed_preferences} confirmed prefs
              </span>
            </div>
            <Sparkline color="#818cf8" points={[1, 2, 3, 3, 4, Math.max(1, overview.relationships)]} />
          </div>
        </div>
      </div>

      {/* Middle Row: Recent Activity, Memory Overview Chart, Quick Actions */}
      <div className="overview-mid-grid">
        <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="row-between">
            <strong style={{ fontSize: 15 }}>Recent Activity</strong>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigate("Memory History")}
            >
              View All →
            </button>
          </div>
          {telemetry.recentActivity.length === 0 ? (
            <p className="muted" style={{ fontSize: 12.5 }}>
              No recent activity yet. Import a conversation or add a memory to get started.
            </p>
          ) : (
            <div className="timeline-list">
              {telemetry.recentActivity.slice(0, 4).map((item) => (
                <div
                  key={item.id}
                  className="timeline-item"
                  style={{ cursor: item.memory_id ? "pointer" : "default" }}
                  onClick={() => {
                    if (item.memory_id) onOpenMemory(item.memory_id);
                  }}
                >
                  <span className="timeline-dot" />
                  <div style={{ fontSize: 13, fontWeight: 500 }}>{item.title}</div>
                  <div className="muted" style={{ fontSize: 11.5 }}>
                    {item.timestamp}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="row-between">
            <strong style={{ fontSize: 15 }}>Memory Overview</strong>
            <select
              aria-label="Memory overview timeframe"
              className="select"
              style={{ width: 130, padding: "5px 10px" }}
              value={telemetryDays}
              onChange={(e) => onChangeTelemetryDays(Number(e.target.value) === 30 ? 30 : 7)}
            >
              <option value={7}>Last 7 Days</option>
              <option value={30}>Last 30 Days</option>
            </select>
          </div>

          <svg viewBox={`0 0 ${chartW} ${chartH}`} style={{ width: "100%", height: 175 }}>
            <defs>
              <linearGradient id="memAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#a855f7" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {[0, 0.5, 1].map((frac) => {
              const y = padY + innerH * (1 - frac);
              return (
                <line
                  key={frac}
                  x1={padX}
                  x2={chartW - padX}
                  y1={y}
                  y2={y}
                  stroke="rgba(148,128,224,0.14)"
                  strokeDasharray="3 3"
                />
              );
            })}
            {areaPath && <path d={areaPath} fill="url(#memAreaGrad)" />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="#c084fc"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {chartPoints.map((p, i) => (
              <g key={p.date}>
                <circle cx={p.x} cy={p.y} r="3.5" fill="#e879f9" />
                {(telemetryDays <= 7 || i % 5 === 0 || i === chartPoints.length - 1) && (
                  <text
                    x={p.x}
                    y={chartH - 3}
                    textAnchor="middle"
                    fill="#8b84a3"
                    fontSize="10"
                  >
                    {p.label}
                  </text>
                )}
              </g>
            ))}
          </svg>
        </div>

        <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <strong style={{ fontSize: 15 }}>Quick Actions</strong>
          <button
            type="button"
            className="btn quick-action-btn primary-qa"
            onClick={() => onNavigate("Import")}
          >
            ☁ Import Conversation
          </button>
          <button
            type="button"
            className="btn quick-action-btn"
            onClick={() => onNavigate("Memory Library", { openAdd: true })}
          >
            ＋ Add Memory
          </button>
          <button
            type="button"
            className="btn quick-action-btn"
            onClick={() => onNavigate("Memory Connections")}
          >
            ☍ Explore Graph
          </button>
        </div>
      </div>

      {/* Bottom Row: Projects & Collections, Recently Updated, Promo */}
      <div className="overview-bot-grid">
        <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="row-between">
            <strong style={{ fontSize: 15 }}>Projects & Collections</strong>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigate("Memory Library")}
            >
              View All →
            </button>
          </div>
          {topProjects.length === 0 ? (
            <p className="muted" style={{ fontSize: 12.5 }}>
              No projects yet. Create one in Settings or import a conversation.
            </p>
          ) : (
            topProjects.map((p) => {
              const count = p.memory_count ?? 0;
              const pct = Math.max(8, Math.round((count / maxProjCount) * 100));
              return (
                <div
                  key={p.id}
                  style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}
                  onClick={() => onNavigate("Memory Library", { projectId: p.id })}
                >
                  <span style={{ width: 110, fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {p.name}
                  </span>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="muted" style={{ fontSize: 11.5, width: 72, textAlign: "right" }}>
                    {count} mem
                  </span>
                </div>
              );
            })
          )}
        </div>

        <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <strong style={{ fontSize: 15 }}>Recently Updated Memories</strong>
          {telemetry.recentMemories.length === 0 ? (
            <p className="muted" style={{ fontSize: 12.5 }}>No memories stored yet.</p>
          ) : (
            telemetry.recentMemories.slice(0, 3).map((mem: MemoryRecord) => (
              <div
                key={mem.id}
                className="list-item row-between"
                onClick={() => onOpenMemory(mem.id)}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {mem.content}
                  </div>
                  <div className="muted" style={{ fontSize: 11.5 }}>{mem.updated_at}</div>
                </div>
                <span className="pill">{mem.project_name || mem.category}</span>
              </div>
            ))
          )}
        </div>

        <div className="glass-card promo-card">
          <div style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.3 }}>
            Your memories,
            <br />
            more connected than ever.
          </div>
          <p className="muted" style={{ fontSize: 12.5 }}>
            Powered by ZIKRA AI Engine · Local SQLite ({overview.total} records)
          </p>
        </div>
      </div>
    </div>
  );
}
