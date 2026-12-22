#!/usr/bin/env bun
// The locked script: what the narrator says and the facts behind it, written before any picture exists.
// Usage: bun script.ts <dir> [--random-voice | --voice <name>]
// Checks <dir>/script.json (every fact used or skipped with a reason, every slide backed by a fact), then
// voices every sentence so narration is ready while the pictures are drawn. See SCENE.md.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseScene, sentences } from "./scene.ts";
import { openBuild, pickVoice, voiceArgs, voiceSentences } from "./voice.ts";

interface ScriptSlide { facts: string[]; narration: string; show?: string; part?: string }
export interface Script {
  voice?: string;
  theme?: string;
  motion?: string;
  say?: Record<string, string>;
  facts: Record<string, string>;
  skip: Record<string, string>; // facts left out on purpose -> why
  slides: ScriptSlide[];
}
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const filled = (v: unknown) => typeof v === "string" && !!v.trim();

export function parseScript(raw: unknown): Script {
  const errors: string[] = [];
  const o = isObj(raw) ? raw : {};
  const extra = (v: Obj, keys: string[], where: string) => {
    for (const k of Object.keys(v)) if (!keys.includes(k)) errors.push(`${where}: unknown field "${k}"; use ${keys.join(", ")}`);
  };
  extra(o, ["voice", "theme", "motion", "say", "facts", "skip", "slides"], "script");
  const facts = isObj(o.facts) ? o.facts : {};
  const skip = isObj(o.skip) ? o.skip : {};
  if (!Object.keys(facts).length) errors.push('script.facts must map ids to facts, e.g. {"F1": "..."}');
  if (o.skip !== undefined && !isObj(o.skip)) errors.push("script.skip must map a fact id to why it is left out");
  for (const [id, text] of Object.entries(facts)) if (!filled(text)) errors.push(`fact ${id} must be a non-empty string`);
  const slides = Array.isArray(o.slides) ? o.slides : [];
  const used = new Map<string, number>();
  slides.forEach((s, i) => {
    const n = `slide ${i + 1}`;
    if (!isObj(s)) {
      errors.push(`${n} must be an object`);
      return;
    }
    extra(s, ["facts", "narration", "show", "part"], n);
    if (s.part !== undefined && !(filled(s.part) && (s.part as string).length <= 14)) errors.push(`${n}: part must be a name of at most 14 characters`);
    if (s.show !== undefined && typeof s.show !== "string") errors.push(`${n}: show must be a string`);
    if (!Array.isArray(s.facts) || !s.facts.length) {
      errors.push(`${n}: list the facts it states, e.g. "facts": ["F1"]`);
      return;
    }
    for (const id of s.facts) {
      if (!Object.hasOwn(facts, id)) errors.push(`${n}: no fact ${id}`);
      else used.set(id, i + 1);
    }
  });
  for (const [id, why] of Object.entries(skip)) {
    if (!Object.hasOwn(facts, id)) errors.push(`skip: no fact ${id}`);
    else if (used.has(id)) errors.push(`fact ${id} is both skipped and used on slide ${used.get(id)}`);
    if (!filled(why)) errors.push(`skip ${id}: say why it is left out`);
  }
  for (const [id, text] of Object.entries(facts))
    if (!used.has(id) && !Object.hasOwn(skip, id)) errors.push(`fact ${id} is never used: "${String(text).slice(0, 80)}". Say it on a slide, or put it in skip with a reason`);
  // The renderer's own rules (slide count, sentence length, voice, say) with a stand-in picture.
  try {
    parseScene({ voice: o.voice, theme: o.theme, motion: o.motion, say: o.say, slides: slides.map((s) => ({ html: "x.html", narration: isObj(s) ? s.narration : undefined })) });
  } catch (e) {
    errors.push((e as Error).message);
  }
  if (errors.length) throw new Error(errors.join("\n"));
  return { ...(o as object), facts, skip, slides } as unknown as Script;
}

// The scene render.ts draws: the script's words with the worker's pictures. A picture can't bring words of its own.
export function merge(script: Script, visuals: unknown): { voice?: string; theme?: string; motion?: string; say?: Record<string, string>; slides: Obj[] } {
  const errors: string[] = [];
  const list = Array.isArray(visuals) ? visuals : [];
  if (!Array.isArray(visuals)) errors.push("visuals.json must be a list with one object per slide");
  else if (list.length !== script.slides.length) errors.push(`${list.length} visuals for ${script.slides.length} slides; give one per slide, in order`);
  const slides = list.map((v, i) => {
    if (!isObj(v)) {
      errors.push(`visual ${i + 1} must be an object`);
      return {};
    }
    const { id, ...picture } = v;
    if (id !== undefined && id !== i + 1) errors.push(`visual ${i + 1} has id ${id}; keep the script's order`);
    for (const k of ["narration", "subtitle"]) if (k in picture) errors.push(`visual ${i + 1}: the script is locked; remove "${k}"`);
    const part = script.slides[i]?.part;
    return { ...picture, narration: script.slides[i]?.narration, ...(part ? { part } : {}) };
  });
  if (errors.length) throw new Error(errors.join("\n"));
  return { ...(script.voice === undefined ? {} : { voice: script.voice }), ...(script.theme === undefined ? {} : { theme: script.theme }), ...(script.motion === undefined ? {} : { motion: script.motion }), ...(script.say ? { say: script.say } : {}), slides };
}

// Numbers a picture shows that no fact (or `show` note) contains. Code lines are quoted, so they don't count.
export function strayNumbers(script: Script, visuals: Obj[]): string[] {
  const numbers = (s: string) => s.match(/\d+(?:[.,:]\d+)*/g)?.map((n) => n.replace(/,(?=\d{3})/g, "")) ?? [];
  const known = new Set([...Object.values(script.facts), ...script.slides.map((s) => s.show ?? "")].flatMap(numbers));
  const SHOWN = ["text", "title", "heading", "kicker", "label", "note", "badge", "value", "unit", "add", "del", "file", "given", "result"];
  return visuals.flatMap((v, i) => {
    const found = new Set<string>();
    const walk = (x: unknown, key: string) => {
      if (typeof x === "string" || typeof x === "number") {
        if (SHOWN.includes(key) || (key === "at" && typeof x === "string")) for (const n of numbers(String(x))) if (!known.has(n)) found.add(n);
      } else if (Array.isArray(x)) for (const y of x) walk(y, ["items", "points", "tags", "head", "cells", "actors"].includes(key) ? "text" : "");
      else if (isObj(x)) for (const [k, y] of Object.entries(x)) if (k !== "lines" && k !== "diff") walk(y, k);
    };
    walk(v, "");
    return found.size ? [`slide ${i + 1} shows ${[...found].join(", ")}, which no fact contains`] : [];
  });
}

const read = (file: string) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new Error((e as Error).message);
  }
};

// A scene folder holds script.json and visuals.json, or a scene.json that has both in one.
export function loadScene(dir: string): { raw: unknown; notes: string[] } {
  if (!existsSync(join(dir, "script.json"))) return { raw: read(join(dir, "scene.json")), notes: [] };
  const script = parseScript(read(join(dir, "script.json")));
  const visuals = read(join(dir, "visuals.json"));
  return { raw: merge(script, visuals), notes: strayNumbers(script, visuals) };
}

if (import.meta.main) {
  try {
    const { dir, random, flag } = voiceArgs(process.argv.slice(2), "script.ts");
    const script = parseScript(read(join(dir, "script.json")));
    const all = script.slides.map((s) => sentences(s.narration));
    const skipped = Object.keys(script.skip);
    console.log(`script ok: ${all.length} slides, ${all.flat().length} sentences, ${Object.keys(script.facts).length - skipped.length} facts used, ${skipped.length} skipped`);
    for (const id of skipped) console.log(`  skipped ${id}: ${script.skip[id]}`);
    const { build } = openBuild(dir);
    const picked = pickVoice(build, { flag, random, set: script.voice });
    const voiced = await voiceSentences(build, all.flat(), { ...picked, say: script.say ?? {} });
    const total = [...voiced.values()].reduce((t, v) => t + v.duration, 0);
    console.log(`voice ready: ${[...voiced.values()][0].voice}, about ${Math.round(total + all.length * 1.5)}s of video`);
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
}
