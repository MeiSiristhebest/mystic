const path = require('path');
const { generateSingleWithRetry } = require('./lib/agnes-client');

const OUT_DIR = path.join(__dirname, '..', 'public', 'systems');

const tasks = [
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

async function main() {
  console.log("=== 🎨 FINAL 3 PRECISION ARTWORKS (COLLECTIVE, FACE, BANNER) 🎨 ===");
  const summary = [];
  for (const task of tasks) {
    try {
      const res = await generateSingleWithRetry(task, OUT_DIR);
      summary.push({ File: task.name, Status: "✨ High Quality", Size: `${res.kb} KB` });
    } catch (err) {
      summary.push({ File: task.name, Status: "❌ Failed", Error: err.message });
    }
  }

  console.log("\n=== 🎯 REGENERATION SUMMARY 🎯 ===");
  console.table(summary);
}

main();
