import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import {
  getCorsHeaders,
  jsonResponse,
  createSupabaseClient,
  verifyAdmin,
} from "../_shared/utils.ts";

const BUCKET = "product-images";

function isStoragePath(path: string): boolean {
  return (
    !path.startsWith("data:") &&
    !path.startsWith("http://") &&
    !path.startsWith("https://") &&
    !path.startsWith("blob:") &&
    !path.startsWith("/")
  );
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
    const batchSize = Math.min(Math.max(Number(body.batch_size) || 10, 1), 50);
    const dryRun = body.dry_run === true;

    const { data: backups, error: fetchError } = await supabase
      .from("product_images_legacy_backup")
      .select("image_id, original_storage_path")
      .is("migrated_at", "not.null")
      .limit(batchSize);

    if (fetchError) {
      return jsonResponse({ error: "Failed to fetch backups", details: fetchError.message }, 500, cors);
    }

    if (!backups || backups.length === 0) {
      return jsonResponse({
        processed: 0,
        message: "No migrated images to rollback.",
      }, 200, cors);
    }

    const { count: totalRollback } = await supabase
      .from("product_images_legacy_backup")
      .select("image_id", { count: "exact", head: true })
      .is("migrated_at", "not.null");

    if (dryRun) {
      return jsonResponse({
        dry_run: true,
        batch_size: backups.length,
        total_to_rollback: totalRollback ?? 0,
      }, 200, cors);
    }

    let processed = 0;
    let failed = 0;
    const errors: string[] = [];
    const orphanPaths: string[] = [];

    for (const backup of backups) {
      try {
        const { data: currentImage, error: readError } = await supabase
          .from("product_images")
          .select("storage_path")
          .eq("id", backup.image_id)
          .single();

        if (readError || !currentImage) {
          failed++;
          errors.push(`Image ${backup.image_id}: could not read current state`);
          continue;
        }

        const currentStoragePath = currentImage.storage_path;

        if (!isStoragePath(currentStoragePath)) {
          failed++;
          errors.push(`Image ${backup.image_id}: current path is not a storage path`);
          continue;
        }

        const { error: updateError } = await supabase
          .from("product_images")
          .update({ storage_path: backup.original_storage_path })
          .eq("id", backup.image_id);

        if (updateError) {
          failed++;
          errors.push(`Image ${backup.image_id}: DB restore failed — ${updateError.message}`);
          continue;
        }

        try {
          const { error: removeError } = await supabase.storage.from(BUCKET).remove([currentStoragePath]);
          if (removeError) {
            orphanPaths.push(currentStoragePath);
          }
        } catch {
          orphanPaths.push(currentStoragePath);
        }

        await supabase
          .from("product_images_legacy_backup")
          .delete()
          .eq("image_id", backup.image_id);

        processed++;
      } catch (err) {
        failed++;
        errors.push(`Image ${backup.image_id}: ${String(err)}`);
      }
    }

    const { count: newRemaining } = await supabase
      .from("product_images_legacy_backup")
      .select("image_id", { count: "exact", head: true })
      .is("migrated_at", "not.null");

    return jsonResponse({
      processed,
      failed,
      remaining_to_rollback: newRemaining ?? 0,
      errors: errors.length > 0 ? errors : undefined,
      orphan_storage_paths: orphanPaths.length > 0 ? orphanPaths : undefined,
    }, 200, cors);
  } catch (err) {
    return jsonResponse({ error: "Internal error", details: String(err) }, 500, cors);
  }
});
