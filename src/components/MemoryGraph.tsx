import { useEffect, useMemo, useRef, useState } from "react";
import type { GraphEdge, GraphNode } from "../types";

interface NodePos {
  x: number;
  y: number;
}

function nodeColor(node: GraphNode): { fill: string; stroke: string; badge: string } {
  const cat = node.category.toLowerCase();
  const type = node.memory_type.toLowerCase();
  if (cat.includes("project") || type === "project" || type === "architecture") {
    return { fill: "#23325b", stroke: "#536dfe", badge: "Project" };
  }
  if (cat.includes("prefer") || type === "preference") {
    return { fill: "#1b3a34", stroke: "#61d6a5", badge: "Preference" };
  }
  if (cat.includes("decision") || type === "decision") {
    return { fill: "#3c301c", stroke: "#f0b35b", badge: "Decision" };
  }
  if (cat.includes("knowledge") || cat.includes("technical") || type === "knowledge") {
    return { fill: "#1d3444", stroke: "#5ec2e6", badge: "Knowledge" };
  }
  return { fill: "#222938", stroke: "#9aa3b2", badge: "Memory" };
}

function edgeColor(relType: string): string {
  switch (relType) {
    case "CONTRADICTS":
      return "#ef6b6b";
    case "REPLACES":
      return "#f0b35b";
    case "DEPENDS_ON":
      return "#b48ead";
    case "SUPPORTS":
      return "#61d6a5";
    case "BELONGS_TO":
      return "#536dfe";
    case "DERIVED_FROM":
      return "#5ec2e6";
    default:
      return "#7986a3";
  }
}

function computeInitialPositions(
  nodes: GraphNode[],
  edges: GraphEdge[],
  width: number,
  height: number
): Record<number, NodePos> {
  const positions: Record<number, NodePos> = {};
  if (nodes.length === 0) return positions;

  // Group by project or category so related items cluster naturally
  const sorted = [...nodes].sort((a, b) => {
    const ka = a.project_name || a.category;
    const kb = b.project_name || b.category;
    return ka.localeCompare(kb) || b.degree - a.degree;
  });

  const cx = width / 2;
  const cy = height / 2;
  const ringRadius = Math.min(width, height) * 0.34;

  sorted.forEach((n, idx) => {
    const angle = (2 * Math.PI * idx) / Math.max(1, sorted.length);
    const jitter = (idx % 3) * 34 - 34;
    positions[n.id] = {
      x: cx + Math.cos(angle) * (ringRadius + jitter),
      y: cy + Math.sin(angle) * (ringRadius + jitter),
    };
  });

  // Lightweight spring relaxation (45 iterations, deterministic & fast)
  const kRepel = 14000;
  const kAttract = 0.04;
  for (let iter = 0; iter < 45; iter++) {
    const disp: Record<number, NodePos> = {};
    for (const n of sorted) disp[n.id] = { x: 0, y: 0 };

    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const a = sorted[i];
        const b = sorted[j];
        const dx = positions[a.id].x - positions[b.id].x;
        const dy = positions[a.id].y - positions[b.id].y;
        const distSq = Math.max(400, dx * dx + dy * dy);
        const dist = Math.sqrt(distSq);
        const force = kRepel / distSq;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        disp[a.id].x += fx;
        disp[a.id].y += fy;
        disp[b.id].x -= fx;
        disp[b.id].y -= fy;
      }
    }

    for (const e of edges) {
      const p1 = positions[e.source];
      const p2 = positions[e.target];
      if (!p1 || !p2) continue;
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const fx = dx * kAttract;
      const fy = dy * kAttract;
      disp[e.source].x += fx;
      disp[e.source].y += fy;
      disp[e.target].x -= fx;
      disp[e.target].y -= fy;
    }

    for (const n of sorted) {
      // Gentle gravity toward center
      disp[n.id].x += (cx - positions[n.id].x) * 0.018;
      disp[n.id].y += (cy - positions[n.id].y) * 0.018;
      positions[n.id].x = Math.max(85, Math.min(width - 85, positions[n.id].x + disp[n.id].x * 0.35));
      positions[n.id].y = Math.max(55, Math.min(height - 55, positions[n.id].y + disp[n.id].y * 0.35));
    }
  }

  return positions;
}

export function MemoryGraph({
  nodes,
  edges,
  selectedNodeId,
  onSelectNode,
}: {
  nodes: GraphNode[];
  edges: GraphEdge[];
  selectedNodeId: number | null;
  onSelectNode: (nodeId: number) => void;
}) {
  const width = 920;
  const height = 520;

  const [positions, setPositions] = useState<Record<number, NodePos>>({});
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{
    type: "pan" | "node";
    nodeId?: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    setPositions(computeInitialPositions(nodes, edges, width, height));
  }, [nodes, edges]);

  const connectedToSelected = useMemo(() => {
    if (!selectedNodeId) return new Set<number>();
    const set = new Set<number>([selectedNodeId]);
    for (const e of edges) {
      if (e.source === selectedNodeId) set.add(e.target);
      if (e.target === selectedNodeId) set.add(e.source);
    }
    return set;
  }, [edges, selectedNodeId]);

  if (nodes.length === 0) {
    return (
      <div className="graph-empty">
        No memories match this graph filter yet. Import memories or adjust filters above.
      </div>
    );
  }

  return (
    <div className="graph-container">
      <div className="graph-toolbar">
        <div className="graph-legend">
          <span className="legend-chip" style={{ borderColor: "#536dfe" }}>Project</span>
          <span className="legend-chip" style={{ borderColor: "#61d6a5" }}>Preference</span>
          <span className="legend-chip" style={{ borderColor: "#f0b35b" }}>Decision</span>
          <span className="legend-chip" style={{ borderColor: "#5ec2e6" }}>Knowledge</span>
          <span className="legend-chip" style={{ borderColor: "#9aa3b2" }}>Memory</span>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.2).toFixed(2))))}
          >
            Zoom +
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.2).toFixed(2))))}
          >
            Zoom -
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
              setPositions(computeInitialPositions(nodes, edges, width, height));
            }}
          >
            Reset View
          </button>
        </div>
      </div>

      <svg
        className="graph-svg"
        viewBox={`0 0 ${width} ${height}`}
        onWheel={(e) => {
          e.preventDefault();
          const delta = e.deltaY < 0 ? 0.12 : -0.12;
          setZoom((z) => Math.max(0.45, Math.min(2.4, Number((z + delta).toFixed(2)))));
        }}
        onPointerDown={(e) => {
          dragRef.current = {
            type: "pan",
            startX: e.clientX,
            startY: e.clientY,
            origX: pan.x,
            origY: pan.y,
            moved: false,
          };
        }}
        onPointerMove={(e) => {
          const drag = dragRef.current;
          if (!drag) return;
          const dx = e.clientX - drag.startX;
          const dy = e.clientY - drag.startY;
          if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;
          if (drag.type === "pan") {
            setPan({ x: drag.origX + dx, y: drag.origY + dy });
          } else if (drag.type === "node" && drag.nodeId) {
            setPositions((prev) => ({
              ...prev,
              [drag.nodeId!]: {
                x: drag.origX + dx / zoom,
                y: drag.origY + dy / zoom,
              },
            }));
          }
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        onPointerLeave={() => {
          dragRef.current = null;
        }}
      >
        <defs>
          <marker
            id="zikra-arrow"
            viewBox="0 0 10 10"
            refX="18"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#7986a3" />
          </marker>
        </defs>

        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
          {edges.map((edge) => {
            const p1 = positions[edge.source];
            const p2 = positions[edge.target];
            if (!p1 || !p2) return null;
            const highlighted =
              !selectedNodeId ||
              edge.source === selectedNodeId ||
              edge.target === selectedNodeId;
            const mx = (p1.x + p2.x) / 2;
            const my = (p1.y + p2.y) / 2;
            const color = edgeColor(edge.relationship_type);
            return (
              <g key={edge.id} opacity={highlighted ? 0.92 : 0.22}>
                <line
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={color}
                  strokeWidth={highlighted ? 2 : 1.2}
                  strokeDasharray={
                    edge.relationship_type === "CONTRADICTS" ? "5 4" : undefined
                  }
                  markerEnd="url(#zikra-arrow)"
                />
                {highlighted && (
                  <text
                    x={mx}
                    y={my - 4}
                    fill={color}
                    fontSize="9.5"
                    fontWeight="600"
                    textAnchor="middle"
                  >
                    {edge.relationship_type}
                  </text>
                )}
              </g>
            );
          })}

          {nodes.map((node) => {
            const pos = positions[node.id];
            if (!pos) return null;
            const style = nodeColor(node);
            const isSelected = selectedNodeId === node.id;
            const isDimmed =
              selectedNodeId !== null && !connectedToSelected.has(node.id);
            const boxWidth = 152;
            const boxHeight = 46;

            return (
              <g
                key={node.id}
                transform={`translate(${pos.x}, ${pos.y})`}
                style={{ cursor: "pointer" }}
                opacity={isDimmed ? 0.28 : node.is_outdated ? 0.65 : 1}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  dragRef.current = {
                    type: "node",
                    nodeId: node.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: pos.x,
                    origY: pos.y,
                    moved: false,
                  };
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!dragRef.current?.moved) {
                    onSelectNode(node.id);
                  }
                }}
              >
                <rect
                  x={-boxWidth / 2}
                  y={-boxHeight / 2}
                  width={boxWidth}
                  height={boxHeight}
                  rx={style.badge === "Preference" ? 18 : style.badge === "Decision" ? 4 : 8}
                  fill={style.fill}
                  stroke={isSelected ? "#ffffff" : style.stroke}
                  strokeWidth={isSelected ? 2.5 : 1.5}
                  strokeDasharray={node.is_outdated ? "4 3" : undefined}
                />
                <text
                  x={-boxWidth / 2 + 8}
                  y={-7}
                  fill={style.stroke}
                  fontSize="9.5"
                  fontWeight="700"
                >
                  #{node.id} · {node.project_name || style.badge}
                  {node.is_outdated ? " (Outdated)" : ""}
                </text>
                <text
                  x={-boxWidth / 2 + 8}
                  y={10}
                  fill="#e8eaf0"
                  fontSize="10.5"
                >
                  {node.label.length > 22 ? `${node.label.slice(0, 21)}…` : node.label}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
