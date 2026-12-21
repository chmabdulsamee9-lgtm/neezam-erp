// Uploads of videos and pictures to the ad account, many at once in one list (user 2026-12-22). One file travels at a time (the
// worker holds a whole video in memory); Meta's processing of the earlier ones goes on meanwhile. The list lives in the wizard, so
// closing the media window does not stop it.
import { useCallback, useEffect, useRef, useState } from "react";
import { amError, uploadImage, uploadVideo, waitForVideo } from "../../lib/metaAm";

export const isVideo = (f) => f.type.startsWith("video/") || /\.(mov|mp4|m4v)$/i.test(f.name);
const isImage = (f) => /^image\/(jpeg|png)$/.test(f.type) || /\.(jpe?g|png)$/i.test(f.name);
const MAX = 95 * 1024 * 1024;
const LIVE = ["wait", "up", "process"];

/** onReady(media) is called for every file that is ready to use */
export default function useMediaUploads(storeId, onReady) {
  const [jobs, setJobs] = useState([]); // { id, name, size, video, state: wait | up | process | done | error, p, error }
  const all = useRef([]), queue = useRef([]), busy = useRef(false), seq = useRef(0);
  const ready = useRef(onReady);
  useEffect(() => { ready.current = onReady; });

  const patch = useCallback((id, x) => { all.current = all.current.map((j) => (j.id === id ? { ...j, ...x } : j)); setJobs(all.current); }, []);

  const pump = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    while (queue.current.length) {
      const { id, file } = queue.current.shift();
      const bad = (d) => patch(id, { state: "error", error: amError(d) || "Upload nahi hui" });
      patch(id, { state: "up", p: 0 });
      try {
        if (isVideo(file)) {
          const up = await uploadVideo(storeId, file, (p) => patch(id, { p }));
          if (up.error || !up.video_id) { bad(up); continue; }
          patch(id, { state: "process", p: null });
          waitForVideo(storeId, up.video_id, (d) => d.processing != null && patch(id, { p: d.processing / 100 })).then((v) => {
            if (v.error) { bad(v); return; }
            patch(id, { state: "done", p: 1 });
            ready.current({ kind: "video", id: String(up.video_id), thumbnail_url: v.thumbnail_url, name: file.name, length: v.length });
          }).catch((e) => bad({ error: String(e?.message || e) }));
        } else {
          patch(id, { p: null });
          const d = await uploadImage(storeId, file);
          if (d.error || !d.image_hash) { bad(d); continue; }
          patch(id, { state: "done", p: 1 });
          ready.current({ kind: "image", hash: d.image_hash, url: d.url, name: file.name });
        }
      } catch (e) { bad({ error: String(e?.message || e) }); }
    }
    busy.current = false;
  }, [storeId, patch]);

  const add = useCallback((files) => {
    for (const file of [...(files || [])]) {
      // the same file chosen twice is uploaded once
      if (all.current.some((j) => j.name === file.name && j.size === file.size && j.state !== "error")) continue;
      const id = ++seq.current, video = isVideo(file);
      const error = !video && !isImage(file) ? "Sirf MP4, MOV, JPG ya PNG" : video && file.size > MAX ? "95 MB se bari hai" : null;
      all.current = [...all.current.filter((j) => !(j.name === file.name && j.size === file.size)), { id, name: file.name, size: file.size, video, file, state: error ? "error" : "wait", p: null, error }];
      if (!error) queue.current.push({ id, file });
    }
    setJobs(all.current);
    pump();
  }, [pump]);

  const remove = useCallback((id) => { all.current = all.current.filter((j) => j.id !== id); setJobs(all.current); }, []);
  const retry = useCallback((id) => { const j = all.current.find((y) => y.id === id); if (j) { remove(id); add([j.file]); } }, [add, remove]);

  return { jobs, add, remove, retry, active: jobs.filter((j) => LIVE.includes(j.state)).length };
}
