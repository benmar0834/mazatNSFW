import { setPrint, printHats, printFile } from "./patterns.js";
import { cinchSleeve, overPlate } from "./equipment.js";
import { signatureBelt } from "./signature-gear-fit.js";
import { bald, defaultScalp } from "./hair.js";
import { accessories } from "./ornaments.js";
import { enabled, fitFaceGear } from "./traits.js";
import { canSeparate, clearSides, needsSideFit, opposite, setSideOption, setWornSide, wearEntries, wornSide } from "./sides.js";
import { fitSide, sideMask } from "./side-fit.js";
import { schoolBlazer, exposedArms } from "./shirt-fit.js";
import { polish } from "./footwear.js";
import {
  wardrobeCatalog,
  defaultTints,
  cutName,
  materialKeys,
  surfaces,
  garmentLayout,
} from "./wardrobe.js";
import { starterWear } from "./catalog.js";
import { detailed } from "./detailed/settings.js";
import { buildLocks } from "./strands.js";
import { packAvatar } from "./avatar.js";
import { bounds, syncBounds, stream } from "./fit.js";
import { decode, convertIndexedToRgb, encode } from "fast-png";

// Companion slots are independent pieces grouped under one editor tab.
export const companions = { AccessoryArm: "AccessoryBand", Outerwear: "AccessorySide", AccessoryWaist: "AccessoryCharm" };
export const clothes = {
  Tops: "Tops",
  Bottoms: "Bottoms",
  Shoes: "Shoes",
  Outerwear: "Outerwear",
  Socks: "Socks",
  AccessoryNeck: "Neck",
  AccessoryShoulder: "Shoulders",
  AccessorySide: "Side armor",
  AccessoryBack: "Packs",
  AccessoryRoll: "Bedroll",
  AccessoryBand: "Armbands",
  AccessoryArm: "Arms",
  AccessoryWaist: "Belts",
  AccessoryCharm: "Charms",
  AccessoryLeg: "Legs",
  InnerTop: "Undershirts",
  InnerBottom: "Base shorts",
  Onepiece: "Outfits",
};
export const styles = {
  AllHair: "Styles",
  Front: "Front",
  Back: "Back",
  Tied: "Ties",
  Sideburns: "Sides",
  Ahoge: "Cowlicks",
  Hanege: "Flyaways",
  Base: "Scalp",
};
const lightCarrier = (id) =>
  ["Outerwear-Slick", "Outerwear-Police", "Outerwear-ChestRig"].includes(id);
const carrier = (id) =>
  /^(InnerTop|Outerwear)-(Loaded|Plate)Carrier$/.test(id) ||
  lightCarrier(id) || id === "InnerTop-SoftArmor";

export function undress(p) {
  for (const slot of Object.keys(p.wear ?? {})) clearSides(p, slot);
  p.wear = {};
  p.outfit = "none";
  if (p.build !== "Chibi") p.nipples = true;
  delete p.textureLayouts;
  for (const key of Object.keys(p.patterns ?? {}))
    if (key !== "hat") setPrint(p, key, null);
  const first = ["Tio", "Rimor"].includes(p.base) ? 16 : 23;
  for (const field of ["tints", "textures"]) {
    if (!p[field]) continue;
    p[field] = Object.fromEntries(
      Object.entries(p[field]).filter(
        ([key]) => /^\d+$/.test(key) && Number(key) < first,
      ),
    );
  }
}

export function applyWardrobePreset(p, mode, catalog = [], body = "Female") {
  undress(p);
  if (mode === "nude") return;
  const male = body === "Male";
  if (mode === "underwear") {
    selectPiece(p, "InnerTop", male ? "InnerTop-Sport" : "InnerTop-Balconette", catalog);
    selectPiece(p, "InnerBottom", male ? "InnerBottom-Sport" : "InnerBottom-HighCut", catalog);
    return;
  }
  if (mode === "bikini") {
    selectPiece(p, "InnerTop", "InnerTop-Bikini", catalog);
    selectPiece(p, "InnerBottom", "InnerBottom-Bikini", catalog);
    p.tints["InnerTop-Bikini.layer"] = "#ff5ea8";
    p.tints["InnerBottom-Bikini.layer"] = "#ff5ea8";
    return;
  }
  if (mode === "random") {
    const pick = (slot) => {
      const pool = catalog.filter(
        (x) =>
          x.slot === slot &&
          !x.hidden &&
          (slot !== "InnerTop" || !carrier(x.id)) &&
          (!male || slot !== "InnerTop" || ["InnerTop-003", "InnerTop-Sport", "InnerTop-Bikini", "InnerTop-CrossTape"].includes(x.id)),
      );
      return pool.length ? pool[Math.floor(Math.random() * pool.length)].id : "";
    };
    for (const slot of ["InnerTop", "InnerBottom", "Tops", "Bottoms", "Shoes"]) {
      const id = pick(slot);
      if (id) selectPiece(p, slot, id, catalog);
    }
  }
}

export function selectPiece(p, slot, id, catalog = [], { other = false, side } = {}) {
  const hair = Object.hasOwn(styles, slot),
    group = hair ? "locks" : "wear";
  const set = (p[group] ??= {});
  const previous = { ...set };
  const was = wearEntries(p);
  if (slot === "AllHair") {
    p.locks = { AllHair: id };
    if (id !== bald && set.Base) p.locks.Base = set.Base;
    return;
  }
  if (hair && id && set.AllHair === bald) delete set.AllHair;
  if (hair && ["Front", "Back"].includes(slot)) {
    delete set.AllHair;
    if (slot === "Front") set.Back ??= "Back-101";
    else set.Front ??= "Front-001";
  }
  if (!hair && id) {
    const bundled = !Object.keys(previous).length && p.outfit !== "none";
    const splitting =
      !!previous.Onepiece && (slot === "Tops" || slot === "Bottoms");
    if (slot === "Onepiece") {
      delete set.Tops;
      delete set.Bottoms;
      delete set.AccessoryWaist;
    } else if (slot === "Tops" || slot === "Bottoms") delete set.Onepiece;
    if ((bundled || splitting) && slot !== "Onepiece") {
      set.Tops ??= starterWear.Tops;
      set.Bottoms ??= starterWear.Bottoms;
    }
    if (bundled && slot !== "Shoes") set.Shoes = starterWear.Shoes;
  }
  if (carrier(id)) {
    const other = slot === "InnerTop" ? "Outerwear" : "InnerTop";
    if (carrier(set[other])) delete set[other];
  }
  if (slot === "AccessoryRoll" && id) set.AccessoryBack ??= "AccessoryBack-Assault";
  if (slot === "AccessoryBack" && !id) delete set.AccessoryRoll;
  if (other) {
    const current = wornSide(p, slot);
    setSideOption(p, "pairs", slot, id);
    setWornSide(p, slot, current === "both" ? "left" : current);
  } else if (id) set[slot] = id;
  else delete set[slot];
  if (!hair) {
    if (!canSeparate(slot, set[slot])) clearSides(p, slot);
    else if (side || set[slot] === p.pairs?.[slot]) setWornSide(p, slot, side ?? "both");
    if (slot === "AccessoryNeck") fitFaceGear(p, slot);
    if (!Object.keys(set).length) p.outfit = "none";
    const now = wearEntries(p);
    for (const key of Object.keys(p.patterns ?? {}))
      if (key !== "hat" && !now.some(([, id]) => id === key)) setPrint(p, key, null);
    const retained = new Set(
      catalog
        .filter(
          (r) =>
            set[r.slot] === r.id ||
            p.pairs?.[r.slot] === r.id ||
            (r.legacySlot && set[r.legacySlot] === r.id),
        )
        .flatMap(materialKeys),
    );
    // Keep edits on a retained part even if preceding slots change their material count.
    const ids = (slots) =>
      slots.flatMap(
        ([, key]) =>
          catalog
            .find((x) => x.id === key)
            ?.parts.map((_, i) => key + "-" + i) || [],
      );
    const oldFabric = { tints: p.tints, textures: p.textures };
    const old = ids(was),
      updated = ids(now);
    const first = ["Tio", "Rimor"].includes(p.base) ? 16 : 23;
    for (const field of ["tints", "textures"]) {
      const next = Object.fromEntries(
        Object.entries(p[field]).filter(([key]) => retained.has(key)),
      );
      old.forEach((key, k) => {
        const index = updated.indexOf(key);
        if (index >= 0 && p[field][first + k])
          next[first + index] = p[field][first + k];
      });
      p[field] = next;
    }
    // Both fits share the same atlas. Keep custom dyes and prints when
    // moving armor to the other side of a jacket or adding pouches.
    if (carrier(id)) {
      const prior = Object.values(previous).find(carrier);
      if (prior && prior !== id && prior.endsWith("Carrier") && id.endsWith("Carrier")) {
        for (const field of ["tints", "textures"]) {
          for (const key of retained) {
            if (!key.startsWith(id + ".")) continue;
            const value = oldFabric[field][prior + key.slice(id.length)];
            if (value) p[field][key] = value;
          }
        }
      }
    }
    for (const key of Object.keys(p.textureLayouts ?? {}))
      if (!now.some(([, id]) => id === key)) delete p.textureLayouts[key];
    if (id && !was.some(([, key]) => key === id)) {
      const row = catalog.find((r) => r.id === id);
      if (row?.previousLayout) (p.textureLayouts ??= {})[id] = 2;
      Object.assign(p.tints, defaultTints(row));
    }
  }
}
// A library update can change the vertex count without renaming the file.
// Reject mismatched bytes before using the catalog offsets for fitting.
export class PieceMeshError extends Error {
  constructor(file) {
    super("The wardrobe mesh does not match the library. Refresh the editor and try again. (" + file + ")");
    this.file = "pieces/" + file;
  }
}

export async function pieces(model, p, rig, load, fabricMap, color) {
  const shaved = p.locks?.AllHair === bald;
  if (shaved && Object.keys(p.locks).length !== 1)
    throw Error("Bald cannot be combined with other hair pieces.");
  if (p.wear?.AccessoryRoll && !p.wear.AccessoryBack)
    throw Error("A rolled sleeping mat needs a backpack.");
  if (carrier(p.wear?.InnerTop) && carrier(p.wear?.Outerwear))
    throw Error("Choose one armor layer.");
  const names = [
    ...wearEntries(p),
    ...(shaved ? [] : Object.entries(p.locks || {})),
  ];
  const separates = p.outfit === "none" || Object.keys(p.wear || {}).length > 0;
  const adorn = [p.ears, p.facialHair, p.earrings, p.headpiece, p.hat, p.comms, p.optics, p.eyewear, p.covering].some(enabled);
  if (!names.length && !separates && !adorn && !shaved && (p.base === "import" || !color)) return {};
  if (p.base === "import")
    throw Error("Studio parts require a fitted starter.");
  const get = (name) => load("pieces/" + name);
  const catalog = wardrobeCatalog(
    JSON.parse(new TextDecoder().decode(await get("index.json"))),
  );
  const rows = names.map(([slot, id]) => {
    const x = catalog.find(
      (x) => (x.slot === slot || x.legacySlot === slot) && x.id === id,
    );
    if (
      !x ||
      !Object.hasOwn(x.parts ? clothes : styles, slot) ||
      !Object.hasOwn(x.parts ? p.wear : p.locks, slot)
    )
      throw Error("Unknown part: " + slot);
    if (x.parts && needsSideFit(p, slot, id)) {
      const side = wornSide(p, slot);
      return { ...x, slot, side: p.wear[slot] === id ? side : opposite(side),
        parts: x.parts.map(part => ({ ...part, [rig]: { ...part[rig] } })) };
    }
    return x.slot === slot ? x : { ...x, slot };
  });
  if (p.locks?.AllHair && (p.locks.Front || p.locks.Back))
    throw Error("Choose a complete style or separate front and back hair.");
  if (p.wear?.Onepiece && (p.wear.Tops || p.wear.Bottoms))
    throw Error("Choose an outfit or separates.");
  const { doc, binary } = model;
  let size = binary.length;
  const chunks = [binary],
    maps = new Map();
  function accessor(buf, type, componentType = 5126) {
    const offset = Math.ceil(size / 4) * 4;
    chunks.push(
      new Uint8Array(offset - size),
      new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
    );
    size = offset + buf.byteLength;
    const index =
      doc.bufferViews.push({
        buffer: 0,
        byteOffset: offset,
        byteLength: buf.byteLength,
      }) - 1;
    const a = {
      bufferView: index,
      componentType,
      type,
      count: buf.length / { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type],
    };
    if (type === "VEC3") syncBounds(a, buf);
    return doc.accessors.push(a) - 1;
  }
  const node = (kind) =>
    doc.nodes.find((n) => n.name === kind && n.mesh != null);
  const scalp = bounds(model, /_HairBack_/);
  const scale = scalp.max[0] / 0.0961;
  const shift = [0, scalp.max[1] - 1.658 * scale, scalp.min[2] + 0.139 * scale];
  async function append(mesh, material, part, hair = false, row) {
    let { file, n, count, coils, antenna } = part;
    const data = await get(file);
    const indexOffset = n * (hair ? 32 : 56);
    if (data.byteLength !== indexOffset + count * 2 || count % 3 !== 0)
      throw new PieceMeshError(file);
    const f = (offset, size) =>
      new Float32Array(data.buffer, data.byteOffset + offset, size);
    const u = (offset, size) =>
      new Uint16Array(data.buffer, data.byteOffset + offset, size);
    let pos = f(0, n * 3),
      normal = f(n * 12, n * 3),
      uv = f(n * 24, n * 2),
      index;
    let j, w;
    if (hair) {
      if (coils) {
        // The curls share a continuous surface. Only the guide-based cuts
        // need strand extrusion. Keep cached source buffers in scalp space.
        pos = pos.slice();
        index = u(n * 32, count);
      } else {
        ({ pos, normal, uv, index } = buildLocks(
          pos,
          uv,
          p.build === "Chibi",
          p.build === "PS2",
        ));
      }
      n = pos.length / 3;
      const head = doc.skins[node("Hair").skin].joints.findIndex(
        (i) => doc.nodes[i].name === "J_Bip_C_Head",
      );
      if (head < 0) throw Error("Missing scalp joint");
      j = new Uint16Array(n * 4);
      w = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        j[4 * i] = head;
        w[4 * i] = 1;
        for (let k = 0; k < 3; k++)
          pos[3 * i + k] = pos[3 * i + k] * scale + shift[k];
      }
    } else {
      index = u(indexOffset, count);
      for (let i = 0; i < count; i++)
        if (index[i] >= n) throw new PieceMeshError(file);
      const unit = rig === "Rimor" ? 1.17 : 1;
      if (row.id.endsWith("-Pleated") && row.slot !== "Bottoms") {
        const visible = [];
        for (let k = 0; k < count; k += 3) {
          const i = 3 * index[k];
          const wrist = Math.abs(pos[i]) > 0.36 * unit;
          if (
            row.slot === "AccessoryLeg"
              ? pos[i + 1] < 0.9 * unit
              : row.slot === "AccessoryArm"
                ? wrist
                : !wrist
          )
            visible.push(index[k], index[k + 1], index[k + 2]);
        }
        index = new Uint16Array(visible);
      }
      // The blazers include an entire dress shirt. Its elbow can pass
      // through the jacket when bent. Keep the visible placket and cuffs.
      if (schoolBlazer(row.id) && n === 2476) {
        const keep = [];
        for (let k = 0; k < index.length; k += 3) {
          const face = index.subarray(k, k + 3);
          if (face.every(i => {
            const span = Math.abs(pos[3 * i]) / unit;
            return span > 0.19 && span < 0.47;
          })) continue;
          keep.push(...face);
        }
        index = new Uint16Array(keep);
      }
      const panel = sleevePanels.get(row.id);
      if (panel !== undefined && row.parts[panel]?.[rig]?.file === file &&
          p.build !== detailed && !row.originalLayout)
        pos = fitForearm(pos, row.id, unit);
      // The racing suit's base layer already hugs the skin.
      const hem = row.id === "Tops-148" && row.parts[0][rig].file === file
        ? null : hemFits.get(row.family ?? row.id);
      if (hem) {
        pos = pos.slice();
        normal = normal.slice();
        fitHem(pos, normal, unit, hem, row.id === "Tops-148");
      }
      pos = fitCut(
        pos,
        row,
        unit,
        p.wear.Outerwear === "Outerwear-Initial_010",
      );
      pos = fitCarrier(pos, row, p.wear, unit, antenna);
      if (row.id === "AccessoryNeck-Tags" && carrier(p.wear.Outerwear))
        pos = overPlate(pos, unit);
      if (p.wear.AccessoryBand && ["Tops", "Outerwear", "Onepiece", "InnerTop"].includes(row.slot) && !carrier(row.id))
        pos = cinchSleeve(pos, unit, p.pairs?.AccessoryBand ? "both" : wornSide(p, "AccessoryBand"));
      j = u(n * 32, 4 * n);
      w = f(40 * n, 4 * n);
      // The cropped and full-length trouser blocks have inward winding.
      // The fabric is double-sided but the MToon outline uses back faces.
      const trousers = /^Bottoms-(00[1-4]|153|Initial_010)$/.test(row.id);
      if (trousers || row.id === "Outerwear-Initial_010") {
        index = index.slice();
        for (let k = 0; k < index.length; k += 3)
          [index[k + 1], index[k + 2]] = [index[k + 2], index[k + 1]];
        normal = normal.map((v) => -v);
      }
      if (row.id === "Outerwear-Initial_010") {
        j = j.slice();
        w = w.slice();
        const names = doc.skins[node("Body").skin].joints.map(
          (k) => doc.nodes[k].name,
        );
        drapePoncho(pos, normal, uv, w, j, names, unit);
      }
      if (
        (row.slot === "Tops" && (n === 739 || n === 5035 || ["Tops-Field", "Tops-Aloha", "Tops-Baby"].includes(row.id))) ||
        row.id === "Onepiece-a5920488d270de9b" ||
        row.id === "InnerTop-Initial_010"
      ) {
        // The stock sleeve seam folds through the chest as the arm drops.
        // Relax the sleeve seam and transfer some of the arm rotation
        // back into the torso. Work on copies, including at UV seams.
        const names = doc.skins[node("Body").skin].joints.map(
          (k) => doc.nodes[k].name,
        );
        pos = pos.slice();
        w = w.slice();
        const shortTee = ["Tops-Baby", "Tops-Initial_1001", "Tops-Initial_1003"].includes(row.id);
        easeSleeve(pos, w, j, names, unit, n === 5035, shortTee);
      }
      if (row.side) {
        const names = doc.skins[node("Body").skin].joints.map(k => doc.nodes[k].name);
        ({ pos, normal, uv, index, j, w } = fitSide({ pos, normal, uv, index, j, w }, row, part, names));
      }
    }
    mesh.primitives.push({
      ...(coils
        ? { extras: { mazatCoils: true } }
        : hair && p.build === "PS2"
          ? { extras: { mazatLock: true } }
          : {}),
      material,
      indices: accessor(
        index,
        "SCALAR",
        index.BYTES_PER_ELEMENT === 4 ? 5125 : 5123,
      ),
      attributes: {
        POSITION: accessor(pos, "VEC3"),
        NORMAL: accessor(normal, "VEC3"),
        TEXCOORD_0: accessor(uv, "VEC2"),
        JOINTS_0: accessor(j, "VEC4", 5123),
        WEIGHTS_0: accessor(w, "VEC4"),
      },
    });
  }
  const wig = doc.meshes[node("Hair").mesh],
    mat = wig.primitives[0].material;
  if (p.locks?.AllHair || p.locks?.Front || p.locks?.Back) wig.primitives = [];
  for (const row of rows)
    if (row.shape) await append(wig, mat, row.shape, true);
  // Choose the cut once for the garment so panels still meet at seams.
  let first = doc.materials.length;
  const garments = rows.filter((row) => row.parts).map((row) => {
    const layout = garmentLayout(p, row, first);
    first += layout.parts.length;
    return layout;
  });
  const tank = rig === "Rimor" && garments.find((r) => r.id === "InnerTop-003");
  if (tank) {
    tank.ribbed = await get("ribbed-tank.png").catch(() => null);
    // Keep the flat layer under jackets, but cut a loose shell for a standalone top.
    if (tank.ribbed && !p.wear.Tops && !p.wear.Onepiece && !p.wear.Outerwear)
      tank.shell = true;
  }
  const waist = [];
  let suitMaterial, collar;
  if (separates) {
    const body = doc.meshes[node("Body").mesh];
    body.primitives = body.primitives.filter(
      (q) => !/_CLOTH/.test(doc.materials[q.material].name),
    );
    const fabric = doc.materials.find((m) => m.name.includes("_CLOTH"));
    for (const row of garments)
      for (const [index, part] of row.parts.entries()) {
        const m = structuredClone(fabric);
        const fabricInfo = surfaces(row)[index];
        // A few pieces sold as skirts have independently meshed legs.
        // Treat the utility skirt's calf boots and thigh straps separately.
        if (skirtPanel(row) && (row.id !== "Bottoms-141" || index === 0)) {
          fabricInfo.skirt = true;
          if (part[rig].n === 1003) fabricInfo.bell = true;
          if (row.id === "Bottoms-008") fabricInfo.longPleats = true;
          if (/pleated/i.test(cutName(row)) || part[rig].n === 723)
            fabricInfo.flared = true;
        }
        if (
          (row.family ?? row.id) === "Bottoms-Preset_F" ||
          pencilShorts(row)
        )
          fabricInfo.cuffs = true;
        // The fitted sleeve can fold over at the armpit. Rendering the
        // inverted hull there inks an entire triangle across the sleeve.
        if (row.sleeveEase) fabricInfo.sleeveEase = row.sleeveEase;
        if (row.skipOutline || ["Tops-Initial_040", "Tops-Field", "Tops-OCP", "Tops-Uniform", "Tops-Rolled", "Tops-Shell", "Tops-Fleece", "Onepiece-Aviator"].includes(row.id) ||
            (row.slot === "Tops" && carrier(p.wear.InnerTop)))
          fabricInfo.skipOutline = true;
        m.name = clothes[row.slot] + " · " + fabricInfo.label + " _CLOTH";
        m.extras = { ...m.extras, mazatFabric: fabricInfo };
        m.doubleSided = true;
        m.alphaMode = "MASK";
        m.alphaCutoff = 0.45;
        m.pbrMetallicRoughness.baseColorFactor = [1, 1, 1, 1];
        m.extensions.VRMC_materials_mtoon.shadeMultiplyTexture.index =
          m.pbrMetallicRoughness.baseColorTexture.index;
        const i = doc.materials.push(m) - 1;
        maps.set(i, await fabricMap(part.map));
        if (
          fabricInfo.key === "InnerTop-Initial_010.0" &&
          !p.preserveFullBody &&
          !p.textures[fabricInfo.key] &&
          !p.textures[i]
        ) {
          // The opaque seamless suit uses the body atlas. Partition the
          // existing surface at the neck so it has no shell thickness or
          // independent sleeve weights, but retains its own fabric material.
          // A custom print can have cutouts, so keep its skin and shell.
          const skin = body.primitives.find((q) =>
            /_Body_\d+_SKIN/.test(doc.materials[q.material].name),
          );
          const tri = stream(model, skin.indices);
          const pos = stream(model, skin.attributes.POSITION);
          const neck = (rig === "Rimor" ? 1.17 : 1) * 1.3;
          const bare = [],
            covered = [];
          for (let k = 0; k < tri.length; k += 3) {
            const face = tri.subarray(k, k + 3);
            const group = face.every((j) => pos[3 * j + 1] > neck)
              ? bare
              : covered;
            group.push(...face);
          }
          const type = doc.accessors[skin.indices].componentType;
          const indices = (ids) =>
            accessor(new tri.constructor(ids), "SCALAR", type);
          // Level the shared ring on the packed copy. Leave the cached rig
          // intact for the next change of clothes.
          const rim = new Set(bare);
          collar = {
            position: skin.attributes.POSITION,
            vertices: [...new Set(covered.filter((j) => rim.has(j)))],
            height: neck + 0.006,
          };
          skin.indices = indices(bare);
          body.primitives.push({
            ...skin,
            indices: indices(covered),
            material: i,
          });
          suitMaterial = i;
          continue;
        }
        await append(body, i, part[rig], false, row);
        if (["Tops", "Bottoms", "AccessoryWaist"].includes(row.slot) && !signatureBelt(row.id))
          waist.push({
            primitive: body.primitives.at(-1),
            outer: row.slot === "Tops",
            belt: row.slot === "AccessoryWaist",
            file:
              part[rig].file +
              (p.wear.Outerwear === "Outerwear-Initial_010" ? "/cape" : "") +
              (carrier(p.wear.InnerTop) ? "/" + p.wear.InnerTop : "") +
              (carrier(p.wear.Outerwear) ? "/armor" : ""),
          });
      }
    if (tank?.shell) {
      const skin = body.primitives.find((q) =>
        /_Body_\d+_SKIN/.test(doc.materials[q.material].name),
      );
      const m = structuredClone(fabric);
      m.name = "Ribbed tank _CLOTH";
      m.extras = {
        mazatFabric: {
          key: "InnerTop-003.layer",
          slot: "InnerTop",
          label: "Ribbed tank",
        },
      };
      m.alphaMode = "MASK";
      m.alphaCutoff = 0.45;
      m.doubleSided = true;
      m.pbrMetallicRoughness.baseColorFactor = [1, 1, 1, 1];
      m.extensions.VRMC_materials_mtoon.shadeMultiplyTexture.index =
        m.pbrMetallicRoughness.baseColorTexture.index;
      const material = doc.materials.push(m) - 1;
      maps.set(material, tank.ribbed);
      const source = stream(model, skin.attributes.POSITION),
        tri = stream(model, skin.indices),
        ids = [],
        vertices = new Map();
      for (let i = 0; i < tri.length; i += 3) {
        const t = tri.subarray(i, i + 3);
        if (
          !t.some(
            (j) =>
              Math.abs(source[3 * j]) < 0.21 &&
              source[3 * j + 1] > 0.94 &&
              source[3 * j + 1] < 1.56,
          )
        )
          continue;
        for (const j of t) {
          if (!vertices.has(j)) vertices.set(j, vertices.size);
          ids.push(vertices.get(j));
        }
      }
      const attributes = {};
      for (const [name, id] of Object.entries(skin.attributes)) {
        const src = stream(model, id),
          a = doc.accessors[id],
          step = src.length / a.count;
        const out = new src.constructor(vertices.size * step);
        for (const [i, j] of vertices)
          out.set(src.subarray(step * i, step * i + step), step * j);
        if (name === "POSITION") {
          // Offset duplicate UV seam vertices identically, including the underarm.
          for (const [i, j] of vertices) {
            const ease =
              0.003 +
              0.012 *
                Math.max(0, Math.min(1, (1.3 - source[3 * i + 1]) / 0.26));
            const x = out[3 * j],
              y = out[3 * j + 1],
              z = out[3 * j + 2];
            const d = Math.max(0.07, Math.hypot(x, z));
            out[3 * j + 1] +=
              0.004 * Math.max(0, Math.min(1, (y - 1.4) / 0.06));
            out[3 * j] += (x * ease) / d;
            out[3 * j + 2] += (z * ease) / d;
            if (z > 0.04 && y > 1.05 && y < 1.39)
              out[3 * j + 2] += 0.012 * Math.exp(-(((y - 1.245) / 0.091) ** 2));
          }
        }
        if (name === "NORMAL") {
          const pos = stream(model, skin.attributes.POSITION);
          for (const [i, j] of vertices) {
            let y = pos[3 * i + 1];
            if (y > 1.06 && y < 1.39 && out[3 * j + 2] > 0.2) {
              out[3 * j + 1] *= 0.18;
              out[3 * j + 2] = Math.sqrt(
                Math.max(0, 1 - out[3 * j] ** 2 - out[3 * j + 1] ** 2),
              );
            }
          }
        }
        attributes[name] = accessor(out, a.type, a.componentType);
      }
      body.primitives.push({
        material,
        attributes,
        indices: accessor(new Uint16Array(ids), "SCALAR", 5123),
      });
      waist.push({
        primitive: body.primitives.at(-1),
        outer: true,
        file: "male-ribbed-tank",
      });
    }
  }
  if (adorn)
    accessories({
      doc,
      wig: wig.primitives,
      scalp,
      accessor,
      textures: maps,
      hatPrint: printHats.includes(p.hat) && p.patterns?.hat
        ? decode(await load(printFile("hat", p.patterns.hat))).data
        : p.hat === "patrol" ? decode(await load("patterns/hat/patrol.png")).data : null,
      capMark: ["patrol", "fieldcap"].includes(p.hat)
        ? decode(await load("patterns/hat/fawn.png")).data : null,
      p,
      rig,
      color,
    });
  // Ears and facial hair are also attached to Hair. Never serialize an
  // empty glTF mesh, or remove the node if it still carries an accessory.
  if (shaved && !wig.primitives.length) {
    const hair = node("Hair");
    const removed = hair.mesh;
    delete hair.mesh;
    delete hair.skin;
    doc.meshes.splice(removed, 1);
    for (const n of doc.nodes) if (n.mesh > removed) n.mesh--;
  }
  const cap = !shaved && color && catalog.find(
    (r) => r.id === (p.locks?.Base || defaultScalp) && r.cap,
  );
  return {
    packed: packAvatar(doc, chunks, size),
    maps,
    cap: cap && (await get(cap.cap)),
    garments,
    suitMaterial,
    collar,
    separates,
    waist,
  };
}
function pixels(png) {
  const im = decode(png);
  const data = im.palette ? convertIndexedToRgb(im) : im.data;
  return { ...im, data, channels: data.length / (im.width * im.height) };
}
export async function dress(
  png,
  rows,
  load,
  fabricMap,
  layerMap = (_, png) => png,
  customHarness = false,
  detail = false,
  toenails,
  suit = false,
  preserveFullBody = false,
  contact,
  paintSkin,
) {
  const src = pixels(png),
    { width, height } = src,
    data = new Uint8Array(width * height * 4);
  const apply = (a, mask = false, limit) => {
    const c = a.channels;
    for (let y = 0, i = 0; y < height; y++) {
      const row = Math.floor((y * a.height) / height) * a.width;
      for (let x = 0; x < width; x++, i += 4) {
        const j = (row + Math.floor((x * a.width) / width)) * c;
        if (mask) {
          if (a.data[j] < 128 && (!limit || limit((x + 0.5) / width, (y + 0.5) / height)))
            data[i + 3] = 0;
          continue;
        }
        if (limit && !limit((x + 0.5) / width, (y + 0.5) / height)) continue;
        const alpha = c === 4 ? a.data[j + 3] / 255 : 1;
        for (let k = 0; k < 3; k++)
          data[i + k] =
            data[i + k] * (1 - alpha) + a.data[j + (c < 3 ? 0 : k)] * alpha;
        data[i + 3] = 255;
      }
    }
  };
  apply(src);
  if (suit) return masked();
  paintSkin?.(data, width, height);
  polish(data, width, height, toenails);
  // Both fitted rigs share the same chest UV islands. Shade the skin before
  // underwear and coverage masks so fabric always covers this optional layer.
  const skinOpts =
    typeof detail === "object" && detail
      ? detail
      : detail
        ? { nipples: true, size: 135 }
        : null;
  if (skinOpts?.tanlines) {
    const isString = skinOpts.tanlines === "string";
    for (let y = Math.floor(0.22 * height); y < Math.ceil(0.64 * height); y++) {
      const v = (y + 0.5) / height;
      for (let x = Math.floor(0.24 * width); x < Math.ceil(0.76 * width); x++) {
        const u = (x + 0.5) / width;
        const du = Math.abs(u - 0.5);
        let mask = 0;
        // Top tanline (triangles or band)
        if (v >= 0.23 && v <= 0.305) {
          if (isString) {
            const c = Math.hypot(Math.abs(du - 0.05), v - 0.262);
            mask = Math.max(mask, Math.min(1, Math.max(0, (0.024 - c) * 140)));
          } else {
            const tri = 0.038 * Math.max(0, (v - 0.232) / 0.068);
            if (Math.abs(du - 0.05) <= tri) mask = 1;
            else if (v >= 0.29 && v <= 0.298) mask = 0.85;
          }
        }
        // Bottom tanline
        if (v >= 0.498 && v <= 0.632) {
          if (isString) {
            if (v <= 0.506) mask = 0.9;
            else if (v <= 0.556 && du <= 0.024 * (1 - (v - 0.506) / 0.05) + 0.004) mask = 1;
            else if (du <= 0.004) mask = 1;
          } else {
            if (du > 0.088 && v <= 0.508) mask = 0.9;
            else if (du <= 0.088 && v <= 0.632 - 0.124 * Math.min(1, Math.max(0, (du - 0.013) / 0.075))) mask = 1;
          }
        }
        if (mask > 0) {
          const i = (y * width + x) * 4;
          const lift = 0.13 * mask;
          data[i] = Math.min(255, Math.round(data[i] + (255 - data[i]) * lift));
          data[i + 1] = Math.min(255, Math.round(data[i + 1] + (255 - data[i + 1]) * lift * 1.05));
          data[i + 2] = Math.min(255, Math.round(data[i + 2] + (255 - data[i + 2]) * lift * 1.12));
        }
      }
    }
  }
  if (skinOpts?.blush > 0) {
    const strength = (skinOpts.blush / 100) * 0.22;
    const spots = [
      [0.45, 0.262, 0.036, 0.028],
      [0.55, 0.262, 0.036, 0.028],
      [0.37, 0.165, 0.05, 0.026],
      [0.63, 0.165, 0.05, 0.026],
      [0.38, 0.515, 0.048, 0.03],
      [0.62, 0.515, 0.048, 0.03],
    ];
    for (const [cu, cv, ru, rv] of spots) {
      const x0 = Math.max(0, Math.floor((cu - ru) * width));
      const x1 = Math.min(width, Math.ceil((cu + ru) * width));
      const y0 = Math.max(0, Math.floor((cv - rv) * height));
      const y1 = Math.min(height, Math.ceil((cv + rv) * height));
      for (let y = y0; y < y1; y++) {
        const dv = ((y + 0.5) / height - cv) / rv;
        for (let x = x0; x < x1; x++) {
          const du = ((x + 0.5) / width - cu) / ru;
          const d2 = du * du + dv * dv;
          if (d2 >= 1) continue;
          const w = (1 - d2) * (1 - d2) * strength;
          const i = (y * width + x) * 4;
          data[i] = Math.min(255, Math.round(data[i] * (1 + w * 0.18)));
          data[i + 1] = Math.round(data[i + 1] * (1 - w * 0.42));
          data[i + 2] = Math.round(data[i + 2] * (1 - w * 0.34));
        }
      }
    }
  }
  if (skinOpts?.freckles > 0) {
    const density = skinOpts.freckles / 100;
    const count = Math.round(420 * density);
    const dotR = Math.max(1.2, width * 0.00095);
    for (let n = 0; n < count; n++) {
      const h1 = Math.sin(n * 127.1 + 311.7) * 43758.5453;
      const h2 = Math.sin(n * 269.5 + 183.3) * 43758.5453;
      const h3 = Math.sin(n * 419.2 + 71.9) * 43758.5453;
      const u = 0.27 + (h1 - Math.floor(h1)) * 0.46;
      const v = 0.135 + (h2 - Math.floor(h2)) * 0.115;
      const strength = 0.14 + (h3 - Math.floor(h3)) * 0.18 * density;
      const cx = u * width, cy = v * height;
      const rad = dotR * (0.7 + (h3 - Math.floor(h3)) * 0.7);
      for (let y = Math.max(0, Math.floor(cy - rad - 1)); y <= Math.min(height - 1, Math.ceil(cy + rad + 1)); y++) {
        for (let x = Math.max(0, Math.floor(cx - rad - 1)); x <= Math.min(width - 1, Math.ceil(cx + rad + 1)); x++) {
          const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
          if (d >= rad) continue;
          const a = (1 - d / rad) * strength;
          const i = (y * width + x) * 4;
          data[i] = Math.round(data[i] * (1 - a * 0.22));
          data[i + 1] = Math.round(data[i + 1] * (1 - a * 0.44));
          data[i + 2] = Math.round(data[i + 2] * (1 - a * 0.52));
        }
      }
    }
  }
  if (skinOpts?.nipples) {
    const scale = (skinOpts.size ?? 135) / 100;
    const outerR = 0.0075 * scale;
    const innerR = 0.0027 * scale;
    const span = outerR + 0.003;
    const rgb = skinOpts.color
      ? skinOpts.color.match(/\w\w/g).map((s) => parseInt(s, 16))
      : null;
    for (const u of [0.45, 0.55]) {
      for (
        let y = Math.max(0, Math.floor((0.262 - span) * height));
        y < Math.min(height, Math.ceil((0.262 + span) * height));
        y++
      )
        for (
          let x = Math.max(0, Math.floor((u - span) * width));
          x < Math.min(width, Math.ceil((u + span) * width));
          x++
        ) {
          const r = Math.hypot(
            (x + 0.5) / width - u,
            (y + 0.5) / height - 0.262,
          );
          const coverage = Math.min(1, Math.max(0, (outerR - r) * width + 0.6));
          if (coverage <= 0) continue;
          const tip = Math.min(1, Math.max(0, (innerR - r) * width + 0.6));
          const amount = coverage * (0.58 + 0.42 * tip);
          const i = (y * width + x) * 4;
          if (rgb) {
            const mix = amount * 0.78;
            const dark = 1 - tip * 0.18;
            for (let k = 0; k < 3; k++)
              data[i + k] = Math.round(
                (data[i + k] * (1 - mix) + rgb[k] * mix) * dark,
              );
          } else {
            for (let k = 0; k < 3; k++)
              data[i + k] = Math.round(
                data[i + k] * (1 - amount * [0.18, 0.42, 0.34][k]),
              );
          }
        }
    }
  }
  for (const row of rows)
    for (const file of row.shell ? [] : row.layers)
      apply(
        pixels(
          layerMap(row.id + ".layer", row.ribbed ?? (await fabricMap(file))),
        ),
        false, sideMask(row.side),
      );
  if (rows.some((row) => row.lined)) {
    // The corset and belt panels are open at the front and back. Use the
    // library bustier and fitted shorts as an integral lining on both rigs.
    apply(pixels(await fabricMap("5217c25a1672cfe3.png")));
    for (let y = Math.floor(0.44 * height); y < 0.632 * height; y++) {
      for (let x = 0; x < width; x++) {
        const u = Math.abs(x / width - 0.5),
          v = y / height;
        const inside =
          u > 0.26 ? v >= 0.51 && v < 0.575 : v < 0.57 || u < 0.011;
        if (!inside) continue;
        const i = (y * width + x) * 4;
        data[i] = 40;
        data[i + 1] = 33;
        data[i + 2] = 36;
      }
    }
  }
  return masked();

  // The suit shares skin UVs and coverage, but has its own opaque base.
  async function masked() {
    if (preserveFullBody)
      return encode({ width, height, data, channels: 4 }, { zlib: { level: 1 } });
    // Limit the stock mask to measured contact. Other layers retain their
    // own coverage, including when two items share the same mask file.
    const masks = new Map();
    for (const row of rows) {
      // These sleeveless cuts inherited a long-sleeve cutout on the back
      // of the arm. Only the center island under the bodice needs a cut.
      const limit = exposedArms(row.id)
        ? (u, v) => u > 0.25 && u < 0.75 && (!contact || contact(u, v))
        : row.slot === "Tops" ? contact : sideMask(row.side);
      for (const file of row.mask) {
        const previous = masks.get(file);
        if (!masks.has(file) || !limit) masks.set(file, limit);
        else if (previous) masks.set(file, (u, v) => previous(u, v) || limit(u, v));
      }
    }
    for (const [file, limit] of masks)
      apply(pixels(await load("pieces/" + file)), true, limit);
    // The three harness variants ship with a completely white body mask.
    // Their leggings share the body UVs. Hide only the covered pelvis and leg
    // islands, leaving an inset at the waistband and ankle hems for movement.
    const denim = rows.some((row) => row.id === "Onepiece-a5920488d270de9b");
    if (
      (denim || rows.some((row) => /^Bottoms-14[023]$/.test(row.id))) &&
      !customHarness
    ) {
      for (
        let y = Math.ceil(0.424 * height);
        y < (denim ? 0.87 : 0.973) * height;
        y++
      ) {
        for (let x = 0; x < width; x++) {
          const leg = x < 0.24 * width || x >= 0.76 * width;
          // The narrow gusset sits between two foot islands.
          const pelvis =
            y < 0.569 * height ||
            (Math.abs(x / width - 0.5) < 0.011 && y < 0.632 * height);
          if (leg ? y >= 0.511 * height : pelvis)
            data[(y * width + x) * 4 + 3] = 0;
        }
      }
    }
    return encode({ width, height, data, channels: 4 }, { zlib: { level: 1 } });
  }
}

// Work in the common bind frame so the fitted result also travels with
// exports. The inner cut sits tight against the back and the side plates.
// Ease the surrounding jacket only in the occupied part of the torso.
function fitCarrier(source, row, wear, unit, antenna) {
  const inner = carrier(wear.InnerTop) && (wear.Tops || wear.Onepiece);
  const shell = row.id === wear.InnerTop;
  const cover = row.slot === "Tops" || row.slot === "Onepiece";
  const underArmor = carrier(wear.Outerwear) && cover;
  if (!underArmor && (!inner || (!shell && !cover))) return source;
  const fitted = lightCarrier(wear.Outerwear);
  const loaded = wear.InnerTop === "InnerTop-LoadedCarrier";
  const soft = wear.InnerTop === "InnerTop-SoftArmor";
  const open = ["Tops-Field", "Tops-Aloha", "Tops-153c3ae7055ec2e0"].includes(wear.Tops);
  const ease = soft ? 0.42 : 1;
  const out = source.slice();
  const ramp = (v, a, b) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const scale = 0.001 * unit;
  for (let i = 0; i < out.length; i += 3) {
    const x = source[i] / scale,
      a = Math.abs(x),
      y = source[i + 1] / scale,
      z = source[i + 2] / scale;
    if (underArmor) {
      // Ease loose shirts inward only beneath the plates and side band.
      // The free hem, neckline, and sleeve joints keep their original fit.
      const band = ramp(y, 894, 960) * ramp(y, 1120, 1060);
      const panel = ramp(y, 890, 945) * ramp(y, 1220, 1170) * ramp(a, 142, 82);
      const side = band * ramp(a, 192, 145);
      out[i] *= 1 - 0.075 * side;
      out[i + 2] *= 1 - 0.09 * Math.max(fitted ? panel * ramp(y, 1120, 1050) : panel, side);
      if (fitted) {
        // Only tuck the lower placket. Compressing the shoulder here
        // pushed the fabric through the skin under narrow straps.
        if (z > 0) out[i + 2] *= 1 - 0.10 * ramp(a, 99, 44) * ramp(y, 902, 939) * ramp(y, 1030, 980);
      }
      continue;
    }
    if (shell) {
      // Compress the soft panels under closed shirts. Keep the full
      // center panel visible in the opening of the field shirt and jacket.
      if (soft && !open) {
        out[i] *= 0.80;
        out[i + 1] -= 35 * scale * ramp(y, 1140, 1280);
        out[i + 2] *= (z > 0 ? 0.55 : 0.53) - 0.11 * ramp(a, 62, 116);
        continue;
      }
      if (soft) {
        // Leave the exposed center at its natural depth inside an open jacket.
        out[i] *= 1 - 0.16 * ramp(a, 66, 140);
        out[i + 1] -= 18 * scale * ramp(y, 1180, 1280);
        out[i + 2] *= z > 0 ? 1.045 - 0.23 * ramp(a, 54, 110) : 0.71;
        continue;
      }
      out[i] *= 1 - 0.21 * ramp(a, 80, 162);
      out[i + 1] -= 20 * scale * ramp(y, 1180, 1280);
      // Stow the projecting tip of the antenna inside the jacket.
      if (antenna && i >= 3 * antenna[0] && i < 3 * antenna[1])
        out[i + 1] = scale * (1148 + 0.16 * (y - 1148));
      out[i + 2] *= z > 0 ? 0.93 - 0.18 * ramp(a, 70, 121) : 0.67;
      continue;
    }
    if (y < 730 || a > 230) continue;
    const trunk = ramp(y, 730, 972) * ramp(a, 214, 100);
    const belt = trunk * ramp(y, 1260, 1090);
    const chest = trunk * ramp(y, 1290, 1180);
    const front = ramp(z, 0, 69);
    const rear = ramp(-z, 5, 65);
    const strap =
      trunk * ramp(a, 30, 72) * ramp(a, 164, 118) * ramp(y, 1160, 1270);
    out[i] += ease * scale * Math.sign(x) * ramp(a, 0, 115) * (28 * belt + 10 * chest);
    out[i + 1] += ease * scale * 26 * strap;
    out[i + 2] +=
      ease * scale *
      (front * (chest * 45 + belt * (loaded ? 50 : 9) + 35 * strap) -
        rear * (chest * 37 + strap * 28));
  }
  return out;
}

// The stock poncho has a discontinuity from thumb to thigh across a
// single face. Bind its continuous UV rings to chest, hips and upper arms.
function drapePoncho(pos, normal, uv, weights, joints, names, unit) {
  const hips = names.indexOf("J_Bip_C_Hips"),
    chest = names.indexOf("J_Bip_C_UpperChest"),
    left = names.indexOf("J_Bip_L_UpperArm"),
    right = names.indexOf("J_Bip_R_UpperArm");
  if (Math.min(hips, chest, left, right) < 0) return;
  const ramp = (t) => {
    const f = Math.min(1, Math.max(0, t));
    return f * f * (3 - 2 * f);
  };
  for (let i = 0; i < pos.length / 3; i++) {
    const u = uv[2 * i],
      v = uv[2 * i + 1];
    if (v < 0.39) continue;
    const side = u > 0.5 ? 1 : -1;
    const a = Math.min(1, Math.abs(u - 0.5) / 0.482) * Math.PI;
    const amount = ramp((v - 0.39) / 0.24);
    const drop = (v - 0.47) / 0.5;
    const arm = ramp((Math.sin(a) - 0.39) / 0.61);
    const hip = (1 - arm) * ramp((v - 0.61) / 0.36);
    joints.set([chest, hips, side > 0 ? left : right, 0], 4 * i);
    weights.set([1 - arm - hip, hip, arm, 0], 4 * i);
    // Invert the blended shoulder rotation so each ring falls on a
    // smooth ellipse in the relaxed pose, with clearance over the cuffs.
    const angle = unit > 1 ? 1.16 : 1.32;
    const c = 1 - arm * (1 - Math.cos(angle)),
      s = arm * Math.sin(angle);
    // Gather the loose front/back around the waist, preserving room
    // at the arm openings. Let the vertical folds deepen toward the hem.
    const free = 1 - ramp((Math.sin(a) - 0.58) / 0.4);
    const waist = ramp((drop - 0.22) / 0.34) * (1 - ramp((drop - 0.64) / 0.39));
    const fold = 0.012 * Math.sin(10 * a + side * 0.4) * ramp(drop) * free;
    const x = (0.209 + 0.093 * drop - free * waist * 0.04 + fold) * Math.sin(a) - 0.11;
    const y = 1.224 - 0.395 * drop - 1.232;
    const r = c * c + s * s;
    const point = [
      side * (0.11 + (c * x - s * y) / r),
      1.232 + (s * x + c * y) / r,
      (0.158 + 0.028 * drop - free * waist * 0.031 + fold) * Math.cos(a) + 0.006,
    ];
    // Use the inverse-transpose normal of the same drape. The original
    // sleeve normals point across the new folds and leave dark triangles.
    const nx = Math.sin(a) * 0.69 - 0.44 * Math.cos(a) * Math.cos(10 * a + side * 0.4) * ramp(drop) * free,
      ny = 0.16;
    const n = [side * (c * nx - s * ny), s * nx + c * ny, Math.cos(a)];
    for (let k = 0; k < 3; k++) {
      const j = 3 * i + k;
      pos[j] += amount * (point[k] * unit - pos[j]);
      normal[j] += amount * (n[k] - normal[j]);
    }
    const j = 3 * i;
    const length = Math.hypot(normal[j], normal[j + 1], normal[j + 2]);
    if (length) for (let k = j; k < j + 3; k++) normal[k] /= length;
  }
}

function easeSleeve(pos, weights, joints, names, unit, fitted, shortTee) {
  for (let i = 0; i < pos.length / 3; i++) {
    const x = Math.abs(pos[3 * i]) / unit,
      y = pos[3 * i + 1] / unit,
      z = pos[3 * i + 2] / unit;
    if (x < 0.065 || x > 0.275 || y < 1.01 || y > 1.31) continue;
    // A lowered arm compresses both faces of a close-cut sleeve into
    // the torso. Add clearance on either side of the fold in bind space.
    if (shortTee) {
      const along = fitted ? (x - 0.17) / 0.064 : (x - 0.148) / 0.055;
      const seam = Math.exp(-(along ** 2) - ((y - 1.175) / 0.061) ** 2);
      const clearance = 0.014 +
        (fitted ? 0.009 * Math.min(1, Math.max(0, z / 0.018)) : 0);
      if (fitted) pos[3 * i + 1] -= unit * seam * 0.005;
      pos[3 * i + 2] += unit * clearance * seam * Math.tanh((z + 0.018) / 0.026);
    }
    if (z < 0) continue;
    const ease = Math.exp(
      -(((x - (fitted ? 0.131 : 0.166)) / 0.052) ** 2) -
        ((y - (fitted ? 1.165 : 1.158)) / 0.061) ** 2 -
        ((z - 0.05) / 0.065) ** 2,
    );
    const start = i * 4;
    let chest = -1,
      arm = -1;
    for (let k = start; k < start + 4; k++) {
      const name = names[joints[k]];
      if (name.endsWith("_UpperChest")) chest = k;
      if (name.endsWith("_UpperArm")) arm = k;
    }
    if (chest < 0 || arm < 0) continue;
    const transfer = weights[arm] * ease * (fitted ? 0.87 : 0.8);
    weights[arm] -= transfer;
    weights[chest] += transfer;
    if (!fitted) pos[3 * i] -= Math.sign(pos[3 * i]) * 0.014 * unit * ease;
  }
}

// Only the original, painted plum skirt used two leg panels.
function pencilShorts(row) {
  return row.id === "Bottoms-131" && row.originalLayout;
}
function skirtPanel(row) {
  return (
    row.slot === "Bottoms" &&
    /skirt/i.test(cutName(row)) &&
    !pencilShorts(row)
  );
}
// Target the visible edge, including tops cropped on their texture atlas.
// [hem height, blend above, width reduction, depth reduction, front pivot]
// in bind space, with a second profile where the broader rig needs more ease.
const hemFits = new Map([
  ["Tops-115126bfcfd4b272", [[1.05, 0.055, 0.14, 0.17, 0.103], [1.05, 0.11, 0.105, 0.15, 0.067]]],
  ["Tops-029", [[0.969, 0.096, 0.127, 0.13, 0.115], [0.969, 0.1, 0.094, 0.095, 0.09]]],
  ["Tops-152", [[1.006, 0.108, 0.094, 0.19, 0.088], [1.006, 0.07, 0.073, 0.15, 0.081]]],
  ["Tops-148", [[0.953, 0.133, 0.08, 0.125, 0.06], [0.95, 0.14, 0.09, 0.09, 0.12]]],
  ["Tops-Football", [[0.882, 0.146, 0.123, 0.093, 0.029]]],
  ["Tops-Polo", [[0.902, 0.115, 0.06, 0.075, 0.135]]],
]);

function fitHem(pos, normal, unit, [base, broad = base], keepFront) {
  const [edge, rise, width, depth, center] = unit === 1 ? base : broad;
  const pivot = center * unit;
  const start = edge - 0.09;
  for (let i = 0; i < pos.length; i += 3) {
    const y = pos[i + 1] / unit;
    if (y >= edge + rise || y <= start) continue;
    const rising = y < edge;
    const t = rising ? (y - start) / 0.09 : (edge + rise - y) / rise;
    // Leave the racing suit's front panel clear of the thigh in a deep bend.
    const u = keepFront ? Math.max(0, Math.min(1, (0.09 - pos[i + 2] / unit) / 0.09)) : 1;
    const side = u * u * (3 - 2 * u);
    const vertical = t * t * (3 - 2 * t);
    const taper = vertical * side;
    const slope = side * 6 * t * (1 - t) / ((rising ? 0.09 : -rise) * unit);
    const forward = -vertical * 6 * u * (1 - u) / (0.09 * unit);
    const sx = 1 - width * taper, sz = 1 - depth * taper;
    const x = pos[i], z = pos[i + 2] - pivot;
    pos[i] = x * sx;
    pos[i + 2] = pivot + z * sz;

    // Inverse transpose of the taper keeps the original smooth shading.
    const nx = normal[i] / sx;
    const nz = (normal[i + 2] + nx * x * width * forward) / (sz - z * depth * forward);
    const ny = normal[i + 1] + slope * (width * x * nx + depth * z * nz);
    const length = Math.hypot(nx, ny, nz) || 1;
    normal[i] = nx / length;
    normal[i + 1] = ny / length;
    normal[i + 2] = nz / length;
  }
}

// These sleeves are cut for the slimmer forearms of Anime. For the
// original rig (also used by Chibi and PS2), recenter each sleeve along
// the forearm before reshaping the whole character. Leave the skin intact.
const sleevePanels = new Map([
  ["Tops-009", 0], // Hoodie
  ["Tops-030", 0], // Cardigan
  ["Tops-128", 1], // Bow blouse
  ["Tops-135", 3], // Tie sweater
]);

function fitForearm(source, id, unit) {
  const broad = unit > 1;
  const elbow = broad ? 0.415 : 0.327;
  const length = broad ? 0.25 : 0.201;
  const centerY = broad ? 1.428 : 1.232;
  const centerZ = broad ? -0.029 : -0.025;
  const blend = (v) => {
    const s = Math.min(1, Math.max(0, v));
    return s * s * (3 - 2 * s);
  };
  const p = source.slice();
  for (let i = 0; i < p.length; i += 3) {
    const f = (Math.abs(p[i]) - elbow) / length;
    if (f <= -0.14) continue;
    const y = p[i + 1] - centerY, z = p[i + 2] - centerZ;
    const t = blend((f + 0.14) / 0.44);
    const cuff = blend((f - 0.56) / 0.36);
    if (id === "Tops-009") {
      p[i + 1] += t * (0.008 - 0.002 * cuff);
      p[i + 2] += t * (0.005 + 0.001 * cuff);
    } else if (id === "Tops-128") {
      if (broad) p[i] -= Math.sign(p[i]) * 0.012 * cuff;
      p[i + 1] += t * (0.001 + y * 0.052);
      p[i + 2] += t * (-0.005 + z * 0.052);
    } else if (id === "Tops-135") {
      // The knit ribbing used to run onto the widening base of the thumb.
      p[i] -= Math.sign(p[i]) * (broad ? 0.018 : 0.006) * cuff;
      const ease = t * (1 - cuff);
      p[i + 1] += ease * (0.002 + y * 0.081);
      p[i + 2] += ease * (0.001 + z * 0.081);
    } else if (id === "Tops-030") {
      p[i] -= Math.sign(p[i]) * (broad ? 0.014 : 0.012) * cuff;
      p[i + 2] -= cuff * 0.008;
    }
  }
  return p;
}

// Fit in the common T-pose, before measuring the shirt's clearance. Source
// arrays point into the reusable library cache. Only change private copies.
function fitCut(source, row, unit, underCape) {
  const sleeve = underCape && (row.slot === "Tops" || row.slot === "Onepiece");
  const skirt = skirtPanel(row);
  const shorts =
    row.slot === "Bottoms" &&
    (/short|cutoff/i.test(cutName(row)) || pencilShorts(row));
  const belt = row.id === "Bottoms-d273f9f381ebe19d",
    poncho = row.id === "Outerwear-Initial_010";
  // Round the crown over the hair cap without moving the collar seam.
  if (row.id === "Outerwear-Initial_013" || row.id === "Outerwear-Initial_014") {
    const pos = source.slice();
    for (let i = 0; i < pos.length; i += 3) {
      const t = Math.max(0, Math.min(1, (pos[i + 1] / unit - 1.31) / 0.125));
      const lift = t * t * (3 - 2 * t);
      pos[i] *= 1 + (unit > 1 ? 0.1 : 0.045) * lift;
      pos[i + 1] += unit * 0.009 * lift;
      pos[i + 2] += (pos[i + 2] + unit * 0.032) * (pos[i + 2] < 0 ? 0.14 : 0.04) * lift;
    }
    return pos;
  }
  // Lift narrow straps clear of the shirt without inflating the waist.
  if (lightCarrier(row.id) || row.id === "InnerTop-SoftArmor" || row.id === "Outerwear-Initial_015") {
    const pos = source.slice();
    const scarf = row.id === "Outerwear-Initial_015";
    const rise = row.id === "InnerTop-SoftArmor" ? 0.011 : row.id === "Outerwear-Police" ? 0 : 0.005;
    for (let i = 0; i < pos.length; i += 3) {
      const y = pos[i + 1] / unit;
      const t = Math.max(0, Math.min(1, (y - 1.13) / 0.12));
      pos[i + 1] += unit * (scarf ? 0.015 : rise * t);
      pos[i + 2] *= scarf ? 1.14 : 1 + 0.08 * t;
    }
    return pos;
  }
  const hoodie = unit === 1 && row.id === "Tops-Initial_050";
  if (!skirt && !shorts && !poncho && !belt && !sleeve && !hoodie) return source;
  const pos = source.slice();
  const fall = (y, c, w) => Math.exp(-(((y - c) / w) ** 2));
  for (let i = 0; i < pos.length; i += 3) {
    let [x, y, z] = [pos[i] / unit, pos[i + 1] / unit, pos[i + 2] / unit];
    if (hoodie && y < 0.88) {
      // Straighten the flared stock cut while keeping the ribbed band.
      const drop = Math.max(0, 0.873 - y);
      x /= 1 + 18 * drop * drop;
      if (z < 0) z /= 1 + 18 * drop * drop;
    }
    if (hoodie && !sleeve) {
      pos[i] = x * unit;
      pos[i + 2] = z * unit;
      continue;
    }
    if (sleeve) {
      const arm =
        Math.min(1, Math.max(0, (Math.abs(x) - 0.114) / 0.075)) *
        Math.min(1, Math.max(0, (0.508 - Math.abs(x)) / 0.09)) *
        fall(y, 1.226, 0.177);
      z -= (z + 0.022) * arm * 0.46;
      y -= (y - 1.22) * arm * 0.46;
      x *= 1 - 0.047 * arm;
    } else if (poncho) {
      const torso = fall(y, 1.1, 0.226);
      z *= 1 + 0.135 * torso;
      y +=
        0.012 * fall(y, 1.256, 0.08) +
        0.012 * fall(y, 1.266, 0.055) * fall(Math.abs(x), 0.237, 0.121);
      x *= 1 + 0.034 * torso;
    } else if (belt) {
      x *= 1.075;
      z *= 1.18;
      y += 0.037;
    } else {
      const volume = fall(y, 0.804, 0.103);
      const front = Math.tanh(z / 0.045);
      if (row.id === "Bottoms-141" && y < 0.53) continue;
      if (skirt) {
        z +=
          front *
          (volume * (0.013 + 0.018 * fall(x, 0, 0.077)) +
            0.014 * fall(y, 0.63, 0.12));
        x *= 1 + 0.044 * volume;
      } else {
        const center = Math.sign(x) * 0.08;
        x +=
          (x - center) *
          (0.077 * volume +
            (pencilShorts(row) ? 0.13 * fall(y, 0.62, 0.1) : 0)) *
          Math.min(1, Math.abs(x) / 0.028);
        z +=
          front *
          (volume * 0.012 +
            (pencilShorts(row) ? 0.014 * fall(y, 0.62, 0.13) : 0));
      }
    }
    pos[i] = x * unit;
    pos[i + 1] = y * unit;
    pos[i + 2] = z * unit;
  }
  return pos;
}
