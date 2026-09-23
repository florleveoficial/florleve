import { useEffect, useRef, useState } from "react";
import { ImagePlus, Star, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@florleve/shared/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@florleve/shared/components/ui/dialog";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import { Textarea } from "@florleve/shared/components/ui/textarea";
import { supabase } from "@florleve/shared/integrations/supabase/client";
import { deleteReviewImages, updateAdminReview, type AdminReview, type AdminReviewChanges } from "@/lib/reviews-db";
import { importedFromLabel } from "@/lib/review-import";
import { getErrorMessage, logUnknownError } from "@florleve/shared/lib/utils";
import { cn } from "@florleve/shared/lib/utils";

type PendingPhoto = { key: string; url: string; file?: File; stored: boolean };

function formatDateInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

export function EditReviewModal({
  review,
  open,
  onOpenChange,
  onSaved,
}: {
  review: AdminReview | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (updated: AdminReview) => void;
}) {
  const [customerName, setCustomerName] = useState("");
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState("");
  const [status, setStatus] = useState<"pending" | "approved" | "rejected">("pending");
  const [sourceDate, setSourceDate] = useState("");
  const [createdDate, setCreatedDate] = useState("");
  const [photos, setPhotos] = useState<PendingPhoto[]>([]);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && review) {
      setCustomerName(review.customerName);
      setRating(Math.max(1, Math.min(5, review.rating)));
      setHoverRating(0);
      setComment(review.comment);
      setStatus(
        review.status === "approved" || review.status === "rejected" ? review.status : "pending",
      );
      setSourceDate(review.isImported ? formatDateInput(review.sourceCreatedAt ?? null) : "");
      setCreatedDate(!review.isImported ? formatDateInput(review.createdAt) : "");
      setPhotos(review.photos.map((url, index) => ({ key: `stored-${index}`, url, stored: true })));
      setSaving(false);
    }
  }, [open, review]);

  if (!review) return null;
  const isImported = review.isImported;

  function removePhoto(key: string) {
    setPhotos((current) => {
      const target = current.find((photo) => photo.key === key);
      if (target && !target.stored && target.url.startsWith("blob:")) {
        URL.revokeObjectURL(target.url);
      }
      return current.filter((photo) => photo.key !== key);
    });
  }

  function addFiles(files: FileList | null) {
    if (!files) return;
    const next: PendingPhoto[] = [];
    for (const file of Array.from(files)) {
      if (!file.type.startsWith("image/")) {
        toast.error("Envie apenas imagens.");
        continue;
      }
      if (file.size > 5 * 1024 * 1024) {
        toast.error("Cada imagem deve ter no máximo 5 MB.");
        continue;
      }
      if (photos.length + next.length >= 5) {
        toast.error("Máximo de 5 fotos por avaliação.");
        break;
      }
      next.push({
        key: `new-${Date.now()}-${next.length}`,
        url: URL.createObjectURL(file),
        file,
        stored: false,
      });
    }
    if (next.length) setPhotos((current) => [...current, ...next]);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function handleSave() {
    if (!review) return;
    if (!customerName.trim()) {
      toast.error("Informe o nome do cliente.");
      return;
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      toast.error("Escolha uma nota de 1 a 5.");
      return;
    }
    setSaving(true);
    try {
      // Sobe fotos novas antes de salvar (nada é apagado por abrir o modal).
      const finalUrls: string[] = [];
      for (const photo of photos) {
        if (photo.stored || !photo.file) {
          finalUrls.push(photo.url);
          continue;
        }
        const extension = photo.file.type.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "jpg";
        const path = `${review.id}/${crypto.randomUUID()}.${extension}`;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const storage = (supabase as any).storage.from("review-images");
        const { error } = await storage.upload(path, photo.file, {
          contentType: photo.file.type,
          upsert: false,
        });
        if (error) throw error;
        finalUrls.push(storage.getPublicUrl(path).data.publicUrl);
      }
      // Remove do Storage somente as imagens nossas que saíram da lista.
      const kept = new Set(finalUrls);
      const removed = review.photos.filter((url) => !kept.has(url));
      if (removed.length) await deleteReviewImages(removed);

      const changes: AdminReviewChanges = {
        customer_name: customerName.trim(),
        rating,
        comment: comment.trim(),
        photos: finalUrls,
        status,
      };
      if (isImported) {
        changes.source_created_at = sourceDate
          ? new Date(`${sourceDate}T12:00:00`).toISOString()
          : null;
      } else if (createdDate) {
        changes.created_at = new Date(`${createdDate}T12:00:00`).toISOString();
      }
      await updateAdminReview(review.id, changes, review.productId);
      onSaved({
        ...review,
        customerName: customerName.trim(),
        rating,
        comment: comment.trim(),
        photos: finalUrls,
        status,
        active: status === "approved",
        ...(isImported
          ? { sourceCreatedAt: sourceDate || null }
          : {
              createdAt: createdDate
                ? new Date(`${createdDate}T12:00:00`).toISOString()
                : review.createdAt,
            }),
      } as AdminReview);
      toast.success("Avaliação atualizada com sucesso.");
      onOpenChange(false);
    } catch (error) {
      logUnknownError("review-edit-save", error);
      toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={saving ? () => undefined : onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]">
        <DialogTitle>Editar avaliação</DialogTitle>
        <DialogDescription>
          Altere os campos permitidos. Origem e vínculo de importação nunca mudam por aqui.
        </DialogDescription>

        <div className="mt-4 space-y-4">
          <div>
            <Label>Produto</Label>
            <p className="mt-2 rounded-full bg-[#F7F4FA] px-4 py-2.5 text-sm font-medium text-[#1D1921]">
              {review.productName}
            </p>
          </div>

          <div>
            <Label htmlFor="edit-customer">Cliente / Nome</Label>
            <Input
              id="edit-customer"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="mt-2"
              maxLength={120}
            />
          </div>

          <div>
            <Label>Nota</Label>
            <div className="mt-2 flex items-center gap-1" role="radiogroup" aria-label="Nota">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={rating === value}
                  aria-label={`${value} estrela${value > 1 ? "s" : ""}`}
                  onMouseEnter={() => setHoverRating(value)}
                  onMouseLeave={() => setHoverRating(0)}
                  onFocus={() => setHoverRating(value)}
                  onBlur={() => setHoverRating(0)}
                  onClick={() => setRating(value)}
                  className="rounded p-0.5"
                >
                  <Star
                    className={cn(
                      "size-7 transition-colors",
                      (hoverRating || rating) >= value
                        ? "fill-[#F2B21B] text-[#F2B21B]"
                        : "text-[#C9C5CC]",
                    )}
                  />
                </button>
              ))}
              <span className="ml-2 text-sm font-semibold">
                <span className="text-[#F2B21B]">{rating}</span>
                <span className="text-[#1D1921]">/5</span>
              </span>
            </div>
          </div>

          <div>
            <Label htmlFor="edit-comment">Comentário</Label>
            <Textarea
              id="edit-comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={5}
              maxLength={2000}
              className="mt-2 min-h-[120px]"
            />
          </div>

          <div>
            <Label>Fotos</Label>
            <div className="mt-2 flex flex-wrap gap-2">
              {photos.map((photo) => (
                <div key={photo.key} className="relative">
                  <img
                    src={photo.url}
                    alt="Foto da avaliação"
                    className="size-16 rounded-lg border border-[#F0EAF7] object-cover"
                  />
                  <button
                    type="button"
                    aria-label="Remover imagem"
                    onClick={() => removePhoto(photo.key)}
                    className="absolute -right-2 -top-2 grid size-6 place-items-center rounded-full bg-white text-[#6D7280] shadow hover:text-red-600"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
              {photos.length < 5 ? (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="grid size-16 place-items-center rounded-lg border border-dashed border-[#E3DCEB] bg-[#FAF8FC] text-[#8A6FC9] hover:bg-[#F4EFFA]"
                  aria-label="Adicionar imagem"
                >
                  <ImagePlus className="size-5" />
                </button>
              ) : null}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => addFiles(e.target.files)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="edit-date">{isImported ? "Data da origem" : "Data"}</Label>
              {isImported ? (
                <Input
                  id="edit-date"
                  type="date"
                  value={sourceDate}
                  onChange={(e) => setSourceDate(e.target.value)}
                  className="mt-2"
                />
              ) : (
                <Input
                  id="edit-date"
                  type="date"
                  value={createdDate}
                  onChange={(e) => setCreatedDate(e.target.value)}
                  className="mt-2"
                />
              )}
            </div>
            <div>
              <Label htmlFor="edit-status">Status</Label>
              <select
                id="edit-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as "pending" | "approved" | "rejected")}
                className="mt-2 h-11 w-full rounded-full border border-[#E9E1F1] bg-white px-4 text-sm"
              >
                <option value="pending">Pendente</option>
                <option value="approved">Aprovada</option>
                <option value="rejected">Rejeitada</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Origem</Label>
              <p className="mt-2 rounded-full bg-[#F7F4FA] px-4 py-2.5 text-sm font-medium capitalize text-[#1D1921]">
                {importedFromLabel(review.source) ?? "Clientes"}
              </p>
            </div>
            <div>
              <Label>Comprador verificado</Label>
              <p className="mt-2 rounded-full bg-[#F7F4FA] px-4 py-2.5 text-sm text-[#4B4656]">
                {isImported ? "Não — avaliação importada" : review.verified ? "Sim" : "Não"}
              </p>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button type="button" onClick={() => void handleSave()} disabled={saving}>
              {saving ? "Salvando..." : "Salvar alterações"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
