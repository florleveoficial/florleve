import { useEffect, useMemo, useState } from "react";
import { Camera, CheckCircle2, ChevronDown, Star, ThumbsUp, X } from "lucide-react";
import {
  submitProductReview,
  type ProductReview,
  type ReviewSort,
} from "@/lib/product-reviews";
import { getReviews } from "@/lib/repositories";
import { cn } from "@florleve/shared/lib/utils";

function Stars({
  rating,
  large = false,
  className,
}: {
  rating: number;
  large?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("flex gap-0.5", className)} aria-label={`${rating} de 5 estrelas`}>
      {Array.from({ length: 5 }, (_, index) => (
        <Star
          key={index}
          className={cn(
            large ? "size-6" : "size-4",
            index < rating ? "fill-[#FBBF24] text-[#FBBF24]" : "text-[#C9C5CC]",
          )}
        />
      ))}
    </span>
  );
}

export function ProductReviewsSection({
  productId,
  initialReviews,
}: {
  productId: string;
  initialReviews: ProductReview[];
}) {
  const [reviews, setReviews] = useState(initialReviews);
  const [sort, setSort] = useState<ReviewSort>("recent");
  const [showForm, setShowForm] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(10);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (sort === "recent") return;
    setLoading(true);
    void getReviews(productId, sort)
      .then(setReviews)
      .finally(() => setLoading(false));
  }, [productId, sort]);

  const distribution = useMemo(
    () =>
      [5, 4, 3, 2, 1].map((rating) => ({
        rating,
        count: reviews.filter((review) => review.rating === rating).length,
      })),
    [reviews],
  );
  const average = useMemo(
    () => (reviews.length ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : 0),
    [reviews],
  );

  return (
    <section
      id="avaliacoes-produto"
      className="mt-12 min-w-0 font-sans"
      aria-labelledby="product-reviews-title"
    >
      <h2
        id="product-reviews-title"
        className="font-sans text-2xl font-bold text-[#1D1921] sm:text-3xl"
      >
        Opiniões dos Clientes
      </h2>
      <div className="mt-3 border-t border-[#E9E1F1] pt-6">
        <div className="grid gap-8 md:grid-cols-[220px_minmax(0,1fr)] md:items-center">
          <div className="text-center">
            <p className="text-5xl font-bold leading-none text-[#FBBF24]">
              {average.toFixed(1).replace(".", ",")}
              <span className="text-xl text-[#1D1921]">/5</span>
            </p>
            <Stars
              rating={Math.round(average)}
              large
              className="mt-1 w-full items-center justify-center gap-1"
            />
            <p className="mt-1 text-sm text-[#6D6473]">De {reviews.length} avaliações</p>
          </div>
          <div className="space-y-2">
            {distribution.map(({ rating, count }) => (
              <div
                key={rating}
                className="grid grid-cols-[32px_minmax(0,1fr)_36px] items-center gap-2 text-sm"
              >
                <span>{rating} ★</span>
                <div className="h-3 overflow-hidden rounded-full bg-[#E2E2E2]">
                  <div
                    className="h-full rounded-full bg-[#FBBF24]"
                    style={{ width: `${reviews.length ? (count / reviews.length) * 100 : 0}%` }}
                  />
                </div>
                <span className="text-right text-[#4B4656]">{count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-7 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="rounded-lg bg-[#363636] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#222]"
          >
            Escreva uma avaliação
          </button>
          <label className="flex items-center gap-2 self-end text-sm font-semibold text-[#1D1921]">
            Ordenar
            <ChevronDown className="size-4 text-[#F59E0B]" />
            <select
              value={sort}
              onChange={(event) => {
                setSort(event.target.value as ReviewSort);
                setVisibleCount(10);
              }}
              className="absolute h-px w-px overflow-hidden opacity-0"
              aria-label="Ordenar avaliações"
            >
              <option value="recent">Mais recentes</option>
              <option value="oldest">Mais antigas</option>
              <option value="highest">Maior nota</option>
              <option value="lowest">Menor nota</option>
              <option value="photos">Com fotos primeiro</option>
            </select>
          </label>
        </div>

        {loading ? <p className="mt-6 text-sm text-[#6D6473]">Carregando avaliações...</p> : null}
        {reviews.length ? (
          <div className="mt-6 space-y-4">
            {reviews.slice(0, visibleCount).map((review) => (
              <ReviewCard key={review.id} review={review} onImageClick={setLightbox} />
            ))}
            {visibleCount < reviews.length ? (
              <button
                type="button"
                onClick={() => setVisibleCount((count) => count + 5)}
                className="w-full rounded-lg border border-[#D9D1E3] px-4 py-3 text-sm font-semibold text-[#6D28D9] hover:bg-[#FAF7FE]"
              >
                Ver mais avaliações
              </button>
            ) : null}
          </div>
        ) : (
          <div className="mt-6 rounded-2xl bg-[#FAFAFA] p-8 text-center text-sm text-[#6D6473]">
            Ainda não há avaliações para este produto.
            <br />
            Seja a primeira pessoa a avaliar.
          </div>
        )}
      </div>
      {showForm ? (
        <ReviewForm
          productId={productId}
          onClose={() => setShowForm(false)}
          onSent={() => setShowForm(false)}
        />
      ) : null}
      {lightbox ? (
        <button
          type="button"
          aria-label="Fechar imagem"
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-5"
        >
          <img
            src={lightbox}
            alt="Foto da avaliação"
            className="max-h-[90vh] max-w-full rounded-xl object-contain"
          />
          <X className="absolute right-5 top-5 size-7 text-white" />
        </button>
      ) : null}
    </section>
  );
}

function ReviewCard({
  review,
  onImageClick,
}: {
  review: ProductReview;
  onImageClick: (url: string) => void;
}) {
  return (
    <article className="min-w-0 overflow-hidden rounded-2xl bg-[#FAFAFA] p-4 shadow-[0_4px_14px_rgba(34,24,46,0.04)] sm:p-5">
      <div className="flex items-center gap-1.5 text-sm font-medium text-[#1D1921]">
        {review.customerName}
        {review.verified ? (
          <span className="inline-flex items-center gap-1 text-xs text-[#4B4656]">
            <CheckCircle2 className="size-3.5 text-[#16A34A]" />
            Verificado
          </span>
        ) : null}
      </div>
      <div className="mt-2">
        <Stars rating={review.rating} />
      </div>
      {review.title ? <h3 className="mt-3 font-semibold text-[#1D1921]">{review.title}</h3> : null}
      <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#2A2432]">
        {review.comment}
      </p>
      {review.photos.length ? (
        <div
          className={cn(
            "mt-4 grid gap-2",
            review.photos.length > 1 ? "grid-cols-2" : "grid-cols-1",
          )}
        >
          {review.photos.map((photo) => (
            <button type="button" key={photo} onClick={() => onImageClick(photo)}>
              <img
                src={photo}
                alt="Foto enviada na avaliação"
                className="h-auto max-h-[420px] w-full rounded-xl object-cover"
              />
            </button>
          ))}
        </div>
      ) : null}
      <div className="mt-4 flex items-center justify-between text-xs text-[#6D6473]">
        <span>{new Date(review.createdAt).toLocaleDateString("pt-BR")}</span>
        <span className="inline-flex items-center gap-1">
          <ThumbsUp className="size-3.5" />
          {review.likes}
        </span>
      </div>
    </article>
  );
}

function ReviewForm({
  productId,
  onClose,
  onSent,
}: {
  productId: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [title, setTitle] = useState("");
  const [comment, setComment] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [validation, setValidation] = useState<Record<string, string>>({});
  async function submit() {
    const nextValidation: Record<string, string> = {};
    if (!rating) nextValidation["rating"] = "Escolha uma nota.";
    if (!name.trim()) nextValidation["name"] = "Informe seu nome.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      nextValidation["email"] = "Informe um e-mail válido.";
    if (!comment.trim()) nextValidation["comment"] = "Informe sua avaliação.";
    setValidation(nextValidation);
    if (Object.keys(nextValidation).length) return;
    setSaving(true);
    setMessage("");
    try {
      await submitProductReview({ productId, name, email, rating, title, comment, files });
      setMessage("Obrigado! Sua avaliação foi enviada para análise.");
      setName("");
      setEmail("");
      setTitle("");
      setComment("");
      setFiles([]);
      setRating(0);
      setValidation({});
      setTimeout(onSent, 1600);
    } catch (error) {
      const details = error as { message?: string; code?: string; details?: string; hint?: string };
      console.error("[PRODUCT REVIEW SUBMIT ERROR]", {
        message: details?.message,
        code: details?.code,
        details: details?.details,
        hint: details?.hint,
      });
      setMessage("Não foi possível enviar sua avaliação. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-4 font-sans">
      <div className="mx-auto mt-8 w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl sm:p-7">
        <div className="flex items-center justify-between">
          <h2 className="font-sans text-xl font-bold">Escreva uma avaliação</h2>
          <button type="button" onClick={onClose} aria-label="Fechar">
            <X className="size-5" />
          </button>
        </div>
        <div className="mt-5 flex gap-1" onMouseLeave={() => setHoverRating(0)}>
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              aria-label={`${value} estrelas`}
              onMouseEnter={() => setHoverRating(value)}
              onClick={() => setRating(value)}
            >
              <Star
                className={cn(
                  "size-8",
                  value <= (hoverRating || rating)
                    ? "fill-[#FFB800] text-[#FFB800]"
                    : "text-[#C9C5CC]",
                )}
              />
            </button>
          ))}
        </div>
        {validation["rating"] ? (
          <p className="mt-1 text-xs text-red-600">{validation["rating"]}</p>
        ) : null}
        <div className="mt-4 grid gap-3">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nome"
            className="rounded-lg border border-[#DED8E6] px-3 py-2.5 text-sm"
          />
          {validation["name"] ? (
            <p className="-mt-2 text-xs text-red-600">{validation["name"]}</p>
          ) : null}
          <input
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            type="email"
            placeholder="E-mail"
            className="rounded-lg border border-[#DED8E6] px-3 py-2.5 text-sm"
          />
          {validation["email"] ? (
            <p className="-mt-2 text-xs text-red-600">{validation["email"]}</p>
          ) : null}
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Título da avaliação (opcional)"
            className="rounded-lg border border-[#DED8E6] px-3 py-2.5 text-sm"
          />
          <textarea
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder="Sua avaliação"
            rows={4}
            className="rounded-lg border border-[#DED8E6] px-3 py-2.5 text-sm"
          />
          {validation["comment"] ? (
            <p className="-mt-2 text-xs text-red-600">{validation["comment"]}</p>
          ) : null}
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-[#CFC5DB] px-3 py-3 text-sm text-[#6D6473]">
            <Camera className="size-4" />
            Adicionar fotos (até 5)
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(event) => setFiles(Array.from(event.target.files ?? []).slice(0, 5))}
            />
          </label>
          {files.length ? (
            <p className="text-xs text-[#6D6473]">{files.length} foto(s) selecionada(s)</p>
          ) : null}
        </div>
        {message ? <p className="mt-4 text-sm text-[#4B4656]">{message}</p> : null}
        <button
          type="button"
          disabled={saving}
          onClick={() => void submit()}
          className="mt-5 w-full rounded-lg bg-[#363636] px-4 py-3 text-sm font-semibold uppercase text-white disabled:opacity-50"
        >
          {saving ? "Enviando..." : "Enviar avaliação"}
        </button>
      </div>
    </div>
  );
}
