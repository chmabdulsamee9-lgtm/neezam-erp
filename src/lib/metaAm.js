// Meta Ads Manager calls (worker meta-am.js). Every call answers { ...data } or { error, meta_message }.
import { supabase } from "../supabase";
import { workerFetch } from "./storeApi";

export const CF_URL = "https://neezam-erp.chmabdulsamee9.workers.dev";

export async function amApi(storeId, path, body = {}) {
  const { data } = await workerFetch(CF_URL, `/meta-am/${path}`, { method: "POST", body: JSON.stringify({ store_id: storeId, ...body }) });
  return data || { error: "network" };
}

/** a readable error line: eNeezam's words, then Meta's own reason */
export const amError = (d) => [d?.error, d?.meta_message].filter(Boolean).join(" — ");

/** a video straight to the ad account (raw body, progress 0..1) */
export async function uploadVideo(storeId, file, onProgress) {
  const { data: { session } } = await supabase.auth.getSession();
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${CF_URL}/meta-am/upload-video?store_id=${encodeURIComponent(storeId)}&name=${encodeURIComponent(file.name)}`);
    xhr.setRequestHeader("Authorization", `Bearer ${session?.access_token}`);
    xhr.setRequestHeader("Content-Type", file.type || "video/mp4");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => { try { resolve(JSON.parse(xhr.responseText)); } catch { resolve({ error: `HTTP ${xhr.status}` }); } };
    xhr.onerror = () => resolve({ error: "Upload beech mein ruk gaya" });
    xhr.send(file);
  });
}

/** an image to the ad account's library (base64) */
export async function uploadImage(storeId, file) {
  const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(file); });
  return amApi(storeId, "upload-image", { bytes: b64, name: file.name });
}

/** waits (up to ~3 min) until Meta has processed a video and made its thumbnail */
export async function waitForVideo(storeId, videoId, onTick) {
  for (let i = 0; i < 60; i++) {
    const d = await amApi(storeId, "video-status", { video_id: videoId });
    onTick?.(d);
    if (d.error) return d;
    if (d.status === "ready" && d.thumbnail_url) return d;
    if (d.status === "error") return { error: "Meta video process nahi kar saka" };
    await new Promise((r) => setTimeout(r, 3000));
  }
  return { error: "Video abhi process ho rahi hai, thori der baad dobara koshish karein" };
}

export const CTA_LABELS = { SHOP_NOW: "Shop now", ORDER_NOW: "Order now", BUY_NOW: "Buy now", LEARN_MORE: "Learn more", GET_OFFER: "Get offer", SIGN_UP: "Sign up", CONTACT_US: "Contact us", SEND_MESSAGE: "Send message", WHATSAPP_MESSAGE: "Send WhatsApp message" };
export const OBJECTIVE_LABELS = { OUTCOME_SALES: "Sales (purchases)", OUTCOME_TRAFFIC: "Traffic", OUTCOME_ENGAGEMENT: "Engagement / WhatsApp", OUTCOME_LEADS: "Leads", OUTCOME_AWARENESS: "Awareness" };
export const DEFAULT_URL_TAGS = "utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}&utm_term={{adset.name}}";
