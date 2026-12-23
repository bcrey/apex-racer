// Turns carShape.mjs into triangles: samples the shape on a grid, places one
// vertex per surface cell where the surface really is (dual contouring, so
// edges stay crisp), then thins the mesh out with Blender's decimator and
// writes it in the compact form the game loads.
//
//   node scripts/v3/build-car.mjs        (needs Blender on the PATH)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as shape from './carShape.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = mkdtempSync(path.join(tmpdir(), 'apex-car-'));

const gradient = (f, x, y, z, e = 0.02) => {
  const g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)];
  const l = Math.hypot(...g) || 1;
  return [g[0] / l, g[1] / l, g[2] / l];
};

/** Least-squares point closest to every surface plane crossing the cell. */
function solveCell(points, normals) {
  const n = points.length;
  const c = [0, 1, 2].map((k) => points.reduce((s, p) => s + p[k], 0) / n);
  const reg = 0.06;
  const A = [[reg, 0, 0], [0, reg, 0], [0, 0, reg]];
  const b = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const m = normals[i];
    const d = m[0] * (points[i][0] - c[0]) + m[1] * (points[i][1] - c[1]) + m[2] * (points[i][2] - c[2]);
    for (let r = 0; r < 3; r++) {
      for (let s = 0; s < 3; s++) A[r][s] += m[r] * m[s];
      b[r] += m[r] * d;
    }
  }
  const det = (q) => q[0][0] * (q[1][1] * q[2][2] - q[1][2] * q[2][1]) - q[0][1] * (q[1][0] * q[2][2] - q[1][2] * q[2][0]) + q[0][2] * (q[1][0] * q[2][1] - q[1][1] * q[2][0]);
  const D = det(A);
  const x = [0, 1, 2].map((k) => det(A.map((row, r) => row.map((v, s) => (s === k ? b[r] : v)))) / D);
  return x.map((v, k) => v + c[k]);
}

function polygonise(f, [min, max], h) {
  const n = [0, 1, 2].map((k) => Math.ceil((max[k] - min[k]) / h) + 1);
  const at = (i, j, k) => i + n[0] * (j + n[1] * k);
  const pos = (i, j, k) => [min[0] + i * h, min[1] + j * h, min[2] + k * h];
  const v = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) v[at(i, j, k)] = f(...pos(i, j, k));

  const cross = (a, b, va, vb) => {
    let lo = a, hi = b, flo = va;
    for (let s = 0; s < 14; s++) {
      const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
      const fm = f(...mid);
      if (fm < 0 === flo < 0) { lo = mid; flo = fm; } else hi = mid;
    }
    return lo;
  };
  const cellVertex = new Map();
  const verts = [];
  const edges = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const vals = [], corner = [];
    let inside = 0;
    for (let c = 0; c < 8; c++) {
      const q = [i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1)];
      const val = v[at(...q)];
      vals.push(val); corner.push(pos(...q));
      if (val < 0) inside++;
    }
    if (inside === 0 || inside === 8) continue;
    const pts = [], nrm = [];
    for (const [a, b] of edges) {
      if (vals[a] < 0 === vals[b] < 0) continue;
      const p = cross(corner[a], corner[b], vals[a], vals[b]);
      pts.push(p); nrm.push(gradient(f, ...p));
    }
    const p = solveCell(pts, nrm);
    const lo = pos(i, j, k);
    for (let a = 0; a < 3; a++) p[a] = Math.min(lo[a] + h, Math.max(lo[a], p[a]));
    cellVertex.set(at(i, j, k), verts.length);
    verts.push(p);
  }
  const quads = [];
  const quad = (a, b, c, d, flip) => {
    const q = [a, b, c, d].map((key) => cellVertex.get(key));
    if (q.some((x) => x === undefined)) return;
    quads.push(flip ? q.reverse() : q);
  };
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const s = v[at(i, j, k)] < 0;
    if (s !== v[at(i + 1, j, k)] < 0) quad(at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k), !s);
    if (s !== v[at(i, j + 1, k)] < 0) quad(at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1), !s);
    if (s !== v[at(i, j, k + 1)] < 0) quad(at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k), !s);
  }
  return { verts, quads };
}

function decimate(name, mesh, triangles, symmetric) {
  const input = path.join(tmp, `${name}.json`);
  const output = path.join(tmp, `${name}.out.json`);
  writeFileSync(input, JSON.stringify(mesh));
  const py = `
import bpy, json
bpy.ops.wm.read_factory_settings(use_empty=True)
data = json.load(open(${JSON.stringify(input)}))
me = bpy.data.meshes.new("part"); me.from_pydata(data["verts"], [], data["quads"]); me.update()
ob = bpy.data.objects.new("part", me); bpy.context.collection.objects.link(ob)
bpy.context.view_layer.objects.active = ob
tris = sum(len(p.vertices) - 2 for p in me.polygons)
mod = ob.modifiers.new("thin", "DECIMATE"); mod.ratio = min(1.0, ${triangles} / tris)
mod.use_symmetry = ${symmetric ? 'True' : 'False'}; mod.symmetry_axis = "Y"; mod.use_collapse_triangulate = True
bpy.ops.object.modifier_apply(modifier="thin")
me = ob.data
json.dump({"verts": [list(v.co) for v in me.vertices], "tris": [list(p.vertices) for p in me.polygons if len(p.vertices) == 3]}, open(${JSON.stringify(output)}, "w"))
`;
  const script = path.join(tmp, `${name}.py`);
  writeFileSync(script, py);
  execFileSync('blender', ['-b', '--factory-startup', '-P', script], { stdio: 'pipe' });
  return JSON.parse(readFileSync(output, 'utf8'));
}

/** Material ids, shared with the car shader in src/v3/car. */
export const MATERIAL = { body: 0, wing: 1, trim: 2, mirror: 3, pipe: 4, helmet: 5, driver: 6 };

const parts = [
  { name: 'body', f: shape.body, box: [[-25, -14.4, 0.8], [26, 14.4, 15.4]], h: 0.42, tris: 6200, symmetric: true },
  { name: 'wing', f: shape.wing, box: [[-26, -13, 8.6], [-17, 13, 16.6]], h: 0.24, tris: 560, symmetric: true },
  { name: 'trim', f: shape.trim, box: [[-25, -13, 0.6], [26, 13, 5.2]], h: 0.24, tris: 620, symmetric: true },
  { name: 'mirror', f: shape.mirrors, box: [[5, -12.6, 7.6], [9, 12.6, 11.8]], h: 0.24, tris: 220, symmetric: true },
  { name: 'pipe', f: shape.pipes, box: [[-25.4, -5, 3], [-21, 5, 7]], h: 0.17, tris: 420, symmetric: true },
  { name: 'helmet', f: shape.helmet, box: [[-4.5, -6.8, 8], [2, -0.8, 14]], h: 0.5, tris: 240, symmetric: false },
  { name: 'driver', f: shape.shoulders, box: [[-6, -8.4, 5], [1, 1, 11]], h: 0.6, tris: 140, symmetric: false },
];

const positions = [], normals = [], meta = [], indices = [];
for (const part of parts) {
  const raw = polygonise(part.f, part.box, part.h);
  const mesh = decimate(part.name, raw, part.tris, part.symmetric);
  const index = new Map();
  for (const tri of mesh.tris) {
    const p = tri.map((i) => mesh.verts[i]);
    const c = [0, 1, 2].map((k) => (p[0][k] + p[1][k] + p[2][k]) / 3);
    const corners = tri.map((vi, k) => {
      // Sample the surface direction a little way into this face, so faces
      // either side of a hard edge get their own normal and the edge stays hard
      const q = p[k];
      const len = Math.hypot(c[0] - q[0], c[1] - q[1], c[2] - q[2]) || 1;
      const step = Math.min(0.35, len * 0.5) / len;
      const at = q.map((v, a) => v + (c[a] - v) * step);
      const d = part.f(...at);
      const g0 = gradient(part.f, ...at, 0.08);
      const n = gradient(part.f, at[0] - g0[0] * d, at[1] - g0[1] * d, at[2] - g0[2] * d, 0.08);
      const key = `${vi}|${n.map((v) => Math.round(v * 5)).join(',')}`;
      let id = index.get(key);
      if (id === undefined) {
        id = positions.length / 3;
        index.set(key, id);
        positions.push(...q); normals.push(...n);
        meta.push(MATERIAL[part.name], 255);
      }
      return id;
    });
    // Wind every face the same way round, whatever the decimator did
    const n = [0, 1, 2].map((k) => normals[corners[0] * 3 + k] + normals[corners[1] * 3 + k] + normals[corners[2] * 3 + k]);
    const u = [0, 1, 2].map((k) => p[1][k] - p[0][k]);
    const w = [0, 1, 2].map((k) => p[2][k] - p[0][k]);
    const face = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const outward = face[0] * n[0] + face[1] * n[1] + face[2] * n[2] > 0;
    indices.push(...(outward ? corners : [corners[0], corners[2], corners[1]]));
  }
  console.log(part.name.padEnd(8), 'triangles', mesh.tris.length);
}

// Baked ambient occlusion: how much sky each point sees past the rest of the car
const solid = (x, y, z) => Math.min(shape.body(x, y, z), shape.wing(x, y, z), shape.trim(x, y, z), shape.mirrors(x, y, z));
const rays = [];
for (let i = 0; i < 64; i++) {
  const z = 1 - (i + 0.5) / 34;
  if (z < -0.75) break;
  const a = i * 2.399963;
  const r = Math.sqrt(1 - z * z);
  rays.push([Math.cos(a) * r, Math.sin(a) * r, z]);
}
const count = positions.length / 3;
for (let i = 0; i < count; i++) {
  const n = [normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]];
  const o = [0, 1, 2].map((k) => positions[i * 3 + k] + n[k] * 0.35);
  let open = 0, total = 0;
  for (const d of rays) {
    const w = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
    if (w <= 0.02) continue;
    let t = 0.2, clear = 1;
    for (let s = 0; s < 22; s++) {
      const p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
      const dist = Math.min(solid(...p), p[2]);
      clear = Math.min(clear, Math.max(0, (dist / t) * 3.2));
      if (clear < 0.02 || t > 14) break;
      t += Math.max(0.25, dist * 0.9);
    }
    open += clear * w;
    total += w;
  }
  meta[i * 2 + 1] = Math.round(255 * Math.min(1, total ? open / total : 1));
}

// Pack: 16-bit positions, 8-bit normals, material and occlusion
const SCALE = 1000;
const bytes = new ArrayBuffer(8 + count * 12 + indices.length * 2);
const view = new DataView(bytes);
view.setUint32(0, count, true);
view.setUint32(4, indices.length, true);
for (let i = 0; i < count; i++) {
  const o = 8 + i * 12;
  for (let k = 0; k < 3; k++) view.setInt16(o + k * 2, Math.round(positions[i * 3 + k] * SCALE), true);
  for (let k = 0; k < 3; k++) view.setInt8(o + 6 + k, Math.round(normals[i * 3 + k] * 127));
  view.setUint8(o + 9, meta[i * 2 + 1]);
  view.setUint8(o + 10, meta[i * 2]);
}
indices.forEach((v, i) => view.setUint16(8 + count * 12 + i * 2, v, true));
const base64 = Buffer.from(bytes).toString('base64');
writeFileSync(path.join(root, 'src/v3/carMeshData.ts'), `// Generated by scripts/v3/build-car.mjs from scripts/v3/carShape.mjs. Do not edit.
// ${count} vertices, ${indices.length / 3} triangles.
export const CAR_MESH_SCALE = 1 / ${SCALE};
export const CAR_MESH_BASE64 =
  '${base64}';
`);
console.log('vertices', count, 'triangles', indices.length / 3, 'bytes', bytes.byteLength);
