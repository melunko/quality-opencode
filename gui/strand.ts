import type { Spot } from "./tree"

/** What a strand is made of; Reip Looks names one of these in each look. Without a look it is a plain line. */
export interface Material { line: string; on: string; off: string; edge?: string }
/** The parts of the app's canvas that are used here. */
export interface Shape { kind: "line" | "polyline" | "polygon" | "rect" | "circle" | "path"; points?: number[][]; from?: number[]; to?: number[]; rect?: number[]; center?: number[]; radius?: number; d?: string; fill?: string; color?: string; width?: number; stroke?: string; strokeWidth?: number; cap?: "butt" | "round"; join?: "round"; dash?: number[]; dashOffset?: number }

const every = (spots: Spot[], step: number, from = 0) => spots.filter((_, at) => at >= from && (at - from) % step === 0)
const star = (x: number, y: number, r: number) => [0, 1, 2, 3, 4, 5, 6, 7].map(at => { const far = at % 2 ? r * .3 : r, turn = at * Math.PI / 4; return [x + Math.sin(turn) * far, y - Math.cos(turn) * far] })
/** A place beside a spot: u along the strand, v across. */
const beside = ([x, y, a]: Spot, u: number, v: number) => [x + Math.cos(a) * u - Math.sin(a) * v, y + Math.sin(a) * u + Math.cos(a) * v]
const box = (spot: Spot, w: number, h: number, side = 0) => [[-w, -h], [w, -h], [w, h], [-w, h]].map(([u, v]) => beside(spot, u! / 2, v! / 2 + side))
/** Distance between the points of a drawn line. */
const STEP = 3

/** One strand in the material of the look. */
export function draw(material: Material | undefined, spots: Spot[], on: boolean, plain: string): Shape[] {
  if (spots.length < 2) return []
  const color = material ? on ? material.on : material.off : plain, edge = material?.edge ?? color
  const points = every(spots, STEP).map(([x, y]) => [x, y]); points.push([spots.at(-1)![0], spots.at(-1)![1]])
  // Every joint leaves a trace, so a straight part gets none; only dashes are counted by them
  const bare = points.filter(([x, y], at) => { const before = points[at - 1], after = points[at + 1]; return !before || !after || Math.abs((x! - before[0]!) * (after[1]! - y!) - (y! - before[1]!) * (after[0]! - x!)) > .001 })
  const line = (width: number, stroke = color, more: Partial<Shape> = {}): Shape => ({ kind: "polyline", points: more.dash ? points : bare, color: stroke, width, cap: "round", join: "round", ...more })
  const dot = (x: number, y: number, radius: number, fill: string): Shape => ({ kind: "circle", center: [x, y], radius, fill })
  const path = (spot: Spot, d: string, more: Partial<Shape>): Shape => ({ kind: "path", center: [spot[0], spot[1]], d, ...more })
  const at = (spot: Spot, u: number, v: number) => beside(spot, u, v).map(value => value.toFixed(1)).join(" ")
  switch (material?.line) {
    case "pearls": return every(spots, 8, 4).flatMap(([x, y]) => [dot(x, y, 3.9, edge), dot(x - .3, y - .4, 3.2, color), dot(x - 1.1, y - 1.3, 1.2, "#ffffff")])
    case "stars": return [line(1.2, `${color}77`), ...every(spots, 22, 11).map(([x, y], index): Shape => ({ kind: "polygon", points: star(x, y, index % 2 ? 4 : 6.5), fill: color }))]
    case "clouds": return every(spots, 9, 2).map(([x, y], index) => dot(x + [0, 1.6, -1.2, .6][index % 4]!, y, [5.4, 4, 6, 4.4][index % 4]!, color))
    case "candy": return [line(10), line(10, "#ffffff", { dash: [5, 13], cap: "butt" }), line(2, "#ffffff88")]
    case "yarn": return [line(5), ...every(spots, 5).map((spot): Shape => { const [x, y, a] = spot, u = Math.cos(a + .7) * 2.2, v = Math.sin(a + .7) * 2.2; return { kind: "line", from: [x - u, y - v], to: [x + u, y + v], color: `${edge}99`, width: 1.2 } })]
    case "chain": return every(spots, 9, 4).map((spot, index): Shape => index % 2 ? { kind: "polygon", points: box(spot, 9, 2), fill: color } : path(spot, `M${at(spot, -3, -3.4)}L${at(spot, 3, -3.4)}Q${at(spot, 7, 0)} ${at(spot, 3, 3.4)}L${at(spot, -3, 3.4)}Q${at(spot, -7, 0)} ${at(spot, -3, -3.4)}Z`, { stroke: color, strokeWidth: 1.7 }))
    case "comic": return [line(11, edge), line(7), ...every(spots, 26, 13).map((spot): Shape => ({ kind: "polygon", points: box(spot, 3, 7), fill: edge }))]
    case "orbit": return [line(1.6, color, { dash: [9, 7], cap: "butt" }), ...every(spots, 64, 32).map(([x, y]) => dot(x, y, 3, color))]
    case "neon": return [line(15, `${color}1c`), line(9, `${color}40`), line(3.6), line(1.2, "#ffffff")]
    case "pixels": return every(spots, 9, 4).map(([x, y]): Shape => ({ kind: "rect", rect: [Math.round(x / 3) * 3 - 3, Math.round(y / 3) * 3 - 3, 6, 6], fill: color }))
    case "kelp": return [line(3), ...every(spots, 15, 7).map((spot, index): Shape => { const s = index % 2 ? 1 : -1; return path(spot, `M${at(spot, -4, 0)}Q${at(spot, 1, 11 * s)} ${at(spot, 9, 11 * s)}Q${at(spot, 8, 2 * s)} ${at(spot, -4, 0)}Z`, { fill: color }) })]
    case "zodiac": return [line(1.1), ...every(spots, 30, 15).map(([x, y], index): Shape => index % 3 ? dot(x, y, 2.2, color) : { kind: "polygon", points: star(x, y, 7), fill: color })]
    case "thorns": return [line(3), ...every(spots, 17, 8).map((spot, index): Shape => { const s = index % 2 ? 1 : -1; return { kind: "polygon", points: [beside(spot, -3.5, 0), beside(spot, 3.5, 0), beside(spot, 5, 9 * s)], fill: color } })]
    case "layers": return [line(15, `${color}33`), line(9, `${color}88`), line(4)]
    case "checks": return [line(11, edge), ...every(spots, 5, 2).map((spot, index): Shape => ({ kind: "polygon", points: box(spot, 5, 4.5, index % 2 ? 2.3 : -2.3), fill: color }))]
    default: return [line(2.5)]
  }
}

export interface Tile { top: number; h: number; shapes: Shape[] }
/** The app draws at most 2,048 shapes and 16,384 units of work in one canvas and leaves out the rest without a word, so what does not fit is cut in parts. */
const SHAPES = 1500, WORK = 9000, OVER = 24
const work = (shape: Shape) => shape.d ? Math.max(8, shape.d.length / 8) : Math.max(8, (shape.points?.length ?? 0) * 4)
export function tiles(shapes: Shape[], from: number, to: number): Tile[] {
  const reach = (shape: Shape) => { const ys = shape.points?.map(point => point[1]!) ?? [shape.from?.[1], shape.to?.[1], shape.center?.[1], shape.rect?.[1]].filter(value => value !== undefined); return [Math.min(...ys), Math.max(...ys)] as const }
  const spans = shapes.map(shape => [shape, ...reach(shape)] as const), result: Tile[] = []
  const cut = (top: number, h: number) => {
    const inside = spans.flatMap(([shape, high, low]): Shape[] => {
      if (low < top - OVER || high > top + h + OVER) return []
      if (shape.kind !== "polyline") return [shape]
      // Only its part in here; every point is as far from the next, so a dashed line goes on where it stopped
      const first = Math.max(0, shape.points!.findIndex(point => point[1]! >= top - OVER) - 1), end = shape.points!.findIndex(point => point[1]! > top + h + OVER)
      return [{ ...shape, points: shape.points!.slice(first, end < 0 ? undefined : end + 1), ...(shape.dash ? { dashOffset: first * STEP } : {}) }]
    })
    if ((inside.length > SHAPES || inside.reduce((sum, shape) => sum + work(shape), 0) > WORK) && h > 40) { const half = Math.ceil(h / 2); cut(top, half); cut(top + half, h - half); return }
    if (inside.length) result.push({ top, h, shapes: inside.map(shape => moved(shape, -top)) })
  }
  cut(from, to - from)
  return result
}
/** The same shape higher or lower. */
function moved(shape: Shape, by: number): Shape {
  const point = ([x, y]: number[]) => [x!, y! + by]
  return { ...shape, ...(shape.points ? { points: shape.points.map(point) } : {}), ...(shape.from ? { from: point(shape.from), to: point(shape.to!) } : {}), ...(shape.rect ? { rect: [shape.rect[0]!, shape.rect[1]! + by, shape.rect[2]!, shape.rect[3]!] } : {}),
    ...(shape.d ? { d: shape.d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${x} ${(Number(y) + by).toFixed(1)}`), center: undefined } : shape.center ? { center: point(shape.center) } : {}) }
}
