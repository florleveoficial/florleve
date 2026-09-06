import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import {
  getCorsHeaders,
  jsonResponse,
  createSupabaseClient,
  verifyAdmin,
} from "../_shared/utils.ts";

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

    const { count: base64Remaining } = await supabase
      .from("product_images")
      .select("id", { count: "exact", head: true })
      .like("storage_path", "data:image/%");

    const { count: migratedCount } = await supabase
      .from("product_images_legacy_backup")
      .select("image_id", { count: "exact", head: true })
      .not("migrated_at", "is", null);

    const { count: totalImages } = await supabase
      .from("product_images")
      .select("id", { count: "exact", head: true });

    const { data: storageList } = await supabase.storage.from("product-images").list("products", {
      limit: 1000,
    });
    const storageCount = storageList?.length ?? 0;

    const { data: sample } = await supabase
      .from("product_images")
      .select("id, storage_path")
      .not("storage_path", "like", "data:image/%")
      .not("storage_path", "like", "http%")
      .limit(5);

    const sampleChecks: Array<{ id: string; accessible: boolean }> = [];
    if (sample) {
      for (const img of sample) {
        const { error } = await supabase.storage.from("product-images").download(img.storage_path);
        sampleChecks.push({
          id: img.id,
          accessible: !error,
        });
      }
    }

    return jsonResponse({
      total_images: totalImages ?? 0,
      base64_remaining: base64Remaining ?? 0,
      migrated_count: migratedCount ?? 0,
      storage_objects: storageCount,
      migration_complete: (base64Remaining ?? 0) === 0,
      sample_checks: sampleChecks,
    }, 200, cors);
  } catch (err) {
    return jsonResponse({ error: "Internal error", details: String(err) }, 500, cors);
  }
});
