import rawHardware from "@/data/hardware.json";
import type { Game } from "@/data/catalog";
import { compareRequirements } from "@/lib/requirements";

// "Can my PC run it": compares a player's parts with what the game asks for. src/data/hardware.json
// puts well-known parts in order of how fast games usually run on them. The numbers are rough, so
// a small lead counts as too close to call, and a part that isn't listed is unknown, never guessed.

export interface Pc {
  os: string;
  cpu: string;
  gpu: string;
  ramGb: number | null;
  vramGb: number | null;
  storageGb: number | null;
}

export const EMPTY_PC: Pc = {
  os: "",
  cpu: "",
  gpu: "",
  ramGb: null,
  vramGb: null,
  storageGb: null,
};

export const OS_OPTIONS = [
  "Windows 11",
  "Windows 10",
  "Windows 8.1",
  "Windows 7",
  "macOS",
  "Linux or Steam Deck",
];

/** ok: enough. close: too close to call. short: below. unknown: can't be compared. */
export type Answer = "ok" | "close" | "short" | "unknown";
export interface PartCheck {
  part: string;
  yours: string;
  asks: string;
  answer: Answer;
  why: string;
}
export interface PcCheck {
  answer: Answer;
  parts: PartCheck[];
}

type Kind = "cpu" | "gpu";

/** "i5-8400F" as "i 5 8400 f", so spellings with and without spaces and dashes agree. */
const spaced = (text: string) =>
  ` ${text
    .toLowerCase()
    .replace(/[™®©]|\((r|tm)\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/([a-z])(?=\d)|(\d)(?=[a-z])/g, "$1$2 ")
    // "Intel HD Graphics 4600", and "GeForce 970" for a GTX 970.
    .replace(/\bgraphics (?=\d)/g, "")
    .replace(/\b(geforce|nvidia) (?=\d{3}\b)/g, "gtx ")
    .trim()} `;

const PARTS: Record<Kind, { key: string; name: string; score: number }[]> = {
  cpu: parts(rawHardware.cpu),
  gpu: parts(rawHardware.gpu),
};
function parts(table: Record<string, number>) {
  return (
    Object.entries(table)
      .map(([name, score]) => ({ key: spaced(name), name, score }))
      // Longest first: "gtx 1060 ti" must not be read as "gtx 1060".
      .sort((a, b) => b.key.length - a.key.length)
  );
}

export const PART_NAMES: Record<Kind, string[]> = {
  cpu: Object.keys(rawHardware.cpu).map(showPart).reverse(),
  gpu: Object.keys(rawHardware.gpu).map(showPart).reverse(),
};

function showPart(name: string): string {
  return name
    .replace(/^(i\d|ultra \d) /, (m) => (m.startsWith("i") ? `Core ${m.trim()}-` : `Core ${m}`))
    .replace(/^(gts|gtx|gt|rtx) /, (m) => `GeForce ${m.toUpperCase()}`)
    .replace(/^(hd|r7|r9|rx) /, (m) => `Radeon ${m.toUpperCase()}`)
    .replace(/^vega/, "Radeon RX Vega")
    .replace(/^\d{4} /, (m) => `GeForce ${m}`)
    .replace(/^intel (u?hd|iris xe)/, (_, kind: string) =>
      kind === "iris xe" ? "Intel Iris Xe" : `Intel ${kind.toUpperCase()} Graphics`,
    )
    .replace(/^radeon vii/, "Radeon VII")
    .replace(/^arc [ab]/, (m) => `Arc ${m.slice(-1).toUpperCase()}`)
    .replace(/^core 2 (duo|quad) ([eq])/, (_, kind: string, letter: string) => {
      return `Core 2 ${kind === "duo" ? "Duo" : "Quad"} ${letter.toUpperCase()}`;
    })
    .replace(/^phenom ii/, "Phenom II")
    .replace(/^fx /, "FX-")
    .replace(/^ryzen/, "Ryzen")
    .replace(/ ti\b/, " Ti")
    .replace(/ super/, " Super")
    .replace(/ (xtx|xt|gre)\b/, (m) => m.toUpperCase())
    .replace(/(\d)(x3d|x|g|f)$/, (_, digit: string, end: string) => digit + end.toUpperCase());
}

/** Letters after a model number that make it another, slower part than the one in the list. */
const LAPTOP = /^(u|h|hq|hk|hs|hx|m|t|y|mx|mobile|laptop|max q)\b/;
const VARIANT: Record<Kind, RegExp> = {
  cpu: /^(x|g|ge|x 3 d|xt|gt|af)\b/,
  gpu: /^(ti|super|xt|xtx|gre|x|boost|d)\b/,
};

/** Every listed part a text names. */
export function findParts(text: string, kind: Kind): { name: string; score: number }[] {
  let rest = spaced(text);
  const found: { name: string; score: number }[] = [];
  for (const { key, name, score } of PARTS[kind]) {
    const at = rest.indexOf(key);
    if (at < 0) continue;
    const after = rest.slice(at + key.length);
    if (!LAPTOP.test(after) && !VARIANT[kind].test(after)) found.push({ name, score });
    rest = `${rest.slice(0, at)} | ${after}`;
  }
  return found;
}

/** How far apart two parts have to be before it means something. */
const MARGIN: Record<Kind, number> = { cpu: 0.15, gpu: 0.12 };
const KIND_NAMES: Record<Kind, string> = { cpu: "processor", gpu: "graphics card" };

function checkPart(kind: Kind, yours: string, asks: string): Pick<PartCheck, "answer" | "why"> {
  const what = KIND_NAMES[kind];
  if (!yours.trim()) return { answer: "unknown", why: `You haven't said which ${what} you have` };
  const [mine] = findParts(yours, kind);
  if (!mine) {
    const laptop = LAPTOP.test(spaced(yours).replace(/^.*\d /, "")) || /laptop|mobile/i.test(yours);
    return {
      answer: "unknown",
      why: laptop
        ? "Laptop parts are slower than desktop ones with the same number, so this can't be compared"
        : `This ${what} isn't in our list, so it can't be compared`,
    };
  }
  const wanted = findParts(asks, kind);
  if (wanted.length === 0) {
    return { answer: "unknown", why: `The game doesn't name a ${what} we can compare with` };
  }
  if (wanted.some((part) => part.name === mine.name)) {
    return { answer: "ok", why: "Exactly what the game asks for" };
  }
  const scores = wanted.map((part) => part.score);
  if (mine.score >= Math.max(...scores) * (1 + MARGIN[kind])) {
    return { answer: "ok", why: "Faster than what the game asks for" };
  }
  if (mine.score < Math.min(...scores) * (1 - MARGIN[kind])) {
    return { answer: "short", why: "Slower than what the game asks for" };
  }
  return { answer: "close", why: "About as fast as what the game asks for. Too close to call" };
}

const gigabytes = (text: string): number[] =>
  [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*(gb|gigabytes?|mb|tb)/gi)].map((m) => {
    const n = Number(m[1]!.replace(",", "."));
    const unit = m[2]!.toLowerCase();
    return unit === "mb" ? n / 1024 : unit === "tb" ? n * 1024 : n;
  });

function checkSize(what: string, yours: number | null, asks: string) {
  const sizes = gigabytes(asks);
  if (sizes.length === 0) return null;
  // Several cards, each with its memory: the smallest one named is enough.
  const need = Math.min(...sizes);
  if (yours === null) {
    return { answer: "unknown" as const, why: `You haven't said how much ${what} you have` };
  }
  return yours >= need
    ? { answer: "ok" as const, why: "Enough" }
    : { answer: "short" as const, why: `${Math.ceil(need - yours)} GB short` };
}

const WINDOWS = ["xp", "vista", "7", "8", "8.1", "10", "11"];

function checkOs(yours: string, asks: string): Pick<PartCheck, "answer" | "why"> {
  if (!yours) return { answer: "unknown", why: "You haven't said which system you use" };
  const mine = WINDOWS.indexOf(/^windows (\S+)/i.exec(yours)?.[1]?.toLowerCase() ?? "");
  if (mine < 0) return { answer: "unknown", why: "These requirements are for Windows only" };
  const wanted = [...asks.toLowerCase().matchAll(/\b(xp|vista|8\.1|11|10|7|8)\b/g)]
    .map((m) => WINDOWS.indexOf(m[1]!))
    .sort((a, b) => a - b)[0];
  if (wanted === undefined) {
    return { answer: "unknown", why: "The game doesn't name a Windows version" };
  }
  return mine >= wanted
    ? { answer: "ok", why: "New enough" }
    : { answer: "short", why: "The game asks for a newer Windows" };
}

const size = (gb: number | null) => (gb === null ? "Not filled in" : `${gb} GB`);

/** Checks a PC against one column of the requirements table; null when the game has none. */
export function checkPc(pc: Pc, lines: string[] | null): PcCheck | null {
  if (!lines?.length) return null;
  const rows = compareRequirements(lines, []);
  const asks = (label: RegExp) => rows.find((row) => label.test(row.label))?.min ?? "";
  const os = asks(/^os|operating/i);
  const cpu = asks(/processor|cpu/i);
  const ram = asks(/^(memory|ram)|system memory/i);
  const gpu = asks(/graphics|video|gpu/i);
  const vram = asks(/vram|video memory/i) || gpu;
  const storage = asks(/storage|hard (drive|disk)|disk/i);

  const parts: PartCheck[] = [];
  const add = (
    part: string,
    yours: string,
    asked: string,
    result: Pick<PartCheck, "answer" | "why"> | null,
  ) => {
    // What the game doesn't ask for can't be missing either.
    if (asked && result)
      parts.push({ part, yours: yours || "Not filled in", asks: asked, ...result });
  };
  add("System", pc.os, os, checkOs(pc.os, os));
  add("Processor", pc.cpu, cpu, checkPart("cpu", pc.cpu, cpu));
  add("Graphics card", pc.gpu, gpu, checkPart("gpu", pc.gpu, gpu));
  add("Memory", size(pc.ramGb), ram, checkSize("memory", pc.ramGb, ram));
  const video = checkSize("graphics memory", pc.vramGb, vram);
  add("Graphics memory", size(pc.vramGb), video ? vram : "", video);
  add("Free space", size(pc.storageGb), storage, checkSize("free space", pc.storageGb, storage));
  return { answer: worst(parts.map((p) => p.answer)), parts };
}

function worst(answers: Answer[]): Answer {
  if (answers.includes("short")) return "short";
  if (answers.length === 0 || answers.includes("unknown")) return "unknown";
  return answers.includes("close") ? "close" : "ok";
}

export const hasPc = (pc: Pc | null): pc is Pc =>
  pc !== null && Boolean(pc.cpu || pc.gpu || pc.ramGb);

/** One line for the whole PC. Says "should", because nobody ran the game on it. */
export function sumUp(check: PcCheck, column: "minimum" | "recommended"): string {
  const names = (answer: Answer) =>
    check.parts
      .filter((p) => p.answer === answer)
      .map((p) => p.part.toLowerCase())
      .join(", ");
  switch (check.answer) {
    case "ok":
      return `Meets the ${column} list`;
    case "short":
      return `Below the ${column} list: ${names("short")}${
        names("unknown") && `. Can't tell about: ${names("unknown")}`
      }`;
    case "close":
      return `Around the ${column} list. Too close to call: ${names("close")}`;
    case "unknown":
      return `Can't tell yet: ${names("unknown") || "nothing to compare"}`;
  }
}

export function pcAnswer(pc: Pc, game: Game, column: "min" | "rec"): Answer {
  return checkPc(pc, column === "min" ? game.reqMin : game.reqRec)?.answer ?? "unknown";
}
