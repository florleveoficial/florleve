import { supabase } from "@florleve/shared/integrations/supabase/client";
import { logUnknownError } from "@florleve/shared/lib/utils";

// Upload de branding (logo/favicon do Admin) para o Supabase Storage.
// Retorna a URL pública estável salva em settings.logo/settings.favicon.
// Nome único por upload (kind + timestamp): a URL muda a cada envio,
// o que invalida o cache agressivo de favicon naturalmente.
export const BRANDING_BUCKET = "branding";
const MAX_FILE_BYTES = 2 * 1024 * 1024;

const EXT_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/x-icon": "ico",
  "image/vnd.microsoft.icon": "ico",
  "image/gif": "gif",
};

export function brandingExtensionFor(file: File): string | null {
  const fromMime = EXT_BY_MIME[file.type.toLowerCase()];
  if (fromMime) return fromMime;
  const nameExt = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (["png", "jpg", "jpeg", "webp", "svg", "ico", "gif"].includes(nameExt)) {
    return nameExt === "jpeg" ? "jpg" : nameExt;
  }
  return null;
}

export async function uploadBrandingFile(file: File, kind: "favicon" | "logo"): Promise<string> {
  const ext = brandingExtensionFor(file);
  if (!ext) {
    throw new Error("Formato inválido. Use PNG, JPG, WEBP, SVG, GIF ou ICO.");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("Imagem muito grande. Use um arquivo de até 2 MB.");
  }
  const path = `${kind}-${Date.now()}.${ext}`;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const storage = (supabase as any).storage.from(BRANDING_BUCKET);
  const { error } = await storage.upload(path, file, {
    contentType: file.type || undefined,
    upsert: false,
  });
  if (error) {
    logUnknownError("branding-upload", error);
    throw new Error("Não foi possível enviar a imagem para o Storage.");
  }
  const { data } = storage.getPublicUrl(path);
  const publicUrl = String(data?.publicUrl ?? "").trim();
  if (!publicUrl) throw new Error("Não foi possível gerar a URL pública da imagem.");
  return publicUrl;
}
