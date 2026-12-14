import type { NodeMotionKind } from "../snapshot/node-motion";

export type MotionPreviewSvgTag =
  | "defs"
  | "linearGradient"
  | "radialGradient"
  | "stop"
  | "clipPath"
  | "g"
  | "path"
  | "rect"
  | "circle"
  | "ellipse"
  | "line"
  | "polygon"
  | "polyline";

export type MotionPreviewSvgAttrs = Readonly<Record<string, string | number>>;

export interface MotionPreviewSvgNode {
  readonly tag: MotionPreviewSvgTag;
  readonly attrs?: MotionPreviewSvgAttrs;
  readonly children?: readonly MotionPreviewSvgNode[];
}

export interface NodeMotionPreviewSvgSpec {
  readonly kind: NodeMotionKind;
  readonly viewBox: string;
  readonly children: readonly MotionPreviewSvgNode[];
}

function el(
  tag: MotionPreviewSvgTag,
  attrs?: MotionPreviewSvgAttrs,
  children?: readonly MotionPreviewSvgNode[]
): MotionPreviewSvgNode {
  return children ? { tag, attrs, children } : attrs ? { tag, attrs } : { tag };
}

function sanitizeIdPrefix(prefix: string | undefined): string {
  const cleaned = (prefix ?? "ek-mp").replace(/[^a-zA-Z0-9_-]/g, "");
  return cleaned.length > 0 ? cleaned : "ek-mp";
}

function stageGrid(): MotionPreviewSvgNode {
  return el("g", { className: "ek-mp-stage-grid", opacity: 0.55 }, [
    el("line", { x1: 10, y1: 58, x2: 110, y2: 58, stroke: "#cbd5e1", strokeWidth: 0.75, strokeDasharray: "2 3" }),
    el("line", { x1: 22, y1: 64, x2: 98, y2: 64, stroke: "#dbe3f0", strokeWidth: 0.75 })
  ]);
}

function isoCube(size = 11, colors = { top: "#7c93ff", left: "#405cff", right: "#2940bd" }): readonly MotionPreviewSvgNode[] {
  const dx = size;
  const dy = Math.round(size * 0.54 * 10) / 10;
  const h = Math.round(size * 1.08 * 10) / 10;
  return [
    el("polygon", {
      points: `0,${-h} ${dx},${-h + dy} 0,${-h + dy * 2} ${-dx},${-h + dy}`,
      fill: colors.top
    }),
    el("polygon", {
      points: `${-dx},${-h + dy} 0,${-h + dy * 2} 0,${dy} ${-dx},0`,
      fill: colors.left
    }),
    el("polygon", {
      points: `${dx},${-h + dy} 0,${-h + dy * 2} 0,${dy} ${dx},0`,
      fill: colors.right
    }),
    el("polyline", {
      points: `${-dx},${-h + dy} 0,${-h + dy * 2} ${dx},${-h + dy}`,
      fill: "none",
      stroke: "#ffffff",
      strokeOpacity: 0.45,
      strokeWidth: 0.9,
      strokeLinejoin: "round"
    })
  ];
}

function ghostIsoCube(size = 11): readonly MotionPreviewSvgNode[] {
  const dx = size;
  const dy = Math.round(size * 0.54 * 10) / 10;
  const h = Math.round(size * 1.08 * 10) / 10;
  return [
    el("polygon", {
      points: `0,${-h} ${dx},${-h + dy} ${dx},0 0,${dy} ${-dx},0 ${-dx},${-h + dy}`,
      fill: "#405cff",
      fillOpacity: 0.06,
      stroke: "#94a3b8",
      strokeWidth: 1.1,
      strokeDasharray: "2.5 2.5",
      strokeLinejoin: "round"
    })
  ];
}

export function getNodeMotionPreviewSvg(
  kind: NodeMotionKind,
  idPrefix?: string
): NodeMotionPreviewSvgSpec {
  const id = (name: string) => `${sanitizeIdPrefix(idPrefix)}-${kind}-${name}`;

  switch (kind) {
    case "continuous-spin":
      return {
        kind,
        viewBox: "0 0 120 72",
        children: [
          el("ellipse", { cx: 60, cy: 59, rx: 24, ry: 5.5, fill: "#cbd5e1", fillOpacity: 0.35 }),
          el("line", { x1: 60, y1: 10, x2: 60, y2: 59, stroke: "#94a3b8", strokeWidth: 1.1, strokeDasharray: "2.5 2.5" }),
          el("circle", {
            cx: 60,
            cy: 34,
            r: 23,
            fill: "none",
            stroke: "#93a5ff",
            strokeWidth: 1.2,
            strokeDasharray: "4 4",
            className: "ek-mp-spin-ring"
          }),
          el("path", {
            d: "M 81 24 L 84 30 L 77.5 29",
            fill: "none",
            stroke: "#405cff",
            strokeWidth: 1.5,
            strokeLinecap: "round",
            strokeLinejoin: "round"
          }),
          el("path", {
            d: "M 39 44 L 36 38 L 42.5 39",
            fill: "none",
            stroke: "#405cff",
            strokeWidth: 1.5,
            strokeLinecap: "round",
            strokeLinejoin: "round"
          }),
          el("g", { transform: "translate(60 34)" }, [
            el("g", { className: "ek-mp-spin" }, [
              el("path", { d: "M 0 -3 C 5 -15, 11 -19, 3 -20 C -4 -21, -5 -12, -2 -3 Z", fill: "#405cff" }),
              el("path", {
                d: "M 0 -3 C 5 -15, 11 -19, 3 -20 C -4 -21, -5 -12, -2 -3 Z",
                fill: "#647bff",
                transform: "rotate(120)"
              }),
              el("path", {
                d: "M 0 -3 C 5 -15, 11 -19, 3 -20 C -4 -21, -5 -12, -2 -3 Z",
                fill: "#2c44c9",
                transform: "rotate(240)"
              }),
              el("circle", { cx: 0, cy: 0, r: 5.2, fill: "#ffffff", stroke: "#405cff", strokeWidth: 2 }),
              el("circle", { cx: 0, cy: 0, r: 1.8, fill: "#405cff" })
            ])
          ])
        ]
      };

    case "ping-pong-translation":
      return {
        kind,
        viewBox: "0 0 120 72",
        children: [
          el("line", { x1: 18, y1: 45, x2: 102, y2: 45, stroke: "#cbd5e1", strokeWidth: 3, strokeLinecap: "round" }),
          el("rect", { x: 15, y: 38, width: 3.5, height: 14, rx: 1.5, fill: "#94a3b8" }),
          el("rect", { x: 101.5, y: 38, width: 3.5, height: 14, rx: 1.5, fill: "#94a3b8" }),
          el("g", { transform: "translate(60 40)", opacity: 0.7 }, ghostIsoCube(10)),
          el("path", {
            d: "M 34 58 L 86 58 M 39 54.5 L 34 58 L 39 61.5 M 81 54.5 L 86 58 L 81 61.5",
            fill: "none",
            stroke: "#405cff",
            strokeWidth: 1.4,
            strokeLinecap: "round",
            strokeLinejoin: "round"
          }),
          el("g", { transform: "translate(60 40)" }, [
            el("g", { className: "ek-mp-ping-pong" }, [
              el("ellipse", { cx: 0, cy: 7.5, rx: 11, ry: 3.2, fill: "#405cff", fillOpacity: 0.16 }),
              ...isoCube(10.5)
            ])
          ])
        ]
      };

    case "fixed-rotation":
      return {
        kind,
        viewBox: "0 0 120 72",
        children: [
          stageGrid(),
          el("path", {
            d: "M 36 50 L 78 50 A 42 42 0 0 0 36 8 Z",
            fill: "#405cff",
            fillOpacity: 0.08
          }),
          el("path", {
            d: "M 78 50 A 42 42 0 0 0 36 8",
            fill: "none",
            stroke: "#647bff",
            strokeWidth: 1.3,
            strokeDasharray: "3 3"
          }),
          el("path", {
            d: "M 41 11.5 L 36 8 L 38.5 14",
            fill: "none",
            stroke: "#405cff",
            strokeWidth: 1.4,
            strokeLinecap: "round",
            strokeLinejoin: "round"
          }),
          el("rect", {
            x: 36,
            y: 46,
            width: 40,
            height: 8,
            rx: 2.5,
            fill: "#405cff",
            fillOpacity: 0.08,
            stroke: "#94a3b8",
            strokeWidth: 1.1,
            strokeDasharray: "2.5 2.5"
          }),
          el("g", { transform: "translate(36 50)" }, [
            el("g", { className: "ek-mp-fixed-rot" }, [
              el("rect", { x: 0, y: -4.5, width: 39, height: 9, rx: 2.5, fill: "#405cff" }),
              el("rect", { x: 2, y: -3.2, width: 35, height: 2.8, rx: 1.4, fill: "#8ca0ff" }),
              el("circle", { cx: 32, cy: 0, r: 2, fill: "#ffffff" })
            ])
          ]),
          el("circle", { cx: 36, cy: 50, r: 4.8, fill: "#ffffff", stroke: "#405cff", strokeWidth: 2 }),
          el("circle", { cx: 36, cy: 50, r: 1.7, fill: "#405cff" })
        ]
      };

    case "one-way-translation":
      return {
        kind,
        viewBox: "0 0 120 72",
        children: [
          stageGrid(),
          el("g", { transform: "translate(28 42)" }, ghostIsoCube(10)),
          el("path", {
            d: "M 44 37 L 73 37 M 68 33 L 73 37 L 68 41",
            fill: "none",
            stroke: "#405cff",
            strokeWidth: 1.6,
            strokeLinecap: "round",
            strokeLinejoin: "round"
          }),
          el("ellipse", {
            cx: 88,
            cy: 48,
            rx: 13,
            ry: 4,
            fill: "none",
            stroke: "#405cff",
            strokeWidth: 1.3,
            strokeDasharray: "3 2",
            className: "ek-mp-one-way-target"
          }),
          el("g", { transform: "translate(28 42)" }, [
            el("g", { className: "ek-mp-one-way" }, [
              el("ellipse", { cx: 0, cy: 7.5, rx: 10.5, ry: 3, fill: "#405cff", fillOpacity: 0.16 }),
              ...isoCube(10.5)
            ])
          ])
        ]
      };

    case "material-transition":
      return {
        kind,
        viewBox: "0 0 120 72",
        children: [
          el("defs", {}, [
            el("radialGradient", { id: id("glow"), cx: "50%", cy: "50%", r: "50%" }, [
              el("stop", { offset: "0%", stopColor: "#f59e0b", stopOpacity: 0.55 }),
              el("stop", { offset: "100%", stopColor: "#ef4444", stopOpacity: 0 })
            ])
          ]),
          el("circle", { cx: 60, cy: 34, r: 26, fill: `url(#${id("glow")})`, className: "ek-mp-mat-glow" }),
          el("g", { transform: "translate(60 41)" }, [
            el("polygon", {
              points: "0,-24 18,-14 0,-4 -18,-14",
              fill: "#7c93ff",
              className: "ek-mp-mat-top"
            }),
            el("polygon", {
              points: "-18,-14 0,-4 0,14 -18,4",
              fill: "#405cff",
              className: "ek-mp-mat-left"
            }),
            el("polygon", {
              points: "18,-14 0,-4 0,14 18,4",
              fill: "#2940bd",
              className: "ek-mp-mat-right"
            }),
            el("polyline", {
              points: "-18,-14 0,-4 18,-14",
              fill: "none",
              stroke: "#ffffff",
              strokeOpacity: 0.55,
              strokeWidth: 1.1,
              strokeLinejoin: "round"
            })
          ]),
          el("g", {}, [
            el("circle", { cx: 48, cy: 62, r: 3, fill: "#405cff" }),
            el("circle", { cx: 60, cy: 62, r: 3, fill: "#f59e0b" }),
            el("circle", { cx: 72, cy: 62, r: 3, fill: "#ef4444" })
          ])
        ]
      };

    case "scale":
      return {
        kind,
        viewBox: "0 0 120 72",
        children: [
          stageGrid(),
          el("g", { className: "ek-mp-scale-guides", stroke: "#647bff", strokeWidth: 1.4, fill: "none", strokeLinecap: "round" }, [
            el("path", { d: "M 36 18 L 36 12 L 42 12" }),
            el("path", { d: "M 84 18 L 84 12 L 78 12" }),
            el("path", { d: "M 36 52 L 36 58 L 42 58" }),
            el("path", { d: "M 84 52 L 84 58 L 78 58" })
          ]),
          el("ellipse", { cx: 60, cy: 55, rx: 14, ry: 4, fill: "#405cff", fillOpacity: 0.14 }),
          el("g", { transform: "translate(60 52)" }, [
            el("g", { className: "ek-mp-scale" }, [
              ...isoCube(14)
            ])
          ]),
          el("circle", { cx: 60, cy: 55, r: 2.5, fill: "#ffffff", stroke: "#405cff", strokeWidth: 1.6 })
        ]
      };

    case "path":
      return {
        kind,
        viewBox: "0 0 120 72",
        children: [
          stageGrid(),
          el("path", {
            d: "M 18 52 C 36 52, 42 18, 62 22 C 82 26, 82 52, 102 42",
            fill: "none",
            stroke: "#94a3b8",
            strokeWidth: 2,
            strokeDasharray: "4 3",
            strokeLinecap: "round"
          }),
          el("circle", { cx: 18, cy: 52, r: 3.5, fill: "#ffffff", stroke: "#405cff", strokeWidth: 1.6 }),
          el("circle", { cx: 62, cy: 22, r: 3.5, fill: "#ffffff", stroke: "#405cff", strokeWidth: 1.6 }),
          el("circle", { cx: 102, cy: 42, r: 3.5, fill: "#ffffff", stroke: "#10b981", strokeWidth: 1.8 }),
          el("g", { className: "ek-mp-path-mover" }, [
            el("circle", { cx: 0, cy: 0, r: 7.5, fill: "#405cff", fillOpacity: 0.16 }),
            el("polygon", {
              points: "8,0 -5,-5 -2.5,0 -5,5",
              fill: "#405cff",
              stroke: "#ffffff",
              strokeWidth: 1,
              strokeLinejoin: "round"
            })
          ])
        ]
      };

    case "follow":
      return {
        kind,
        viewBox: "0 0 120 72",
        children: [
          el("ellipse", {
            cx: 60,
            cy: 36,
            rx: 38,
            ry: 18,
            fill: "none",
            stroke: "#cbd5e1",
            strokeWidth: 1.3,
            strokeDasharray: "3 3"
          }),
          el("g", { transform: "translate(60 36)" }, [
            el("g", { className: "ek-mp-follow-echo" }, [
              el("circle", { cx: 0, cy: 0, r: 4.5, fill: "#405cff", fillOpacity: 0.22 })
            ]),
            el("g", { className: "ek-mp-follow-chaser" }, [
              el("rect", { x: -6, y: -6, width: 12, height: 12, rx: 3, fill: "#405cff", stroke: "#ffffff", strokeWidth: 1.2 })
            ]),
            el("g", { className: "ek-mp-follow-leader" }, [
              el("circle", { cx: 0, cy: 0, r: 8.5, fill: "#f59e0b", fillOpacity: 0.18 }),
              el("circle", { cx: 0, cy: 0, r: 5, fill: "#f59e0b", stroke: "#ffffff", strokeWidth: 1.3 })
            ])
          ])
        ]
      };

    case "look-at":
      return {
        kind,
        viewBox: "0 0 120 72",
        children: [
          el("defs", {}, [
            el("linearGradient", { id: id("cone"), x1: "0%", y1: "50%", x2: "100%", y2: "50%" }, [
              el("stop", { offset: "0%", stopColor: "#405cff", stopOpacity: 0.34 }),
              el("stop", { offset: "100%", stopColor: "#38bdf8", stopOpacity: 0.04 })
            ])
          ]),
          el("path", {
            d: "M 92 14 Q 98 36 92 58",
            fill: "none",
            stroke: "#cbd5e1",
            strokeWidth: 1.2,
            strokeDasharray: "2.5 2.5"
          }),
          el("g", { transform: "translate(30 38)" }, [
            el("g", { className: "ek-mp-lookat-head" }, [
              el("polygon", { points: "6,0 56,-13 56,13", fill: `url(#${id("cone")})` }),
              el("line", { x1: 8, y1: 0, x2: 52, y2: 0, stroke: "#405cff", strokeWidth: 1.1, strokeDasharray: "3 2.5" }),
              el("rect", { x: -8, y: -6.5, width: 16, height: 13, rx: 3, fill: "#405cff" }),
              el("rect", { x: 6, y: -3.5, width: 5, height: 7, rx: 1.5, fill: "#2940bd" }),
              el("circle", { cx: 0, cy: 0, r: 2.2, fill: "#ffffff" })
            ])
          ]),
          el("ellipse", { cx: 30, cy: 52, rx: 10, ry: 3, fill: "#cbd5e1", fillOpacity: 0.6 }),
          el("line", { x1: 30, y1: 45, x2: 30, y2: 52, stroke: "#94a3b8", strokeWidth: 2.4, strokeLinecap: "round" }),
          el("g", { transform: "translate(92 36)" }, [
            el("g", { className: "ek-mp-lookat-target" }, [
              el("circle", { cx: 0, cy: 0, r: 8.5, fill: "#f59e0b", fillOpacity: 0.2 }),
              el("circle", { cx: 0, cy: 0, r: 4.5, fill: "#f59e0b", stroke: "#ffffff", strokeWidth: 1.3 })
            ])
          ])
        ]
      };

    case "glb-clip":
      return {
        kind,
        viewBox: "0 0 120 72",
        children: [
          el("rect", { x: 14, y: 9, width: 28, height: 13, rx: 4, fill: "#eef2ff", stroke: "#c7d2fe", strokeWidth: 1 }),
          el("polygon", { points: "21,12.5 21,18.5 26.5,15.5", fill: "#405cff" }),
          el("line", { x1: 29, y1: 15.5, x2: 37, y2: 15.5, stroke: "#647bff", strokeWidth: 1.6, strokeLinecap: "round" }),
          el("rect", { x: 42, y: 44, width: 22, height: 6, rx: 2, fill: "#64748b" }),
          el("g", { transform: "translate(53 45)" }, [
            el("g", { className: "ek-mp-glb-arm1" }, [
              el("line", { x1: 0, y1: 0, x2: 0, y2: -18, stroke: "#405cff", strokeWidth: 4.5, strokeLinecap: "round" }),
              el("circle", { cx: 0, cy: 0, r: 3.5, fill: "#ffffff", stroke: "#405cff", strokeWidth: 1.8 }),
              el("g", { transform: "translate(0 -18)" }, [
                el("g", { className: "ek-mp-glb-arm2" }, [
                  el("line", { x1: 0, y1: 0, x2: 18, y2: -7, stroke: "#647bff", strokeWidth: 3.8, strokeLinecap: "round" }),
                  el("circle", { cx: 0, cy: 0, r: 3, fill: "#ffffff", stroke: "#405cff", strokeWidth: 1.6 }),
                  el("circle", { cx: 18, cy: -7, r: 3.2, fill: "#10b981", stroke: "#ffffff", strokeWidth: 1.2 })
                ])
              ])
            ])
          ]),
          el("rect", { x: 18, y: 58, width: 84, height: 4, rx: 2, fill: "#e2e8f0" }),
          el("polygon", { points: "26,56 30,60 26,64 22,60", fill: "#f59e0b" }),
          el("polygon", { points: "60,56 64,60 60,64 56,60", fill: "#f59e0b" }),
          el("polygon", { points: "94,56 98,60 94,64 90,60", fill: "#f59e0b" }),
          el("g", { className: "ek-mp-glb-playhead" }, [
            el("rect", { x: 24.5, y: 53, width: 3, height: 14, rx: 1.5, fill: "#405cff" })
          ])
        ]
      };

    case "explode":
      return {
        kind,
        viewBox: "0 0 120 72",
        children: [
          el("g", { stroke: "#cbd5e1", strokeWidth: 1, strokeDasharray: "2.5 2.5" }, [
            el("line", { x1: 60, y1: 12, x2: 60, y2: 62 }),
            el("line", { x1: 24, y1: 37, x2: 96, y2: 37 })
          ]),
          el("g", { transform: "translate(60 39)" }, [
            ...isoCube(7, { top: "#5eead4", left: "#10b981", right: "#059669" })
          ]),
          el("g", { className: "ek-mp-explode-top" }, [
            el("polygon", { points: "60,20 74,27 60,34 46,27", fill: "#7c93ff", stroke: "#ffffff", strokeWidth: 0.9 }),
            el("polygon", { points: "46,27 60,34 60,38 46,31", fill: "#405cff" }),
            el("polygon", { points: "74,27 60,34 60,38 74,31", fill: "#2940bd" })
          ]),
          el("g", { className: "ek-mp-explode-left" }, [
            el("polygon", { points: "46,31 58,37 58,48 46,42", fill: "#405cff", stroke: "#ffffff", strokeWidth: 0.9 })
          ]),
          el("g", { className: "ek-mp-explode-right" }, [
            el("polygon", { points: "74,31 62,37 62,48 74,42", fill: "#2940bd", stroke: "#ffffff", strokeWidth: 0.9 })
          ]),
          el("g", { className: "ek-mp-explode-bottom" }, [
            el("polygon", { points: "60,44 72,50 60,55 48,50", fill: "#64748b", stroke: "#ffffff", strokeWidth: 0.8 })
          ])
        ]
      };

    case "scan-light":
      return {
        kind,
        viewBox: "0 0 120 72",
        children: [
          el("defs", {}, [
            el("clipPath", { id: id("clip") }, [
              el("polygon", { points: "60,11 82,21 82,51 60,61 38,51 38,21" })
            ]),
            el("linearGradient", { id: id("band"), x1: "0%", y1: "0%", x2: "0%", y2: "100%" }, [
              el("stop", { offset: "0%", stopColor: "#38bdf8", stopOpacity: 0 }),
              el("stop", { offset: "38%", stopColor: "#38bdf8", stopOpacity: 0.75 }),
              el("stop", { offset: "50%", stopColor: "#e0f2fe", stopOpacity: 1 }),
              el("stop", { offset: "62%", stopColor: "#38bdf8", stopOpacity: 0.75 }),
              el("stop", { offset: "100%", stopColor: "#38bdf8", stopOpacity: 0 })
            ])
          ]),
          el("ellipse", { cx: 60, cy: 62, rx: 22, ry: 4.5, fill: "#0ea5e9", fillOpacity: 0.14 }),
          el("polygon", { points: "60,11 82,21 60,31 38,21", fill: "#475569" }),
          el("polygon", { points: "38,21 60,31 60,61 38,51", fill: "#334155" }),
          el("polygon", { points: "82,21 60,31 60,61 82,51", fill: "#1e293b" }),
          el("g", { clipPath: `url(#${id("clip")})` }, [
            el("g", { className: "ek-mp-scan-band" }, [
              el("rect", { x: 34, y: 0, width: 52, height: 18, fill: `url(#${id("band")})` }),
              el("line", { x1: 36, y1: 9, x2: 84, y2: 9, stroke: "#f0f9ff", strokeWidth: 1.8 })
            ])
          ]),
          el("polygon", {
            points: "60,11 82,21 82,51 60,61 38,51 38,21",
            fill: "none",
            stroke: "#38bdf8",
            strokeOpacity: 0.55,
            strokeWidth: 1.1
          })
        ]
      };

    case "flow-indicator":
      return {
        kind,
        viewBox: "0 0 120 72",
        children: [
          el("rect", {
            x: 16,
            y: 29,
            width: 88,
            height: 14,
            rx: 7,
            fill: "#e2e8f0",
            stroke: "#94a3b8",
            strokeWidth: 1.2
          }),
          el("line", { x1: 24, y1: 33.5, x2: 96, y2: 33.5, stroke: "#ffffff", strokeOpacity: 0.7, strokeWidth: 1.4, strokeLinecap: "round" }),
          ...[0, 1, 2].map((index) =>
            el("g", { className: `ek-mp-flow-chevron ek-mp-flow-chevron--${index + 1}` }, [
              el("path", {
                d: "M 0 -5 L 6 0 L 0 5",
                transform: "translate(0 18)",
                fill: "none",
                stroke: "#10b981",
                strokeWidth: 2.3,
                strokeLinecap: "round",
                strokeLinejoin: "round"
              }),
              el("path", {
                d: "M 0 -5 L 6 0 L 0 5",
                transform: "translate(0 54)",
                fill: "none",
                stroke: "#10b981",
                strokeWidth: 2.3,
                strokeLinecap: "round",
                strokeLinejoin: "round"
              })
            ])
          )
        ]
      };

    case "uv-motion":
      return {
        kind,
        viewBox: "0 0 120 72",
        children: [
          el("path", {
            d: "M 20 52 L 54 52 Q 82 52 82 24 L 82 14",
            fill: "none",
            stroke: "#334155",
            strokeWidth: 20,
            strokeLinecap: "butt",
            strokeLinejoin: "round"
          }),
          el("path", {
            d: "M 20 52 L 54 52 Q 82 52 82 24 L 82 14",
            fill: "none",
            stroke: "#0284c7",
            strokeWidth: 15,
            strokeLinecap: "butt",
            strokeLinejoin: "round"
          }),
          el("path", {
            d: "M 20 52 L 54 52 Q 82 52 82 24 L 82 14",
            fill: "none",
            stroke: "#7dd3fc",
            strokeWidth: 8,
            strokeDasharray: "9 9",
            strokeLinecap: "round",
            className: "ek-mp-uv-stream"
          }),
          el("path", {
            d: "M 20 52 L 54 52 Q 82 52 82 24 L 82 14",
            fill: "none",
            stroke: "#e0f2fe",
            strokeWidth: 2.2,
            strokeDasharray: "5 13",
            strokeLinecap: "round",
            className: "ek-mp-uv-stream-fast"
          }),
          el("rect", { x: 15, y: 39, width: 6, height: 26, rx: 2, fill: "#64748b", stroke: "#334155", strokeWidth: 1 }),
          el("rect", { x: 69, y: 10, width: 26, height: 6, rx: 2, fill: "#64748b", stroke: "#334155", strokeWidth: 1 })
        ]
      };

    case "particle":
      return {
        kind,
        viewBox: "0 0 120 72",
        children: [
          el("g", { transform: "translate(60 52)" }, [
            el("circle", { cx: -3, cy: 0, r: 4.5, fill: "#38bdf8", className: "ek-mp-particle ek-mp-particle--1" }),
            el("circle", { cx: 4, cy: 0, r: 3.8, fill: "#7dd3fc", className: "ek-mp-particle ek-mp-particle--2" }),
            el("circle", { cx: 0, cy: 0, r: 5.2, fill: "#94a3b8", className: "ek-mp-particle ek-mp-particle--3" }),
            el("circle", { cx: -6, cy: 0, r: 3.4, fill: "#38bdf8", className: "ek-mp-particle ek-mp-particle--4" }),
            el("circle", { cx: 6, cy: 0, r: 4.2, fill: "#bae6fd", className: "ek-mp-particle ek-mp-particle--5" }),
            el("circle", { cx: -1, cy: 0, r: 4.8, fill: "#cbd5e1", className: "ek-mp-particle ek-mp-particle--6" })
          ]),
          el("path", { d: "M 48 52 L 52 63 L 68 63 L 72 52 Z", fill: "#475569" }),
          el("ellipse", { cx: 60, cy: 52, rx: 12, ry: 3.5, fill: "#94a3b8", stroke: "#334155", strokeWidth: 1.2 }),
          el("ellipse", { cx: 60, cy: 52, rx: 7.5, ry: 2, fill: "#1e293b" })
        ]
      };

    case "camera-transition":
      return {
        kind,
        viewBox: "0 0 120 72",
        children: [
          el("defs", {}, [
            el("linearGradient", { id: id("frustum"), x1: "0%", y1: "50%", x2: "100%", y2: "50%" }, [
              el("stop", { offset: "0%", stopColor: "#405cff", stopOpacity: 0.32 }),
              el("stop", { offset: "100%", stopColor: "#405cff", stopOpacity: 0.03 })
            ])
          ]),
          el("g", { transform: "translate(90 44)" }, [
            el("g", { className: "ek-mp-cam-focus", stroke: "#10b981", strokeWidth: 1.3, fill: "none", strokeLinecap: "round" }, [
              el("path", { d: "M -15 -14 L -15 -18 L -11 -18" }),
              el("path", { d: "M 15 -14 L 15 -18 L 11 -18" }),
              el("path", { d: "M -15 8 L -15 12 L -11 12" }),
              el("path", { d: "M 15 8 L 15 12 L 11 12" })
            ]),
            ...isoCube(10.5)
          ]),
          el("path", {
            d: "M 24 22 Q 44 12 54 34",
            fill: "none",
            stroke: "#94a3b8",
            strokeWidth: 1.3,
            strokeDasharray: "3 2.5"
          }),
          el("rect", {
            x: 16,
            y: 17,
            width: 14,
            height: 10,
            rx: 2,
            fill: "none",
            stroke: "#94a3b8",
            strokeWidth: 1.1,
            strokeDasharray: "2 2"
          }),
          el("g", { className: "ek-mp-cam-move" }, [
            el("polygon", { points: "10,0 32,-11 32,11", fill: `url(#${id("frustum")})` }),
            el("rect", { x: -8, y: -6, width: 15, height: 12, rx: 2.5, fill: "#405cff" }),
            el("polygon", { points: "7,-3.5 12,-6 12,6 7,3.5", fill: "#2940bd" }),
            el("circle", { cx: -1, cy: 0, r: 2.5, fill: "#ffffff" })
          ])
        ]
      };

    case "data-mapping":
      return {
        kind,
        viewBox: "0 0 120 72",
        children: [
          el("rect", { x: 14, y: 14, width: 32, height: 44, rx: 5, fill: "#ffffff", stroke: "#cbd5e1", strokeWidth: 1.2 }),
          el("rect", { x: 24, y: 20, width: 12, height: 32, rx: 3, fill: "#e2e8f0" }),
          el("g", { transform: "translate(24 52)" }, [
            el("rect", { x: 0, y: -32, width: 12, height: 32, rx: 3, fill: "#10b981", className: "ek-mp-data-bar" })
          ]),
          el("line", { x1: 18, y1: 24, x2: 21, y2: 24, stroke: "#94a3b8", strokeWidth: 1.2, strokeLinecap: "round" }),
          el("line", { x1: 18, y1: 36, x2: 21, y2: 36, stroke: "#94a3b8", strokeWidth: 1.2, strokeLinecap: "round" }),
          el("line", { x1: 18, y1: 48, x2: 21, y2: 48, stroke: "#94a3b8", strokeWidth: 1.2, strokeLinecap: "round" }),
          el("path", {
            d: "M 50 36 L 66 36 M 62 32.5 L 66 36 L 62 39.5",
            fill: "none",
            stroke: "#405cff",
            strokeWidth: 1.5,
            strokeLinecap: "round",
            strokeLinejoin: "round"
          }),
          el("circle", { cx: 52, cy: 36, r: 2.3, fill: "#10b981", className: "ek-mp-data-pulse" }),
          el("path", {
            d: "M 76 47 A 18 18 0 1 1 102 47",
            fill: "none",
            stroke: "#e2e8f0",
            strokeWidth: 4,
            strokeLinecap: "round"
          }),
          el("path", {
            d: "M 76 47 A 18 18 0 0 1 89 19",
            fill: "none",
            stroke: "#405cff",
            strokeWidth: 4,
            strokeLinecap: "round"
          }),
          el("g", { transform: "translate(89 37)" }, [
            el("g", { className: "ek-mp-data-needle" }, [
              el("line", { x1: 0, y1: 0, x2: 0, y2: -14, stroke: "#405cff", strokeWidth: 2.6, strokeLinecap: "round" }),
              el("circle", { cx: 0, cy: 0, r: 4, fill: "#ffffff", stroke: "#405cff", strokeWidth: 2 })
            ])
          ])
        ]
      };
  }
}
