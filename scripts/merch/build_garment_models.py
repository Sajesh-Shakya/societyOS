"""Builds public/models/{hoodie,tshirt,quarterzip}.glb from CC0 source models (see public/models/README.md).

Each source is one welded mesh. This script splits it into named zone meshes by position on the garment,
adds a second UV set (front/back projection, so a stripe drawn at one height runs level across torso and
sleeves), keeps the source's baked shading as an occlusion map, and normalises scale and centre so every
garment sits at the same size in the viewer (shoulder to hem = 1 unit, +z is the front).

Usage: python3 scripts/merch/build_garment_models.py <dir with source .glb files> [--preview out.png]
"""
import io, json, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def load(path):
    b = Path(path).read_bytes()
    n = struct.unpack("<I", b[12:16])[0]
    j = json.loads(b[20:20 + n])
    blob = b[20 + n + 8:]

    def acc(i):
        a = j["accessors"][i]
        bv = j["bufferViews"][a["bufferView"]]
        off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        return np.frombuffer(blob, CT[a["componentType"]], a["count"] * NC[a["type"]], off).reshape(-1, NC[a["type"]]).copy()

    p = j["meshes"][0]["primitives"][0]
    tex = j["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    bv = j["bufferViews"][j["images"][j["textures"][tex]["source"]]["bufferView"]]
    albedo = bytes(blob[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]])
    return (acc(p["attributes"]["POSITION"]).astype(np.float64), acc(p["attributes"]["NORMAL"]).astype(np.float64),
            acc(p["attributes"]["TEXCOORD_0"]).astype(np.float64), acc(p["indices"]).reshape(-1, 3).astype(np.int64), albedo)


def lerp_at(y, pts):
    """Piecewise-linear x for a height y through (y, x) points sorted by y."""
    ys, xs = zip(*pts)
    return np.interp(y, ys, xs)


# Zone rules work in the source model's own coordinates (about 1.9 units tall, +z front) on triangle centroids.
# `arm` is the armhole seam as (y, |x|) points; everything outside it is sleeve.
SPECS = {
    "hoodie": dict(src="white-hoodie.glb", top=0.60, arm=[(-1, 0.445), (0.12, 0.445), (0.3, 0.43), (0.58, 0.40), (1, 0.40)],
                   cuff=-0.755, hem=-0.69, hood=[(0.0, 0.70), (0.20, 0.585), (0.40, 0.56), (1, 0.56)],
                   pocket=dict(y0=-0.69, y1=-0.22, x_top=0.26, x_bot=0.33), cords=dict(x=0.095, half=0.022, y0=0.07, y1=0.73)),
    "tshirt": dict(src="white-crew-neck-t-shirt.glb", top=0.94, arm=[(-1, 0.53), (0.33, 0.53), (0.55, 0.50), (0.80, 0.47), (1, 0.47)],
                   cuff=None, hem=None, collar=dict(y=0.86, x=0.27)),
    "quarterzip": dict(src="crewneck-sweatshirt.glb", top=0.93, arm=[(-1, 0.50), (0.25, 0.50), (0.5, 0.47), (0.80, 0.43), (1, 0.43)],
                       cuff=-0.76, hem=-0.72, collar=dict(y=0.80, x=0.30), zip=True),
}


def classify(spec, C, Nf, P, I):
    x, y, z = C[:, 0], C[:, 1], C[:, 2]
    ax = np.abs(x)
    zone = np.full(len(C), "body", dtype=object)
    sleeve = ax > lerp_at(y, spec["arm"])
    if "hood" in spec:
        hood = ~sleeve & (y > lerp_at(ax, spec["hood"]))
        zone[hood] = "hood"
    if "collar" in spec:
        zone[(y > spec["collar"]["y"]) & (ax < spec["collar"]["x"])] = "collar"
    zone[sleeve & (x > 0)] = "sleeve_left"  # the wearer's left is +x when the garment faces +z
    zone[sleeve & (x < 0)] = "sleeve_right"
    if spec.get("cuff") is not None:
        zone[sleeve & (y < spec["cuff"])] = "cuffs"
    if spec.get("hem") is not None:
        zone[~sleeve & (y < spec["hem"])] = "hem"
    if "pocket" in spec:
        p = spec["pocket"]
        half = np.interp(y, [p["y0"], p["y1"]], [p["x_bot"], p["x_top"]])
        zone[(zone == "body") & (z > 0) & (Nf[:, 2] > 0.2) & (y > p["y0"]) & (y < p["y1"]) & (ax < half)] = "pocket"
    if "cords" in spec:
        c = spec["cords"]
        span = np.abs(np.abs(P[I][:, :, 0]) - c["x"]).max(1)
        # The cords are modelled as two narrow, densely tessellated ridges on the chest.
        # A face belongs to a cord only when all three corners are on the ridge, so the edge follows the cord's base.
        zone[(z > 0.1) & (span < c["half"]) & (y > c["y0"]) & (y < c["y1"])] = "drawstrings"
    return zone


def split(P, N, UV, I, f):
    """Cuts every triangle that crosses f(P) = 0, so zone edges are clean seams rather than a zigzag of whole faces."""
    d = f(P)
    P, N, UV, d = list(P), list(N), list(UV), list(d)
    cache, out = {}, []

    def mid(i, j):
        key = (min(i, j), max(i, j))
        if key not in cache:
            t = d[i] / (d[i] - d[j])
            n = N[i] + (N[j] - N[i]) * t
            P.append(P[i] + (P[j] - P[i]) * t); N.append(n / max(np.linalg.norm(n), 1e-9)); UV.append(UV[i] + (UV[j] - UV[i]) * t); d.append(0.0)
            cache[key] = len(P) - 1
        return cache[key]

    for tri in I:
        s = [d[v] > 0 for v in tri]
        if s[0] == s[1] == s[2]:
            out.append(tri)
            continue
        k = 0 if s[1] == s[2] else 1 if s[0] == s[2] else 2  # the corner on its own side
        a, b, c = tri[k], tri[(k + 1) % 3], tri[(k + 2) % 3]
        ab, ac = mid(a, b), mid(a, c)
        out += [[a, ab, ac], [ab, b, c], [ab, c, ac]]
    return np.array(P), np.array(N), np.array(UV), np.array(out, dtype=np.int64)


def seams(spec):
    """Signed functions whose zero sets are the zone boundaries used by classify()."""
    fs = [lambda P: np.abs(P[:, 0]) - lerp_at(P[:, 1], spec["arm"])]
    if spec.get("cuff") is not None:
        fs.append(lambda P: np.where(np.abs(P[:, 0]) > 0.4, P[:, 1] - spec["cuff"], 1.0))
    if spec.get("hem") is not None:
        fs.append(lambda P: np.where(np.abs(P[:, 0]) < 0.6, P[:, 1] - spec["hem"], 1.0))
    if "hood" in spec:
        fs.append(lambda P: P[:, 1] - lerp_at(np.abs(P[:, 0]), spec["hood"]))
    if "collar" in spec:
        c = spec["collar"]
        fs.append(lambda P: P[:, 1] - c["y"])
        fs.append(lambda P: np.where(P[:, 1] > c["y"] - 0.02, np.abs(P[:, 0]) - c["x"], 1.0))
    if "pocket" in spec:
        p = spec["pocket"]
        front = lambda P: (P[:, 2] > 0) & (np.abs(P[:, 0]) < 0.42)
        fs.append(lambda P: np.where(front(P), P[:, 1] - p["y1"], 1.0))
        fs.append(lambda P: np.where(front(P) & (P[:, 1] < p["y1"] + 0.02), np.abs(P[:, 0]) - np.interp(P[:, 1], [p["y0"], p["y1"]], [p["x_bot"], p["x_top"]]), 1.0))
    return fs


def grid(fn, nu, nv):
    """A (nu+1) x (nv+1) quad grid as positions, uv and triangles."""
    u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1))
    P = np.array([fn(a, b) for a, b in zip(u.ravel(), v.ravel())])
    idx = []
    for r in range(nv):
        for c in range(nu):
            a = r * (nu + 1) + c
            idx += [[a, a + 1, a + nu + 2], [a, a + nu + 2, a + nu + 1]]
    return P, np.stack([u.ravel(), v.ravel()], 1), np.array(idx)


def normals(P, I):
    n = np.zeros_like(P)
    f = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
    for k in range(3):
        np.add.at(n, I[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def box(cx, cy, cz, w, h, d):
    """An axis-aligned box as (P, UV, I)."""
    P = np.array([[cx + sx * w / 2, cy + sy * h / 2, cz + sz * d / 2] for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)])
    I = np.array([[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [1, 5, 7], [1, 7, 3], [0, 2, 6], [0, 6, 4]])
    return P, np.zeros((8, 2)), I


def merge(parts):
    P, UV, I, n = [], [], [], 0
    for p, uv, i in parts:
        P.append(p); UV.append(uv); I.append(i + n); n += len(p)
    return np.vstack(P), np.vstack(UV), np.vstack(I)


def quarter_zip_parts(P, front_z):
    """A stand collar and a zip for the crewneck: the only geometry here that is not from the source model."""
    ring = P[(P[:, 1] > 0.80) & (np.abs(P[:, 0]) < 0.3)]
    a = np.abs(ring[:, 0]).max()
    zc, b = (ring[:, 2].max() + ring[:, 2].min()) / 2, (ring[:, 2].max() - ring[:, 2].min()) / 2
    y_back, y_front = ring[ring[:, 2] < zc][:, 1].max() - 0.03, ring[ring[:, 2] > zc + b * 0.6][:, 1].min()
    h, gap, drop = 0.13, 0.03, 0.09
    # Wide at the base, so it covers the crew neckband and meets the shoulders in a clean seam; narrower at the top.
    flare = lambda v: 1.25 - 0.4 * v ** 1.5

    def collar(u, v, out=1.0):
        # Open at the centre front, where the zip runs: u goes from one front edge round the back to the other.
        t = gap + (2 * np.pi - 2 * gap) * u
        f = (np.cos(t) + 1) / 2
        base = y_front * f + y_back * (1 - f) - drop
        top = y_back + h - 0.035 * f
        r = flare(v) * out
        return [a * r * np.sin(t), base + (top - base) * v, zc + b * r * np.cos(t)]

    Po, UVo, Io = grid(collar, 48, 8)
    Pi, UVi, Ii = grid(lambda u, v: collar(u, v, 0.95), 48, 8)
    # Rolled top edge joining the outer and inner faces.
    Pr, UVr, Ir = grid(lambda u, v: collar(u, 1.0, 1.0 - 0.05 * v), 48, 1)
    cP, cUV, cI = merge([(Po, UVo, Io), (Pi, UVi, Ii[:, ::-1]), (Pr, UVr, Ir)])
    top_y, end_y = y_back + h - 0.035 - 0.004, y_front - 0.36

    centre = P[np.abs(P[:, 0]) < 0.04]

    def raw_z(y):
        v = (y - (y_front - drop)) / (top_y - (y_front - drop))
        on_collar = zc + b * flare(np.clip(v, 0, 1))
        near = centre[np.abs(centre[:, 1] - y) < 0.03]
        return max(on_collar if v > 0 else -1.0, near[:, 2].max() if len(near) else -1.0)

    # Smoothed along its length, so the zip lies flat instead of following every fold.
    zy = np.linspace(end_y - 0.02, top_y + 0.02, 90)
    zz = np.convolve(np.pad([raw_z(y) for y in zy], 4, mode="edge"), np.ones(9) / 9, mode="valid")
    zip_z = lambda y: float(np.interp(y, zy, zz)) + 0.003

    def tape(u, v):
        y = top_y + (end_y - top_y) * v
        return [(u - 0.5) * 0.036, y, zip_z(y) + 0.004]

    zP, zUV, zI = grid(tape, 2, 48)
    # Metal parts: a chain of teeth, the slider, its pull tab and the bottom stop.
    metal, y = [], top_y - 0.012
    while y > end_y + 0.012:
        metal.append(box(0, y, zip_z(y) + 0.007, 0.0085, 0.005, 0.005))
        y -= 0.0085
    sy = top_y - 0.03
    metal.append(box(0, sy, zip_z(sy) + 0.011, 0.02, 0.026, 0.01))
    metal.append(box(0, sy - 0.036, zip_z(sy - 0.036) + 0.014, 0.011, 0.05, 0.003))
    metal.append(box(0, end_y + 0.008, zip_z(end_y + 0.008) + 0.008, 0.016, 0.01, 0.006))
    return {"collar_stand": (cP, cUV, cI), "zipper": (zP, zUV, zI[:, ::-1]), "zipper_pull": merge(metal)}


def build(name, spec, src_dir):
    P, N, UV, I, albedo = load(Path(src_dir) / spec["src"])
    for f in seams(spec):
        P, N, UV, I = split(P, N, UV, I, f)
    C = P[I].mean(1)
    Nf = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
    Nf /= np.maximum(np.linalg.norm(Nf, axis=1, keepdims=True), 1e-9)
    mid = P[np.abs(P[:, 0]) < 0.2]
    ys = np.linspace(P[:, 1].min(), P[:, 1].max(), 60)
    zs = np.array([mid[np.abs(mid[:, 1] - yy) < 0.03][:, 2].max(initial=0) for yy in ys])
    front_z = lambda y: np.interp(y, ys, zs)
    zone = classify(spec, C, Nf, P, I)

    # Second UV set: front on the left half, back mirrored on the right half, height as v.
    x0, x1, y0, y1 = P[:, 0].min(), P[:, 0].max(), P[:, 1].min(), P[:, 1].max()
    def uv1(p, front):
        u = (p[:, 0] - x0) / (x1 - x0) * 0.5
        return np.stack([np.where(front, u, 1 - u), (p[:, 1] - y0) / (y1 - y0)], 1)

    scale = 1.0 / (spec["top"] - y0)
    offset = np.array([(x0 + x1) / 2, (spec["top"] + y0) / 2, (P[:, 2].min() + P[:, 2].max()) / 2])
    norm = lambda p: (p - offset) * scale

    meshes = {}
    face_front = Nf[:, 2] >= 0
    for z in sorted(set(zone)):
        sel = np.where(zone == z)[0]
        key = {}
        idx = np.empty((len(sel), 3), dtype=np.int64)
        for r, f in enumerate(sel):
            for k in range(3):
                kk = (I[f, k], bool(face_front[f]))
                idx[r, k] = key.setdefault(kk, len(key))
        vid = np.array([k[0] for k in key]); fr = np.array([k[1] for k in key])
        meshes[z] = dict(P=norm(P[vid]), N=N[vid], UV0=UV[vid], UV1=uv1(P[vid], fr), I=idx, baked=True)
    if spec.get("zip"):
        for z, (gP, gUV, gI) in quarter_zip_parts(P, front_z).items():
            meshes[z] = dict(P=norm(gP), N=normals(gP, gI), UV0=gUV, UV1=uv1(gP, np.ones(len(gP), bool)), I=gI, baked=False)

    grey = Image.open(io.BytesIO(albedo)).convert("L").resize((1024, 1024), Image.LANCZOS)
    g = np.asarray(grey).astype(np.float64)
    g = np.clip(g / np.percentile(g, 85), 0, 1) * 255  # the plain fabric reads as fully lit; only seams, rib and creases darken
    buf = io.BytesIO()
    Image.fromarray(g.astype(np.uint8)).convert("RGB").save(buf, "JPEG", quality=82)
    extras = {"uvBox": [float(v) for v in (*norm(np.array([[x0, y0, 0.0]]))[0][:2], *norm(np.array([[x1, y1, 0.0]]))[0][:2])],
              "bodyHalfWidth": float(spec["arm"][0][1] * scale)}
    return meshes, buf.getvalue(), extras


def write_glb(path, meshes, ao_jpeg, extras):
    blob = bytearray()
    views, accs, gm, nodes, mats = [], [], [], [], []

    def add(arr, target=None, minmax=False):
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": arr.nbytes, **({"target": target} if target else {})})
        blob.extend(arr.tobytes())
        ctype = {np.dtype("float32"): 5126, np.dtype("uint32"): 5125}[arr.dtype]
        a = {"bufferView": len(views) - 1, "componentType": ctype, "count": len(arr) if arr.ndim > 1 else arr.size,
             "type": {1: "SCALAR", 2: "VEC2", 3: "VEC3"}[arr.shape[1] if arr.ndim > 1 else 1]}
        if minmax:
            a["min"], a["max"] = arr.min(0).tolist(), arr.max(0).tolist()
        accs.append(a)
        return len(accs) - 1

    for name, m in meshes.items():
        mat = {"name": name, "doubleSided": True, "pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0.8 if name == "zipper_pull" else 0, "roughnessFactor": 0.35 if name == "zipper_pull" else 0.9}}
        if m["baked"]:
            mat["occlusionTexture"] = {"index": 0, "texCoord": 0}
        mats.append(mat)
        prim = {"attributes": {"POSITION": add(m["P"].astype(np.float32), 34962, True), "NORMAL": add(m["N"].astype(np.float32), 34962),
                               "TEXCOORD_0": add(m["UV0"].astype(np.float32), 34962), "TEXCOORD_1": add(m["UV1"].astype(np.float32), 34962)},
                "indices": add(m["I"].astype(np.uint32).ravel(), 34963), "material": len(mats) - 1}
        gm.append({"name": name, "primitives": [prim]})
        nodes.append({"name": name, "mesh": len(gm) - 1})
    while len(blob) % 4:
        blob.append(0)
    views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(ao_jpeg)})
    blob.extend(ao_jpeg)
    while len(blob) % 4:
        blob.append(0)
    j = {"asset": {"version": "2.0", "generator": "societyOS merch build_garment_models.py"}, "scene": 0, "scenes": [{"nodes": list(range(len(nodes))), "extras": extras}],
         "nodes": nodes, "meshes": gm, "materials": mats, "accessors": accs, "bufferViews": views, "buffers": [{"byteLength": len(blob)}],
         "images": [{"bufferView": len(views) - 1, "mimeType": "image/jpeg"}], "textures": [{"source": 0, "sampler": 0}], "samplers": [{"magFilter": 9729, "minFilter": 9987}]}
    js = json.dumps(j, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    out = struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(js) + 8 + len(blob)) + struct.pack("<I4s", len(js), b"JSON") + js + struct.pack("<I4s", len(blob), b"BIN\0") + bytes(blob)
    Path(path).write_bytes(out)


def preview(all_meshes, out):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(2, len(all_meshes), figsize=(7 * len(all_meshes), 14))
    for k, (name, meshes) in enumerate(all_meshes.items()):
        for row, sign in enumerate([1, -1]):
            for i, (z, m) in enumerate(meshes.items()):
                c = m["P"][m["I"]].mean(1)
                n = np.cross(m["P"][m["I"][:, 1]] - m["P"][m["I"][:, 0]], m["P"][m["I"][:, 2]] - m["P"][m["I"][:, 0]])[:, 2]
                s = n * sign > 0
                ax[row, k].scatter(c[s, 0] * sign, c[s, 1], s=1.5, label=z, color=plt.cm.tab20(i))
            ax[row, k].set_aspect("equal"); ax[row, k].grid(True); ax[row, k].set_title(f"{name} {'front' if sign > 0 else 'back'}")
        ax[0, k].legend(markerscale=6, fontsize=8)
    plt.tight_layout(); plt.savefig(out, dpi=55)


if __name__ == "__main__":
    src = sys.argv[1]
    out_dir = Path(__file__).resolve().parents[2] / "public" / "models"
    out_dir.mkdir(parents=True, exist_ok=True)
    built = {}
    for name, spec in SPECS.items():
        meshes, ao, extras = build(name, spec, src)
        write_glb(out_dir / f"{name}.glb", meshes, ao, extras)
        built[name] = meshes
        allp = np.vstack([m["P"] for m in meshes.values()])
        print(name, {z: len(m["I"]) for z, m in meshes.items()}, "bbox", allp.min(0).round(2), allp.max(0).round(2), extras, f"{(out_dir / f'{name}.glb').stat().st_size // 1024} KB")
    if "--preview" in sys.argv:
        preview(built, sys.argv[sys.argv.index("--preview") + 1])
