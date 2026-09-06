import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import {
  getCorsHeaders,
  jsonResponse,
  createSupabaseClient,
  verifyAdmin,
} from "../_shared/utils.ts";

const BUCKET = "product-images";
const BATCH_SIZE = 10;

function decodeBase64DataUrl(
  dataUrl: string,
): { bytes: Uint8Array; mime: string; ext: string } | null {
  const match = dataUrl.match(/^data:(image\/\w+);base64,(.+)$/);
  if (!match) return null;

  const [, mime, b64] = match;
  const ext = mime.split("/")[1] === "jpeg" ? "jpg" : mime.split("/")[1];

  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { bytes, mime, ext };
}

function storagePath(imageId: string, ext: string): string {
  return `products/${imageId}.${ext}`;
}

serve(async (req: Request) => {
  const cors = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405, cors);
  }

  try {
    const { error: adminError } = await verifyAdmin(req);
    if (adminError) return adminError;

    const supabase = createSupabaseClient();
    const body = await req.json().catch(() => ({}));
    const batchSize = Math.min(Math.max(Number(body.batch_size) || BATCH_SIZE, 1), 50);
    const dryRun = body.dry_run === true;

    const { data: images, error: fetchError } = await supabase
      .from("product_images")
      .select("id, storage_path")
      .like("storage_path", "data:image/%")
      .order("created_at", { ascending: true })
      .limit(batchSize);

    if (fetchError) {
      return jsonResponse({ error: "Failed to fetch images", details: fetchError.message }, 500, cors);
    }

    if (!images || images.length === 0) {
      return jsonResponse({
        processed: 0,
        failed: 0,
        remaining: 0,
        message: "No base64 images remaining to migrate.",
      }, 200, cors);
    }

    const { count: totalRemaining } = await supabase
      .from("product_images")
      .select("id", { count: "exact", head: true })
      .like("storage_path", "data:image/%");

    if (dryRun) {
      return jsonResponse({
        dry_run: true,
        batch_size: images.length,
        total_remaining: totalRemaining ?? 0,
        sample: images.slice(0, 3).map((i) => ({ id: i.id, path_len: i.storage_path.length })),
      }, 200, cors);
    }

    let processed = 0;
    let failed = 0;
    const errors: string[] = [];
    const orphanPaths: string[] = [];

    for (const img of images) {
      try {
        const decoded = decodeBase64DataUrl(img.storage_path);
        if (!decoded) {
          failed++;
          errors.push(`Image ${img.id}: invalid base64 data URL`);
          continue;
        }

        const path = storagePath(img.id, decoded.ext);

        await supabase.from("product_images_legacy_backup").upsert({
          image_id: img.id,
          original_storage_path: img.storage_path,
        }, { onConflict: "image_id" });

        const { error: uploadError } = await supabase.storage
          .from(BUCKET)
          .upload(path, decoded.bytes, {
            contentType: decoded.mime,
            upsert: true,
          });

        if (uploadError) {
          failed++;
          errors.push(`Image ${img.id}: upload failed — ${uploadError.message}`);
          continue;
        }

        const { error: updateError } = await supabase
          .from("product_images")
          .update({ storage_path: path })
          .eq("id", img.id);

        if (updateError) {
          failed++;
          errors.push(`Image ${img.id}: DB update failed — ${updateError.message}`);
          try {
            await supabase.storage.from(BUCKET).remove([path]);
          } catch {
            orphanPaths.push(path);
          }
          continue;
        }

        await supabase
          .from("product_images_legacy_backup")
          .update({ migrated_at: new Date().toISOString() })
          .eq("image_id", img.id);

        processed++;
      } catch (err) {
        failed++;
        errors.push(`Image ${img.id}: ${String(err)}`);
      }
    }

    const { count: newRemaining } = await supabase
      .from("product_images")
      .select("id", { count: "exact", head: true })
      .like("storage_path", "data:image/%");

    return jsonResponse({
      processed,
      failed,
      remaining: newRemaining ?? 0,
      errors: errors.length > 0 ? errors : undefined,
      orphan_paths: orphanPaths.length > 0 ? orphanPaths : undefined,
    }, 200, cors);
  } catch (err) {
    return jsonResponse({ error: "Internal error", details: String(err) }, 500, cors);
  }
});
