import { adminDb } from "@/lib/firebase-admin";
import { GoogleGenAI } from "@google/genai";

// Hosts we accept generated images from. The host of a custom AGNES_API_URL is
// also trusted, so self-hosted or regional Agnes deployments keep working.
const ALLOWED_IMAGE_HOSTS = new Set<string>(["apihub.agnes-ai.com", "agnes-ai.com", "storage.googleapis.com"]);
if (process.env.AGNES_API_URL) {
  try {
    ALLOWED_IMAGE_HOSTS.add(new URL(process.env.AGNES_API_URL).hostname);
  } catch {
    // Invalid AGNES_API_URL is reported by the API call itself; keep the default allowlist.
  }
}
// Maximum image size we will buffer.
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export class OracleService {
  /**
   * Fetch cached daily oracle from Cloud Firestore.
   */
  static async getCloudDailyOracle(dateStr: string) {
    if (!adminDb) return null;
    try {
      const docRef = adminDb.collection("daily-oracle").doc(dateStr);
      const snap = await docRef.get();
      if (snap.exists) {
        return snap.data();
      }
      return null;
    } catch (e) {
      console.warn("[ORACLE_SERVICE] Firestore daily oracle read failed:", e);
      return null;
    }
  }

  /**
   * Save generated daily oracle to Cloud Firestore.
   */
  static async saveCloudDailyOracle(dateStr: string, data: any) {
    if (!adminDb) return false;
    try {
      const docRef = adminDb.collection("daily-oracle").doc(dateStr);
      await docRef.set({
        ...data,
        updatedAt: new Date().toISOString(),
      }, { merge: true });
      return true;
    } catch (e) {
      console.warn("[ORACLE_SERVICE] Firestore daily oracle write failed:", e);
      return false;
    }
  }

  /**
   * Generate daily oracle card image with Firebase cache & provider fallback.
   */
  static async generateOracleImage(
    prompt: string,
    aspectRatio: string = "3:4",
    docId: string,
    provider: "gemini" | "agnes" = "agnes"
  ): Promise<{ success: boolean; imageUrl?: string; error?: string }> {
    // 1. Check server-side Firebase cache first
    if (adminDb) {
      try {
        const docRef = adminDb.collection("daily-images").doc(docId);
        const cachedDoc = await docRef.get();
        if (cachedDoc.exists) {
          const data = cachedDoc.data();
          if (data?.imageUrl) {
            return { success: true, imageUrl: data.imageUrl };
          }
        }
      } catch (error) {
        console.warn("[ORACLE_SERVICE] Cache read failed:", error);
      }
    }

    let base64Data = "";

    try {
      if (provider === "agnes") {
        const apiKey = process.env.AGNES_API_KEY;
        if (!apiKey) throw new Error("AGNES_API_KEY is not defined");

        const sizeMap: Record<string, string> = {
          "1:1": "1024x1024",
          "16:9": "1536x1024",
          "9:16": "1024x1536",
          "4:3": "1152x896",
          "3:4": "896x1152",
        };
        const size = sizeMap[aspectRatio] || "1024x1024";
        const agnesApiUrl = (process.env.AGNES_API_URL || "https://apihub.agnes-ai.com/v1").replace(/\/$/, "");

        const response = await fetch(`${agnesApiUrl}/images/generations`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: "agnes-image-2.1-flash",
            prompt: `Masterpiece digital art, cinematic lighting, 8k resolution, dark luxury cosmic aesthetic. Deep obsidian black background with rich gold and mystical violet accents. Subject: ${prompt}. No text, no watermark.`,
            size,
            extra_body: {
              response_format: "url",
            },
          }),
          signal: AbortSignal.timeout(35000),
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`Agnes image generation failed: ${errorText}`);
        }

        const data = await response.json();
        const imageUrl = data.data?.[0]?.url || data.imageUrl;
        if (!imageUrl) {
          throw new Error("No image URL returned from Agnes API");
        }

        // Fetch image as Base64 for persistent rendering
        // Only fetch from the image host we trust, with a timeout and size cap.
        let parsedImageUrl: URL;
        try {
          parsedImageUrl = new URL(imageUrl);
        } catch {
          throw new Error("Generated image URL is invalid");
        }
        if (parsedImageUrl.protocol !== "https:" || !ALLOWED_IMAGE_HOSTS.has(parsedImageUrl.hostname)) {
          throw new Error("Generated image host is not allowed");
        }
        const imgFetch = await fetch(parsedImageUrl.toString(), { signal: AbortSignal.timeout(20000), redirect: "error" });
        if (!imgFetch.ok) {
          throw new Error("Failed to fetch generated image from URL");
        }
        const declaredLength = Number(imgFetch.headers.get("content-length") || 0);
        if (declaredLength > MAX_IMAGE_BYTES) {
          throw new Error("Generated image exceeds size limit");
        }
        // Read incrementally so an oversized body (missing/incorrect Content-Length)
        // is aborted once it crosses the cap, instead of being fully buffered first.
        if (!imgFetch.body) throw new Error("Generated image response has no body");
        const reader = imgFetch.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          received += value.byteLength;
          if (received > MAX_IMAGE_BYTES) {
            await reader.cancel();
            throw new Error("Generated image exceeds size limit");
          }
          chunks.push(value);
        }
        const buffer = Buffer.concat(chunks.map((c) => Buffer.from(c)));
        const contentType = imgFetch.headers.get("content-type") || "image/png";
        if (!contentType.toLowerCase().startsWith("image/")) {
          throw new Error("Generated image response is not an image");
        }
        base64Data = `data:${contentType};base64,${buffer.toString("base64")}`;
      } else {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) throw new Error("GEMINI_API_KEY is not defined");

        const ai = new GoogleGenAI({ apiKey });
        const fullPrompt = `Masterpiece digital art, cinematic lighting, 8k resolution, dark luxury cosmic aesthetic. Deep obsidian black background with rich gold and mystical violet accents. Subject: ${prompt}. No text, no watermark.`;

        const response = await ai.models.generateContent({
          model: "gemini-3.1-flash-image-preview",
          contents: { parts: [{ text: fullPrompt }] },
          config: { imageConfig: { aspectRatio: aspectRatio as any } },
        });

        const part = response.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
        if (!part?.inlineData?.data) {
          throw new Error("No image data received from Gemini");
        }
        const mimeType = part.inlineData.mimeType || "image/png";
        base64Data = `data:${mimeType};base64,${part.inlineData.data}`;
      }

      // Save to Firebase Cache if adminDb is available
      if (adminDb) {
        try {
          const docRef = adminDb.collection("daily-images").doc(docId);
          await docRef.set({
            imageUrl: base64Data,
            prompt,
            aspectRatio,
            createdAt: new Date().toISOString(),
          }, { merge: true });
        } catch (cacheError) {
          console.warn("[ORACLE_SERVICE] Cache write failed:", cacheError);
        }
      }

      return { success: true, imageUrl: base64Data };
    } catch (error: any) {
      console.error(`[IMAGE_GENERATION] Failed for provider ${provider}:`, error.message || error);
      return { success: false, error: error.message || String(error) };
    }
  }
}
