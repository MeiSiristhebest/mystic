const fs = require('fs');
const path = require('path');

const API_KEY = process.env.AGNES_API_KEY;
if (!API_KEY) {
  console.error("AGNES_API_KEY is not set. Export it before running this script.");
  process.exit(1);
}
// AGNES_API_URL is the API base (e.g. https://apihub.agnes-ai.com/v1), shared with the app.
const API_BASE = (process.env.AGNES_API_URL || "https://apihub.agnes-ai.com/v1").replace(/\/+$/, "");
const API_BASE_URL = new URL(API_BASE);
if (API_BASE_URL.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(API_BASE_URL.hostname)) {
  // The API key is sent in the Authorization header, so only HTTPS (or local dev) is allowed.
  console.error("AGNES_API_URL must use https (http is only allowed for localhost).");
  process.exit(1);
}
const API_URL = `${API_BASE}/images/generations`;
// Hosts images may be downloaded from; the configured API host is trusted as well.
const ALLOWED_DOWNLOAD_HOSTS = new Set(["apihub.agnes-ai.com", "agnes-ai.com", "storage.googleapis.com", API_BASE_URL.hostname]);
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;


// Highly specific, cinematic, concrete subjects with strong focal points
const tasks = [
  {
    name: "renji.jpg",
    aspectRatio: "3:4",
    size: "896x1152",
    prompt: "A close-up dramatic still life of an ancient Chinese Han Dynasty herbal medicine scroll lying on a dark ebony wood table, finely chopped golden Astragalus root and ginseng herbs beside a vintage bronze apothecary scale, a single glowing emerald dewdrop hovering in the center emitting soft herbal light, subtle golden acupuncture meridian lines glowing in the misty dark background, traditional Chinese dark luxury aesthetic, hyper-detailed, 8k resolution, cinematic lighting"
  },
  {
    name: "astrology.jpg",
    aspectRatio: "3:4",
    size: "896x1152",
    prompt: "A magnificent Renaissance brass and gold armillary sphere astrolabe with intricate gear engravings of the 12 zodiac symbols, floating in deep navy blue cosmic space, multiple concentric glowing golden brass rings rotating around a luminous central celestial globe, floating ancient star chart parchment in background, raytraced reflections, hyper-detailed mechanical craftsmanship, 8k resolution, cinematic lighting"
  },
  {
    name: "soul.jpg",
    aspectRatio: "3:4",
    size: "896x1152",
    prompt: "A mystical geometric crystalline soul compass crafted from black obsidian and deep purple amethyst, an intricately carved glowing golden lotus crystal at the center emitting ethereal light beams, sacred geometric fractal reflections on dark tranquil water surface, deep violet and amber nebula ambiance, hyper-detailed surrealism, cinematic lighting, masterpiece"
  },
  {
    name: "synastry.jpg",
    aspectRatio: "3:4",
    size: "896x1152",
    prompt: "Two elegant hands sculpted from glowing golden stardust and ethereal obsidian reaching toward each other in dark space, intertwined by a brilliant glowing double-helix golden thread of fate, sparkling sacred geometry nodes where their energies meet, deep indigo cosmos filled with subtle constellations, emotional resonance, hyper-detailed, cinematic lighting"
  },
  {
    name: "time.jpg",
    aspectRatio: "3:4",
    size: "896x1152",
    prompt: "A grand monumental antique celestial hourglass made of ornate brass gears and Roman numeral rings, filled with glowing golden stardust and luminous micro-galaxies pouring from top to bottom, cosmic dust trails floating in weightless space, dark luxury background with blurred astronomical clockwork, photorealistic textures, 8k resolution, cinematic masterpiece"
  },
  {
    name: "collective.jpg",
    aspectRatio: "3:4",
    size: "896x1152",
    prompt: "A breathtaking mystical cosmic eye formed by a glowing golden spiral galaxy as the iris, obsidian crystalline pupil reflecting the universe, intricate golden neural web filaments spreading into the dark void connecting floating consciousness orbs, sacred visionary art, hyper-detailed, raytraced cinematic illumination"
  },
  {
    name: "face.jpg",
    aspectRatio: "3:4",
    size: "896x1152",
    prompt: "A regal and serene side profile of an ancient oriental sage sculpted from polished black obsidian and porcelain, delicate glowing gold-leaf meridian lines traced along the forehead, temple, and cheekbones, a soft ethereal aura of violet and gold mist surrounding the silhouette, minimalist luxury oriental portrait, hyper-detailed, studio lighting"
  },
  {
    name: "soul_banner.jpg",
    aspectRatio: "16:9",
    size: "1536x1024",
    prompt: "A breathtaking 16:9 cinematic widescreen panorama of a glowing golden soul heart pulsating with celestial energy, surrounded by 12 concentric sacred geometry astrological rings, expanding into deep indigo and violet nebula clouds with floating golden stardust particles, epic cosmic scale, raytraced dark luxury wallpaper, masterpiece"
  }
];

// Reads a response body with a byte cap, so an oversized API reply is cancelled, not buffered.
async function readCapped(res, maxBytes) {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error("API response exceeds size limit");
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString("utf-8");
}

async function callAgnesApi(task) {
  // Native fetch: no shell is involved, so env values can never be interpreted as commands.
  const payload = {
    model: "agnes-image-2.1-flash",
    prompt: `Masterpiece digital art, cinematic lighting, 8k resolution, dark luxury cosmic aesthetic. Deep obsidian black background with rich gold and mystical violet accents. Subject: ${task.prompt}. Photorealistic details, sharp focus, no text, no watermark.`,
    size: task.size,
    extra_body: { response_format: "url" },
  };
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(60000),
  });
  const text = await readCapped(res, 1024 * 1024);
  if (!res.ok) throw new Error(`API HTTP ${res.status}: ${text.slice(0, 300)}`);
  const json = JSON.parse(text);
  const url = json.data?.[0]?.url;
  if (!url) throw new Error("API response error: " + text.slice(0, 300));
  return url;
}

async function downloadFile(url, dest) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || !ALLOWED_DOWNLOAD_HOSTS.has(parsed.hostname)) {
    throw new Error(`Refusing image URL on untrusted host: ${parsed.hostname}`);
  }
  // Redirects are rejected so the host check above cannot be bypassed.
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`Image download HTTP ${res.status}`);
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.toLowerCase().startsWith("image/")) {
    throw new Error(`Image download is not an image (content-type: ${contentType || "missing"})`);
  }
  const declared = Number(res.headers.get("content-length") || 0);
  if (declared > MAX_IMAGE_BYTES) throw new Error("Image exceeds size limit");
  if (!res.body) throw new Error("Image response has no body");

  // Stream with a byte cap so a huge body is cancelled instead of buffered.
  const reader = res.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > MAX_IMAGE_BYTES) {
      await reader.cancel();
      throw new Error("Image exceeds size limit");
    }
    chunks.push(Buffer.from(value));
  }
  const buf = Buffer.concat(chunks);
  if (buf.length < 50000) {
    throw new Error(`Downloaded file too small: ${buf.length} bytes`);
  }
  fs.writeFileSync(dest, buf);
  return buf.length;
}

async function generateSingleWithRetry(task, maxRetries = 4) {
  const outPath = path.join(__dirname, '..', 'public', 'systems', task.name);

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      console.log(`[ATTEMPT ${attempt}/${maxRetries}] Generating ${task.name} with precise prompt...`);
      const imageUrl = await callAgnesApi(task);
      console.log(`[DOWNLOADING] ${task.name}...`);
      const bytes = await downloadFile(imageUrl, outPath);
      const kb = (bytes / 1024).toFixed(1);
      console.log(`✨ [SUCCESS] ${task.name} regenerated (${kb} KB)`);
      return { success: true, kb };
    } catch (e) {
      console.warn(`⚠️ [RETRY] ${task.name} (attempt ${attempt}): ${e.message}`);
      if (attempt < maxRetries) {
        await new Promise(r => setTimeout(r, 3000));
      } else {
        throw e;
      }
    }
  }
}

async function main() {
  console.log("=== 🎨 PRECISION PROMPT REGENERATION FOR 8 ARTWORKS (AGNES 2.1 FLASH) 🎨 ===");
  const summary = [];
  for (const task of tasks) {
    try {
      const res = await generateSingleWithRetry(task);
      summary.push({ File: task.name, Status: "✨ High Quality", Size: `${res.kb} KB` });
    } catch (err) {
      summary.push({ File: task.name, Status: "❌ Failed", Error: err.message });
    }
  }

  console.log("\n=== 🎯 REGENERATION SUMMARY 🎯 ===");
  console.table(summary);
}

main();
