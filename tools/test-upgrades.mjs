import { libraryUrl } from "../src/library-url.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
import { decode, encode } from "fast-png";
import { animeSettings } from "../src/integration/loader.mjs";
import recorded from "./compatibility.json" with { type: "json" };
import saved from "./projects-v1.json" with { type: "json" };
import { readAvatar } from "../src/avatar.js";
import { compose, imageAt } from "../src/compose.js";
import { wardrobeCatalog, normalizeOutfit, fits } from "../src/wardrobe.js";
import { bald, normalizeHair, hairStyle } from "../src/hair.js";
import { clothes, styles, selectPiece } from "../src/pieces.js";
import { setPrint } from "../src/patterns.js";
import { detailedStarter } from "../src/catalog.js";
import { traits } from "../src/traits.js";
import { presets, shadingFor, ranges } from "../src/shading.js";
import { templates, fromTemplate } from "../src/templates.js";
import { buildLocks } from "../src/strands.js";
import { listPieces, pieceArgs, labelFor } from "./pieces.mjs";
import { findArgs, findAssets } from "./find.mjs";
import { availableOptions, renderCharacter } from "./create.mjs";
import tags from "../src/asset-tags.json" with { type: "json" };

const load = (file) => new Uint8Array(readFileSync("public/library/" + file));
const json = (file) => JSON.parse(new TextDecoder().decode(load(file)));
const lib = json("index.json");
const rows = wardrobeCatalog(json("pieces/index.json"));
const pieces = new Map(rows.map(r => [r.id, r]));
const record = " is new. Review it and run npm run compatibility:record.";

test("source downloads preserve item IDs, archive references and raw resource links", () => {
  const ids = new Set();
  for (const { id, file, source, sha256 } of lib.items) {
    assert(!ids.has(id), id);
    ids.add(id);
    assert.equal(source, id + ".mazatitem");
    assert.equal(file, "items/" + source);
    const bytes = load(file);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), sha256, file);
    const contents = unzipSync(bytes);
    const meta = JSON.parse(new TextDecoder().decode(contents["v1customitem/meta.json"]));
    const group = contents["v1customitem/transferablegroups/" + meta.rootTransferableGroupId];
    assert(group && Buffer.from(group).includes(meta.rootTransferableGroupResourceName), file);
    assert(contents["thumbnails/thumbnail.png"]?.length, file);
  }
  for (const { category, source, file } of json("stock/index.json")) {
    if (category !== "transferable" && category !== "transferablegroup") continue;
    assert(source.startsWith("stock/asset/"), file);
    assert(readFileSync("public/library/" + file).includes(source), file);
  }
});

test("compact agent lookups match the installed starters, categories and tags", async () => {
  const opt = await availableOptions(["templateIndex", "tags", "headpiecePairFit", "headpieceFit",
    "eyewearColors", "headpiecePairColors", "earringsPairColors", "browColor", "eyeColor", "lip"]);
  assert.deepEqual(opt.templateIndex.map(t => t.id), templates.map(t => t.id));
  for (const t of opt.templateIndex) {
    const p = fromTemplate(t.id);
    assert.equal(t.build, p.build);
    assert.equal(t.preset, p.build === "AnimeDetailed" ? p.detailed.preset : p.build === "PS2" ? p.sculpt.preset : undefined);
    assert.equal(t.shading, { Chibi: "Simple", AnimeDetailed: "AAA Anime", PS2: "PS2" }[p.build]);
    assert(!("wear" in t));
    assert(load(t.preview).length > 0);
  }
  assert.deepEqual(opt.headpiecePairFit, opt.headpieceFit);
  const guide = readFileSync("AGENTS.md", "utf8");
  const documentedTags = guide.split("## Tags")[1].split("## ")[0].split(/\r?\n/)
    .filter(line => line.startsWith("- **")).flatMap(line => line.split(" — ")[1].split(", "));
  assert.deepEqual(documentedTags.sort(), opt.tags);
  for (const [slot, term, prop, value] of [
    ["Styles", "Long layers", "locks", { AllHair: "AllHair-246" }],
    ["Eye shape", "Base", "detailed", { eye: "base" }],
    ["Eyebrows", "Base", "detailed", { brow: "base" }],
    ["Iris style", "Opal", "detailed", { iris: "opal" }],
    ["Mouth shape", "Soft smile", "detailed", { mouth: "smile" }],
    ["Makeup", "Peach tea", "lip", "#df5a45"],
    ["Hair Accessories", "Satin bow", "headpiece", "ribbonBow"],
    ["Face Gear", "Chain monocle", "eyewear", "monocle"],
  ]) {
    const { results: [{ choices: [item] }] } = await findAssets({ slot, terms: [term] });
    assert.deepEqual(item.set[prop], value);
    if (value === "monocle") assert.match(item.eyewearSide, /left.*right/);
  }
});

test("the guide's two accessory examples keep both sides and the shader on export", async () => {
  for (const [file, first, other] of [
    ["anime", "Satin bow", "Sunwing ornament"],
    ["asymmetric", "Sunwing ornament", "Orbit barrette"],
  ]) {
    const example = JSON.parse(readFileSync("examples/" + file + ".json"));
    const { recipe, bytes } = await renderCharacter(example);
    assert.deepEqual(recipe.pairs, example.pairs);
    assert.deepEqual(recipe.sides, example.sides);
    assert.deepEqual(recipe.headpiecePairFit, example.headpiecePairFit);
    if (example.template) assert.deepEqual(recipe.wear, fromTemplate(example.template).wear);
    const { doc } = readAvatar(bytes);
    for (const name of [first, other]) assert(doc.materials.some(m => m.name === "Mazat · " + name), name);
    assert.equal(doc.asset.extras.mazatHybrid.name, "AAA Anime");
    assert.equal(doc.extensions.VRMC_vrm.meta.name, example.name);
  }
});

test("the agent wardrobe walkthrough resolves fitted pieces, previews and finish-specific keys", async () => {
  const example = JSON.parse(readFileSync("examples/wardrobe.json"));
  const opts = pieceArgs(["hoodie", "--body", "Female", "--slot", "Tops"]);
  const result = await listPieces(opts);
  assert(result.items.some(r => r.id === example.wear.Tops));
  assert(result.items.every(r => r.field === "wear" && r.slot === "Tops" && !r.finishes));
  for (const [slot, id] of Object.entries(example.wear)) {
    const { items } = await listPieces(pieceArgs([id, "--details", "--body", "Female"]));
    assert.equal(items[0].id, id);
    assert.equal(items[0].slot, slot);
    assert(readFileSync(items[0].preview).length);
    if (slot === "Tops")
      assert(items[0].dyes.some(d => d.key in example.tints));
  }
  const hair = await listPieces({ slot: "AllHair", query: "bob" });
  assert.equal(hair.items[0].field, "locks");
  assert((await listPieces({query: "t shirt"})).total > 0);
  assert((await listPieces({query: "missing-garment-xyz"})).hint);
  assert.throws(() => pieceArgs(["--offset", "-1"]));
});

test("agent exports honor the editor's fabric layout and pattern and keep legacy artwork", async () => {
  const id = "Tops-128", key = id + ".3";
  const p = detailedStarter("Yvette-Proto");
  selectPiece(p, "Tops", id, rows);
  selectPiece(p, "Bottoms", "Bottoms-Bloused", rows);
  setPrint(p, p.wear.Bottoms, "arctic");
  p.textures[key] = Buffer.from(encode({
    width: 1, height: 1, data: Uint8Array.of(31, 90, 83, 255), channels: 4,
  })).toString("base64");
  async function check(input, expected) {
    const { recipe, bytes } = await renderCharacter(JSON.parse(JSON.stringify(input)));
    assert.deepEqual(recipe.patterns, p.patterns);
    assert.equal(recipe.textureLayouts?.[id], expected);
    const model = readAvatar(bytes);
    const i = model.doc.materials.findIndex(m => m.extras?.mazatFabric?.key === key);
    assert.ok(i >= 0);
    assert.match(model.doc.materials[i].extras.mazatFabric.label, expected ? /Buttons$/ : /Tie$/);
    assert.equal(decode(imageAt(model, i)).width, 1);
  }
  await check(p, 2);
  await check({ wear: p.wear, patterns: p.patterns, textures: p.textures }, 2);
  delete p.textureLayouts;
  await check(p, undefined);
  await assert.rejects(renderCharacter({ ...p, textureLayouts: { [id]: 9 } }), /textureLayouts/);
  await assert.rejects(renderCharacter({ ...p, patterns: { [id]: "unknown" } }), /fabric pattern/);
});

test("a short agent search produces usable fields, previews and wardrobe keys", async () => {
  const terms = ["Long layers", "Peach tea", "Opal", "hoodie", "jeans", "sneakers"];
  const query = findArgs([...terms, "--body", "Female"]);
  const found = await findAssets(query);
  const example = JSON.parse(readFileSync("examples/anime-detailed.json"));
  assert.deepEqual(found.results.map(r => r.query), terms);
  for (const { choices } of found.results) {
    assert(choices.length > 0 && choices.length <= 5);
    for (const x of choices) assert(load(x.preview).length > 0);
  }
  const [hair, look, iris, ...clothes] = found.results.map(r => r.choices[0]);
  assert.deepEqual(hair.set.locks, example.locks);
  assert.equal(hair.autoMotion, "expressive");
  assert.equal(example.detailed.hairMotion, "auto");
  assert.equal(iris.set.detailed.iris, example.detailed.iris);
  assert.deepEqual(look.set.detailed.makeup, example.detailed.makeup);
  assert.equal(look.set.lip, example.lip);
  assert.equal(found.baseLayers.InnerBottom, "InnerBottom-001");
  for (const item of clothes) {
    const [[slot, id]] = Object.entries(item.set.wear);
    assert.equal(pieces.get(id).slot, slot);
    assert(pieces.get(id).dyes.some(d => d.key === item.primary));
  }
  const scoped = await availableOptions(["hair", "detailed.designs.iris"]);
  assert.deepEqual(Object.keys(scoped), ["hair", "detailed.designs.iris"]);
  assert(scoped.hair.includes(example.hair));
  assert(scoped["detailed.designs.iris"].some(x => x.id === example.detailed.iris));
  await assert.rejects(availableOptions(["detailed.unknown"]), /Unknown option/);
  await assert.rejects(availableOptions(["constructor"]), /Unknown option/);
});

test("every visible clothing name and Detailed design finds its own preview first", async () => {
  const { detailed } = await availableOptions(["detailed"]);
  const designs = [
    ...detailed.styles.map(x => x.label),
    ...Object.values(detailed.designs).flat().map(x => x.name),
    ...Object.values(detailed.makeup.looks).map(x => x.name),
  ];
  for (const body of ["Male", "Female"]) {
    const clothing = rows.filter(x => x.parts && !x.hidden && fits(x, body));
    const terms = [...new Set([...designs, ...clothing.map(x => labelFor(x, body))])];
    const { results } = await findAssets({ body, terms });
    assert.equal(results.length, terms.length);
    for (const { query, choices } of results) {
      assert.equal(choices[0]?.label, query, body + " " + query);
      assert(load(choices[0].preview).length > 0, query);
    }
  }
});

test("descriptive searches mark partial matches without changing colors or relaxing filters", async () => {
  const terms = ["long brown hair", "soft peach makeup", "navy hoodie", "Opal eyes", "Soft arch brows"];
  const { results } = await findAssets({ terms, body: "Female" });
  assert.deepEqual(results.map(r => r.matched), ["long", "peach", "hoodie", "opal", "soft arch"]);
  for (const result of results) {
    assert.match(result.hint, /Partial/);
    assert(result.choices.every(x => !x.kind && !x.id && !x.set.tints && !x.set.hair));
  }
  assert(results[0].choices.every(x => x.set.locks || x.set.style));
  assert.equal(results[1].choices[0].label, "Peach tea");
  assert.equal(results[2].choices[0].set.wear.Tops, "Tops-009");
  assert.equal(results[3].choices[0].set.detailed.iris, "opal");
  assert.equal(results[4].choices[0].set.detailed.brow, "dawn");
  const { results: filtered } = await findAssets({ terms: ["navy hoodie", "short hair"], slot: "Shoes" });
  assert(filtered.every(r => !r.total));
  const opts = await availableOptions(["detailed.makeup.looks.peach"]);
  assert.deepEqual(results[1].choices[0].set.detailed.makeup, opts["detailed.makeup.looks.peach"].makeup);
});

test("eyewear searches return trait fields and thumbnails without displacing clothing", async () => {
  const terms = Object.values(traits.eyewear);
  const { results } = await findAssets({ terms, slot: "Eyewear" });
  for (const [i, id] of Object.keys(traits.eyewear).entries()) {
    const first = results[i].choices[0];
    assert.deepEqual(first.set, { eyewear: id });
    assert(load(first.preview).length > 0);
  }
  const { results: [round, patch] } = await findAssets({ terms: ["round glasses", "eyepatch"] });
  assert.equal(round.choices[0].set.eyewear, "round");
  assert.deepEqual(patch.choices.map(c => c.set.eyewear).sort(), ["medical", "patch"]);
  const { results: [medical, wire, sun] } = await findAssets({ terms: ["medical eye patch", "round eyeglasses", "aviator sun glasses"] });
  assert.equal(medical.choices[0].set.eyewear, "medical");
  assert.equal(wire.choices[0].set.eyewear, "round");
  assert.equal(sun.choices[0].set.eyewear, "aviators");
  assert.equal((await findAssets({ terms: ["round glasses"], slot: "Tops" })).results[0].total, 0);
});

test("agent searches respect tag intersections, full cuts and body-specific previews", async () => {
  const { results: [match] } = await findAssets(findArgs(["Tactical Rugged", "--slot", "Tops", "--body", "Male"]));
  assert(match.total > 0);
  for (const { set } of match.choices)
    for (const tag of ["Tactical", "Rugged"]) assert(tags[set.wear.Tops].includes(tag));
  const { results: [rig, brow, tank, miss] } = await findAssets({
    terms: ["Loose waves", "Soft arch", "Ribbed tank", "unknown-asset-xyz"], body: "Male",
  });
  assert.deepEqual(rig.choices[0].set, { style: "Ella", locks: {} });
  assert.equal(brow.choices[0].set.detailed.brow, "dawn");
  assert.equal(tank.choices[0].set.wear.InnerTop, "InnerTop-003");
  assert.equal(tank.choices[0].preview, "pieces/InnerTop-003-male.webp");
  assert.equal(miss.total, 0);
  assert(miss.hint);
  assert.throws(() => findArgs(["foo", "--bogus"]));
});

test("app and lockfile versions agree", () => {
  assert.equal(JSON.parse(readFileSync("package.json")).version,
    JSON.parse(readFileSync("package-lock.json")).packages[""].version,
    "Bump the app with npm version so the lockfile agrees");
});

test("saved hats, headpieces and earrings are still available", () => {
  assert.deepEqual(Object.keys(traits.hat).sort(), recorded.hats);
  for (const slot of ["headpiece", "earrings"])
    assert.deepEqual(Object.keys(traits[slot]).sort(), recorded[slot]);
});

test("every released item still resolves in its saved slot or has a migration", () => {
  assert.equal(rows.length, pieces.size, "Duplicate piece ID");
  assert.ok(!pieces.has(bald));
  for (const r of rows) {
    const slots = r.parts ? clothes : styles;
    assert.ok(Object.hasOwn(slots, r.slot), r.id);
    const known = r.parts ? recorded.wear : recorded.locks;
    assert.ok(known[r.slot]?.includes(r.id), r.id + record);
    if (r.family) assert.ok(pieces.has(r.family), r.id + " needs its base cut");
    if (r.shape) assert.notEqual(hairStyle(r).order, Infinity, r.id + " needs a style label");
  }
  for (const key of ["wear", "locks"]) {
    for (const [slot, ids] of Object.entries(recorded[key])) {
      for (const id of ids) {
        const old = { [key]: { [slot]: id } };
        const next = normalizeHair(normalizeOutfit(old));
        assert.deepEqual(normalizeHair(normalizeOutfit(next)), next, id);
        if (key === "wear" && slot === "Socks" && ["Socks-110", "Socks-111"].includes(id)) {
          assert.deepEqual(next, { wear: {}, outfit: "none" });
          const combo = normalizeOutfit({
            wear: { Socks: id, Tops: "Tops-001" },
            tints: { [id + ".0.primary"]: "#aa2211", "Tops-001.0": "#222222" },
            textures: { [id + ".0"]: "retired" },
          });
          assert.deepEqual(combo.wear, { Tops: "Tops-001" });
          assert.deepEqual(combo.tints, { "Tops-001.0": "#222222" });
          assert.deepEqual(combo.textures, {});
          continue;
        }
        assert.ok(Object.keys(next[key]).length, id + " lost its replacement");
        for (const [target, item] of Object.entries(next[key])) {
          if (item === bald && key === "locks" && target === "AllHair") continue;
          const row = pieces.get(item);
          assert.ok(row && (row.slot === target || row.legacySlot === target) &&
            (key === "wear") === Boolean(row.parts), id + " no longer loads in " + slot);
        }
      }
    }
  }
});

test("all hair and both body fits have valid buffers, triangles and skin weights", () => {
  for (const row of rows) {
    const meshes = row.shape ? [row.shape] :
      row.parts?.flatMap(part => [part.Astrid, part.Rimor]) ?? [];
    for (const { file, n, count } of meshes) {
      const bytes = load("pieces/" + file);
      const offset = n * (row.shape ? 32 : 56);
      assert.ok(n > 0 && count > 0 && count % 3 === 0, file);
      assert.equal(bytes.length, offset + 2 * count, file);
      const triangles = new Uint16Array(bytes.buffer, offset, count);
      assert.ok(triangles.every(i => i < n), file);
      const attributes = new Float32Array(bytes.buffer, 0, n * 8);
      assert.ok(attributes.every(Number.isFinite), file);
      if (row.shape?.coils) {
        for (let i = 3 * n; i < 6 * n; i += 3)
          assert.ok(Math.abs(Math.hypot(...attributes.subarray(i, i + 3)) - 1) < 0.001, file);
        assert.ok(attributes.subarray(6 * n).every(x => x >= 0 && x <= 1), file);
      } else if (row.shape) {
        assert.equal(n % 5, 0, file);
        for (const mode of ["Sculpt", "Chibi", "PS2"]) {
          const mesh = buildLocks(attributes.subarray(0, n * 3), attributes.subarray(n * 6),
            mode === "Chibi", mode === "PS2");
          assert.ok(mesh.pos.length && mesh.pos.every(Number.isFinite) &&
            mesh.normal.every(Number.isFinite) && mesh.uv.every(Number.isFinite) &&
            mesh.index.length && mesh.index.every(i => i * 3 < mesh.pos.length), file + " " + mode);
        }
      } else {
        const w = new Float32Array(bytes.buffer, n * 40, n * 4);
        for (let i = 0; i < w.length; i += 4) {
          const sum = w[i] + w[i + 1] + w[i + 2] + w[i + 3];
          assert.ok(Math.abs(sum - 1) < 0.001, file + " invalid skin weights");
        }
      }
    }
  }
});

async function roundTrip(project) {
  const recipe = JSON.parse(JSON.stringify(project));
  const { doc } = readAvatar(await compose(recipe, lib, async file => load(file)));
  const vrm = doc.extensions.VRMC_vrm;
  assert.ok(vrm.humanoid.humanBones.head, project.name);
  assert.equal(vrm.meta.name, project.name);
  assert.ok(doc.meshes.every(m => m.primitives.length), project.name);
  assert.ok(doc.materials.some(m => m.extensions?.VRMC_materials_mtoon), project.name);
  if (["Chibi", "PS2"].includes(project.build))
    assert.equal(doc.asset.extras.mazatBuild, project.build);
  if (["Chibi", "PS2"].includes(project.build)) assert.equal(animeSettings(doc), undefined);
  return doc;
}

test("Anime exports keep cel parameters, light-touch face art and a hardware mask", async () => {
  const p = { ...fromTemplate("mika"), build: "Sculpt", wear: {
    Tops: "Tops-Uniform", Bottoms: "Bottoms-Combat", Outerwear: "Outerwear-LoadedCarrier",
  } };
  const render = async shading => readAvatar(await compose({ ...p, shading }, lib, async f => load(f)));
  const model = await render({ preset: "Anime", azimuth: -42 });
  const { doc, binary } = model;
  assert.equal(animeSettings(doc).light.azimuth, -42);
  const carrier = m => m.doc.materials.find(x =>
    x.extras?.mazatFabric?.slot === "Outerwear").extensions.VRMC_materials_mtoon;
  const toon = carrier(model);
  assert.deepEqual(toon.shadeColorFactor, [0.175, 0.207, 0.294]);
  assert.equal(toon.shadingToonyFactor, 0.984);
  assert.ok(Math.abs(toon.shadingShiftFactor + 0.245) < 1e-6);
  const texture = doc.textures[toon.outlineWidthMultiplyTexture.index];
  const view = doc.bufferViews[doc.images[texture.source].bufferView];
  const mask = decode(binary.subarray(view.byteOffset, view.byteOffset + view.byteLength));
  assert.equal(mask.data[2 * mask.width + 66], 0);
  assert.equal(mask.data[40 * mask.width + 24], 255);
  const face = m => decode(imageAt(m, m.doc.materials.findIndex(x => /_Face_\d+_SKIN/.test(x.name))));
  const light = face(model);
  const flat = await render({ preset: "Flat", skin: 36 });
  assert.equal(animeSettings(flat.doc), undefined);
  assert.equal(carrier(flat).outlineWidthMultiplyTexture, undefined);
  const original = face(flat);
  const texel = (x, y) => (y * light.width + x) * light.channels + 1;
  assert.ok(light.data[texel(512, 669)] > original.data[texel(512, 669)]);
  assert.ok(light.data[texel(522, 684)] < original.data[texel(522, 684)]);
  assert.equal(light.data[texel(512, 650)], original.data[texel(512, 650)]);
  const off = await render({ preset: "Anime", outline: 0, clothing: 0 });
  assert.equal(animeSettings(off.doc).outline, 0);
  assert.equal(carrier(off).outlineWidthFactor, 0);
  assert.deepEqual(carrier(off).shadeColorFactor, [1, 1, 1]);
  assert.deepEqual(face(off).data, light.data);
});

test("coiled cuts share the strand texture and keep their rig across exports", async () => {
  const cuts = ["AllHair-high-short", "AllHair-afro-short"];
  const extra = rows.find(r => r.slot === "Ahoge" && r.shape);
  const hair = "Medium Brown";
  for (const build of ["Sculpt", "Chibi", "PS2"]) {
    // Each build may downsample or tint its atlas. Compare with a strand
    // cut exported through the same preset and build, not the raw PNG.
    const reference = readAvatar(await compose({
      ...fromTemplate("mika"), build, hair, locks: { AllHair: "AllHair-caesar" },
    }, lib, async file => load(file)));
    const head = reference.doc.nodes.find(n => n.name === "Hair");
    const first = reference.doc.meshes[head.mesh].primitives[0];
    const source = imageAt(reference, first.material);
    assert.ok(source?.length);
    for (const AllHair of cuts) {
      const model = readAvatar(await compose({
        ...fromTemplate("mika"), build, locks: { AllHair, Ahoge: extra.id }, hair,
        values: { hairLength: 40, hairVolume: -35 },
      }, lib, async file => load(file)));
      const { doc } = model;
      const node = doc.nodes.find(n => n.name === "Hair");
      const primitives = doc.meshes[node.mesh].primitives;
      const coils = primitives.filter(q => q.extras?.mazatCoils);
      assert.equal(coils.length, 1, build);
      const [shell] = coils;
      assert.ok(doc.accessors[shell.attributes.WEIGHTS_0].count > 0);
      assert.ok(primitives.some(q => q !== shell && q.material === shell.material));
      assert.deepEqual(imageAt(model, shell.material), source, build + " " + AllHair);
    }
  }
});

test("v1 projects from the original release and current templates export rigged VRMs", async () => {
  const seen = new Set();
  for (const p of [...saved, ...templates.map(t => fromTemplate(t.id))]) {
    const key = JSON.stringify(p);
    if (seen.has(key)) continue;
    seen.add(key);
    await roundTrip(p);
  }
});

test("old shading IDs load and every Anime preset exports with a custom override", async () => {
  for (const preset of recorded.shaders)
    assert.ok(Object.hasOwn(presets, shadingFor({ shading: { preset } }).preset));
  for (const [preset, defaults] of Object.entries(presets)) {
    assert.ok(recorded.shaders.includes(preset), preset + record);
    for (const key of Object.keys(ranges)) assert.ok(Number.isFinite(defaults[key]), preset + " " + key);
    shadingFor({ shading: { ...defaults, preset } });
    const p = { ...fromTemplate("mika"), shading: { preset, outline: 83 } };
    assert.equal(shadingFor(p).outline, 83);
    const doc = await roundTrip(p);
    if (["Hoyo", "Manga"].includes(preset)) assert.equal(doc.asset.extras.mazatStyle, preset);
  }
});

test("editor and worker resolve revised clothing files under the same library root", () => {
  const folders = JSON.parse(readFileSync("tools/library-lock.json"));
  const root = new URL("https://example.com/studio/");
  for (const file of ["index.json", "pieces/index.json", "pieces/Bottoms-004.webp",
    "pieces/zones/Bottoms-004.png", lib.solar[pieces.get("Bottoms-004").parts[0].map]]) {
    const group = file.includes("/") ? file.split("/")[0] : ".";
    const expected = new URL("library/" + file, root);
    expected.searchParams.set("rev", folders[group].sha256.slice(0, 16));
    assert.equal(new URL(libraryUrl(file), root).href, expected.href);
    const worker = new URL("assets/worker.js", root);
    assert.equal(new URL(libraryUrl(file, "../library/"), worker).href, expected.href);
  }
});
