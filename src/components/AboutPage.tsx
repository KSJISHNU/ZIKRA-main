import { ZikraLogo } from "./Icons";

export function AboutPage() {
  const stack = [
    { name: "React", desc: "Component-driven UI & state", badge: "⚛", color: "#38bdf8" },
    { name: "TypeScript", desc: "End-to-end type safety", badge: "TS", color: "#60a5fa" },
    { name: "Node.js", desc: "Express API & AI pipeline", badge: "⬢", color: "#34d399" },
    { name: "SQLite", desc: "Local persistent database", badge: "⛁", color: "#a855f7" },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">About - ZIKRA Information</h1>
        </div>
      </div>

      <div className="graph-layout">
        <div
          className="glass-card"
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            padding: "46px 28px",
            gap: 14,
          }}
        >
          <ZikraLogo size={96} />
          <div style={{ fontSize: 32, fontWeight: 800, letterSpacing: "0.08em" }}>
            ZIKRA
          </div>
          <div style={{ fontSize: 16, fontWeight: 600, color: "#c084fc" }}>
            Long-Term AI Memory Management Engine
          </div>
          <p className="muted" style={{ maxWidth: 460, fontSize: 13.5 }}>
            ZIKRA helps you preserve, organize, and connect your AI memories across different
            tools and sessions with dynamic folders, typed relationships, preference discovery,
            and full version history.
          </p>
          <div className="pill muted-pill" style={{ marginTop: 8 }}>
            Version 1.0.0 · Built with ♥ using React + TypeScript
          </div>
        </div>

        <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <strong style={{ fontSize: 16 }}>Technology Stack</strong>
          {stack.map((item) => (
            <div
              key={item.name}
              className="list-item row"
              style={{ cursor: "default", gap: 12 }}
            >
              <div
                className="kpi-icon-box"
                style={{
                  background: "rgba(139,92,246,0.12)",
                  color: item.color,
                  fontWeight: 800,
                }}
              >
                {item.badge}
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{item.name}</div>
                <div className="muted" style={{ fontSize: 12 }}>{item.desc}</div>
              </div>
            </div>
          ))}
          <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
            ♡ Created for a smarter, connected AI workspace.
          </div>
        </div>
      </div>
    </div>
  );
}
