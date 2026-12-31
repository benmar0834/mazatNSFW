import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { decode } from "fast-png";
import { readAvatar } from "../src/avatar.js";
import { detailedStarter } from "../src/catalog.js";
import { compose, imageAt } from "../src/compose.js";
import { stream } from "../src/fit.js";
import { selectPiece, undress, applyWardrobePreset } from "../src/pieces.js";
import { fitSide } from "../src/side-fit.js";
import { canSeparate, setWornSide, traitSides, wornSide } from "../src/sides.js";
import { fitFaceGear, neckWrap, traits, validateTraits } from "../src/traits.js";
import { wardrobeCatalog } from "../src/wardrobe.js";
import { availableOptions } from "./create.mjs";
import { findAssets } from "./find.mjs";

const library = name => readFileSync(new URL("../public/library/" + name, import.meta.url));
const load = async name => new Uint8Array(library(name));
const lib = JSON.parse(library("index.json"));
const catalog = wardrobeCatalog(JSON.parse(library("pieces/index.json")));
const exported = async p => readAvatar(await compose(p, lib, load));

test("accessory searches provide usable fields and only eligible pieces offer sides", async () => {
  const { results } = await findAssets({
    terms: ["hair clip", "ear cuffs", "chronograph watch", "fox charm", "studio headphones"],
  });
  const [pins, cuffs, watch, fox, phones] = results.map(r => r.choices[0]);
  assert.equal(pins.set.headpiece, "crossedPins");
  assert.equal(cuffs.set.earrings, "cuff");
  assert.equal(watch.set.wear.AccessoryArm, "AccessoryArm-Orbit");
  assert.equal(watch.defaultSide, "left");
  assert.equal(fox.set.wear.AccessoryCharm, "AccessoryCharm-Fox");
  assert.equal(phones.set.headpiece, "headphones");
  assert.deepEqual([pins, cuffs, watch, fox, phones].map(x => x.sideKey),
    ["headpiece", "earrings", "AccessoryArm", "AccessoryCharm", undefined]);
  const options = await availableOptions(["sides", "pairs", "headpiece", "headpieceFit"]);
  assert.ok(options.sides.headpiece.includes("crossedPins"));
  assert.ok(options.headpieceFit.position.includes("low"));
  assert.ok(canSeparate("Socks", "Socks-004"));
  assert.ok(!canSeparate("Socks", "Socks-001"));
});

test("common accessory phrases resolve under the same categories shown in Clothes", async () => {
  for (const [slot, term, label] of [
    ["Hair accessories", "hair clips", "Crossed enamel pins"],
    ["Belts", "tied jacket", "Tied track jacket"],
    ["Belts", "fox charm", "Fox charm"],
    ["Arms", "armband", "Armband"],
    ["Outerwear", "Side armor", "Side armor panels"],
    ["Neck", "scarf", "Shemagh scarf"],
    ["Hats", "beanie", "Cuffed beanie"],
    ["Hats", "dual", "Dual-tube night vision"],
    ["Face Gear", "gas mask", "Gas mask"],
    ["Arms", "wristwatch", "Chronograph watch"],
    ["Charms", "star charm", "Star keychain"],
    ["Earrings", "stud earrings", "Gold studs"],
  ]) {
    const { results: [result] } = await findAssets({ terms: [term], slot });
    assert.equal(result.choices[0]?.label, label);
  }
});

test("every named trait resolves in its editor tab with its own field, ID and preview", async () => {
  const tab = { headpiece:"Hair Accessories", earrings:"Earrings", eyewear:"Face Gear",
    hat:"Hats", optics:"Hats", comms:"Hats", ears:"Ears", facialHair:"Facial hair", facePaint:"Face paint" };
  for (const [kind, variants] of Object.entries(traits)) {
    for (const [id, name] of Object.entries(variants)) {
      const slot = kind === "covering" ? (neckWrap({ covering:id }) ? "Neck" : "Face Gear") : tab[kind];
      assert(slot, kind);
      const { results: [{ choices: [item] }] } = await findAssets({ terms:[name], slot });
      assert.deepEqual(item?.set, { [kind]:id }, slot + " / " + name);
      assert(library(item.preview).length);
    }
  }
  for (const [slot, name] of [["Face Gear","Shemagh scarf"], ["Neck","Gas mask"], ["Charms","Duty belt"]])
    assert.equal((await findAssets({slot, terms:[name]})).results[0].total, 0);
  const { results: [watch] } = await findAssets({terms:["watch"]});
  assert.equal(watch.choices[0].set.wear.AccessoryArm, "AccessoryArm-Orbit");
});

test("side validation excludes joined garments, duplicate or incompatible items and invalid fits", () => {
  for (const fields of [
    { sides: { earrings: "left" } },
    { earrings: "cuff", sides: { earrings: "far" } },
    { earrings: "cuff", pairs: { earrings: "cuff" } },
    { earrings: "cuff", pairs: { earrings: "ribbonBow" } },
    { earrings: "cuff", pairs: { earrings: "hoop" }, sides: { earrings: "both" } },
    { wear: { Socks: "Socks-001" }, sides: { Socks: "left" } },
    { wear: { Socks: "Socks-004" }, pairs: { Socks: "AccessoryArm-Tempo" } },
    { headpiece: "headphones", headpieceFit: { position: "low" } },
    { headpiece: "sunwing", headpieceFit: { scale: 121 } },
    { headpiece: "sunwing", headpiecePairFit: { scale: 90 } },
    { headpiece: "sunwing", headpieceColors: { primary: "123" } },
    { headpiece: "headphones", wear: { AccessoryNeck: "AccessoryNeck-Bass" } },
  ]) assert.throws(() => validateTraits(fields), /Invalid|Cannot|Overlapping/);
});

test("switching sides preserves a pair's dyes and fit, switching to both or a hat clears obsolete settings", () => {
  const p = {
    headpiece: "sunwing", pairs: { headpiece: "ribbonBow", earrings: "hoop" },
    headpieceFit: { scale: 97 }, headpiecePairFit: { position: "high" },
    headpiecePairColors: { primary: "#ffa055" }, earrings: "cuff",
  };
  assert.equal(wornSide(p, "headpiece"), "left");
  setWornSide(p, "headpiece", "right");
  const [first, second] = traitSides(p, "headpiece");
  assert.equal(first.side, "right");
  assert.equal(second.side, "left");
  assert.equal(second.fit.position, "high");
  assert.equal(second.colors.primary, "#ffa055");
  const both = structuredClone(p);
  setWornSide(both, "headpiece", "both");
  assert.equal(traitSides(both, "headpiece").length, 1);
  assert.equal(both.headpiecePairColors, undefined);
  assert.equal(both.headpiecePairFit, undefined);
  assert.equal(both.headpieceFit.scale, 97);
  p.hat = "cap";
  fitFaceGear(p, "hat");
  assert.deepEqual(p, { earrings: "cuff", pairs: { earrings: "hoop" }, hat: "cap" });
});

test("changing a paired sleeve retains custom fabrics on the other side, including legacy indices", () => {
  const p = {
    wear: { AccessoryArm: "AccessoryArm-Tempo" }, outfit: "none",
    tints: { "AccessoryArm-Tempo.0.primary": "#664411" }, textures: {},
  };
  const pick = (id, options) => selectPiece(p, "AccessoryArm", id, catalog, options);
  pick("AccessoryArm-Orbit", { other: true });
  assert.equal(wornSide(p, "AccessoryArm"), "left");
  p.tints["AccessoryArm-Orbit.0.secondary"] = "#dd9911";
  p.textures["AccessoryArm-Orbit.0"] = "watch";
  p.textures[24] = "legacy";
  pick("AccessoryArm-Velocity", { side: "right" });
  assert.deepEqual(p.tints, { "AccessoryArm-Orbit.0.secondary": "#dd9911" });
  assert.deepEqual(p.textures, { "AccessoryArm-Orbit.0": "watch", 24: "legacy" });
  assert.equal(wornSide(p, "AccessoryArm"), "right");
  pick("AccessoryArm-Velocity", { side: "both" });
  assert.deepEqual(p.textures, {});
  assert.deepEqual(p.tints, {});
  assert.ok(!p.pairs && !p.sides);
});

test("mirroring an original single-sided piece preserves UVs, reflects normals, swaps joints and remaps rigid ranges", () => {
  const mesh = {
    pos: Float32Array.of(1,0,0, 1,1,0, 1,0,1),
    normal: Float32Array.of(1,0,0, 1,0,0, 1,0,0),
    index: Uint16Array.of(0,1,2), uv: Float32Array.of(0,0, 1,0, 1,1),
    j: Uint16Array.of(1,0,0,0, 1,0,0,0, 1,0,0,0),
    w: Float32Array.of(1,0,0,0, 1,0,0,0, 1,0,0,0),
  };
  const row = { id: "AccessoryBand-Band" };
  const part = { mounts: [[0, 3]] };
  const names = ["Spine", "J_Bip_L_UpperArm", "J_Bip_R_UpperArm"];
  assert.equal(wornSide({ wear: { AccessoryBand: row.id } }, "AccessoryBand"), "left");
  assert.equal(fitSide(mesh, row, part, names), mesh);
  const both = fitSide(mesh, { ...row, side: "both" }, part, names);
  assert.deepEqual([...both.index], [0,1,2, 3,5,4]);
  assert.equal(both.pos[9], -1);
  assert.equal(both.normal[9], -1);
  assert.equal(both.j[12], 2);
  assert.deepEqual(both.uv.subarray(6), mesh.uv);
  assert.deepEqual(both.w.subarray(12), mesh.w);
  assert.deepEqual(part.mounts, [[0,3], [3,6]]);
});

test("a saved mixed look has its own geometry on the correct side in the exported VRM", async () => {
  const p = detailedStarter("Rimor");
  Object.assign(p.wear, { AccessoryArm: "AccessoryArm-Orbit", AccessoryCharm: "AccessoryCharm-Fox" });
  Object.assign(p, {
    headpiece: "crossedPins", earrings: "cuff",
    pairs: { headpiece: "orbitClip", earrings: "tassel", AccessoryArm: "AccessoryArm-Velocity" },
    headpiecePairFit: { position: "high", scale: 109 },
    sides: { earrings: "right", AccessoryArm: "right", AccessoryCharm: "left" },
  });
  const model = await exported(JSON.parse(JSON.stringify(p)));
  const { doc } = model;
  const all = doc.meshes.flatMap(m => m.primitives);
  for (const [key, sign] of [
    ["Mazat · Crossed enamel pins", 1], ["Mazat · Orbit barrette", -1],
    ["Mazat · Double ear cuffs", -1], ["Mazat · Silk tassel earrings", 1],
    ["AccessoryArm-Orbit.0", -1], ["AccessoryArm-Velocity.0", 1], ["AccessoryCharm-Fox.0", 1],
  ]) {
    const i = doc.materials.findIndex(m => m.name === key || m.extras?.mazatFabric?.key === key);
    const prim = all.find(q => q.material === i);
    assert.ok(prim, key);
    const pos = stream(model, prim.attributes.POSITION);
    const index = stream(model, prim.indices);
    assert.ok(index.length && pos.every(Number.isFinite), key);
    assert.ok(index.every(v => pos[v * 3] * sign > 0), key + " crosses the midline");
  }
});

test("stockings and glove coverage bake only onto the selected half of the skin atlas", async () => {
  const p = detailedStarter("Yvette-Proto");
  async function skin(side) {
    if (side) {
      p.wear.AccessoryArm = "AccessoryArm-Combat";
      p.wear.Socks = "Socks-004";
      p.sides = { AccessoryArm: side, Socks: side };
    }
    const model = await exported(p);
    const material = model.doc.materials.findIndex(m => /_Body_\d+_SKIN/.test(m.name));
    const { data, width, height } = decode(imageAt(model, material));
    return { rgba: Buffer.from(data), width, height };
  }
  const base = await skin();
  const both = await skin("both");
  assert.ok(!both.rgba.equals(base.rgba));
  for (const side of ["left", "right"]) {
    const { rgba, width, height } = await skin(side);
    assert.ok(!rgba.equals(base.rgba));
    for (let i = 0; i < height * 2; i++) {
      const covered = i % 2 === (side === "left" ? 1 : 0);
      const expected = covered ? both : base;
      const start = i * width * 2, end = start + width * 2;
      assert.ok(rgba.subarray(start, end).equals(expected.rgba.subarray(start, end)), side + " row " + (i >> 1));
    }
  }
});

test("undress removes all worn clothes and garment overrides while keeping head accessories", async () => {
  const p = detailedStarter("Astrid");
  p.wear.AccessoryArm = "AccessoryArm-Combat";
  p.sides = { AccessoryArm: "left", earrings: "left" };
  p.pairs = { earrings: "stud" };
  p.earrings = "cuff";
  p.hat = "boonie";
  p.patterns = { "Tops-028": "woodland", hat: "woodland" };
  p.textureLayouts = { "Tops-028": 2 };
  p.tints["Tops-028.0"] = "#914659";
  p.tints["1"] = "#ffffff";
  undress(p);
  assert.deepEqual(p.wear, {});
  assert.equal(p.outfit, "none");
  assert.equal(p.nipples, true);
  assert.deepEqual(p.sides, { earrings: "left" });
  assert.deepEqual(p.pairs, { earrings: "stud" });
  assert.deepEqual(p.patterns, { hat: "woodland" });
  assert.equal(p.textureLayouts, undefined);
  assert.deepEqual(p.tints, { "1": "#ffffff" });
  const model = await exported(p);
  assert.ok(model.doc.materials.some(m => /_Body_\d+_SKIN/.test(m.name)));

  p.nippleSize = 180;
  p.nippleColor = "#cf7478";
  p.bodyBlush = 40;
  p.bodyFreckles = 35;
  p.tanlines = "bikini";
  const detailedSkin = await exported(p);
  assert.ok(detailedSkin.doc.materials.some(m => /_Body_\d+_SKIN/.test(m.name)));

  applyWardrobePreset(p, "bikini", catalog, "Female");
  assert.equal(p.wear.InnerTop, "InnerTop-Bikini");
  assert.equal(p.wear.InnerBottom, "InnerBottom-Bikini");
  assert.equal(p.tints["InnerTop-Bikini.layer"], "#ff5ea8");

  applyWardrobePreset(p, "underwear", catalog, "Male");
  assert.equal(p.wear.InnerTop, "InnerTop-Sport");
  assert.equal(p.wear.InnerBottom, "InnerBottom-Sport");
});
