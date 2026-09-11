import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Camera, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Star, ThumbsUp, X } from "lucide-react";
import {
  getProductReviewsPage,
  REVIEWS_PER_PAGE,
  submitProductReview,
  type ProductReview,
  type ProductReviewPage,
  type ProductReviewSummary,
  type ReviewSort,
} from "@/lib/product-reviews";
import { useIsMobile } from "@florleve/shared/hooks/use-mobile";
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

function getPageItems(
  current: number,
  totalPages: number,
  siblings = 2,
  showAllThreshold = 7,
): (number | "ellipsis")[] {
  const total = Math.max(1, totalPages);
  if (total <= showAllThreshold) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  const left = Math.max(1, current - siblings);
  const right = Math.min(total, current + siblings);
  const items: (number | "ellipsis")[] = [];

  if (left > 1) items.push(1);
  if (left > 2) items.push("ellipsis");
  for (let i = left; i <= right; i++) items.push(i);
  if (right < total - 1) items.push("ellipsis");
  if (right < total) items.push(total);

  return items;
}

export function ProductReviewsSection({
  productId,
  initialPage,
  summary,
}: {
  productId: string;
  initialPage: ProductReviewPage;
  summary: ProductReviewSummary;
}) {
  const [reviews, setReviews] = useState<ProductReview[]>(initialPage.reviews);
  const [total, setTotal] = useState(initialPage.total);
  const [totalPages, setTotalPages] = useState(initialPage.totalPages);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<ReviewSort>("recent");
  const [showForm, setShowForm] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const sectionRef = useRef<HTMLElement | null>(null);
  const skipFetchRef = useRef(true);
  const skipScrollRef = useRef(true);
  const requestSeq = useRef(0);
  const isMobile = useIsMobile();

  // Produto mudou (navegação produto→produto mantém o componente montado):
  // volta para a página 1/ordenação padrão e usa os dados já carregados pelo loader.
  // Observação: depende só de productId — `initialPage` vem do loaderData e sua
  // identidade pode variar a cada render; depender dela re-armaria os guards.
  useEffect(() => {
    setPage(1);
    setSort("recent");
    setReviews(initialPage.reviews);
    setTotal(initialPage.total);
    setTotalPages(initialPage.totalPages);
    requestSeq.current += 1;
    setLoading(false);
    skipFetchRef.current = true;
    skipScrollRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId]);

  // Página/ordenação: busca real no Supabase (.range). Só o resultado mais
  // recente vence (race condition-safe). O carregamento inicial vem do loader.
  useEffect(() => {
    if (skipFetchRef.current) {
      skipFetchRef.current = false;
      return;
    }
    const seq = ++requestSeq.current;
    setLoading(true);
    void getProductReviewsPage(productId, page, REVIEWS_PER_PAGE, sort)
      .then((next) => {
        if (requestSeq.current !== seq) return;
        setReviews(next.reviews);
        setTotal(next.total);
        setTotalPages(next.totalPages);
      })
      .catch(() => {
        if (requestSeq.current !== seq) return;
        setReviews([]);
        setTotal(0);
        setTotalPages(1);
      })
      .finally(() => {
        if (requestSeq.current === seq) setLoading(false);
      });
  }, [productId, page, sort]);

  // Scroll suave até o começo da seção ao trocar de página (não no primeiro carregamento).
  useEffect(() => {
    if (skipScrollRef.current) {
      skipScrollRef.current = false;
      return;
    }
    sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [page]);

  const goToPage = (p: number) => setPage(p);
  const pageItems = getPageItems(page, totalPages, isMobile ? 1 : 2);

  return (
    <section
      id="avaliacoes-produto"
      ref={sectionRef}
      className="mt-12 scroll-mt-24 min-w-0 font-sans"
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
              {summary.average.toFixed(1).replace(".", ",")}
              <span className="text-xl text-[#1D1921]">/5</span>
            </p>
            <Stars
              rating={Math.round(summary.average)}
              large
              className="mt-1 w-full items-center justify-center gap-1"
            />
            <p className="mt-1 text-sm text-[#6D6473]">De {summary.total} avaliações</p>
          </div>
          <div className="space-y-2">
            {summary.distribution.map(({ rating, count }) => (
              <div
                key={rating}
                className="grid grid-cols-[32px_minmax(0,1fr)_36px] items-center gap-2 text-sm"
              >
                <span>{rating} ★</span>
                <div className="h-3 overflow-hidden rounded-full bg-[#E2E2E2]">
                  <div
                    className="h-full rounded-full bg-[#FBBF24]"
                    style={{ width: `${summary.total ? (count / summary.total) * 100 : 0}%` }}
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
                setPage(1);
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
        {total > 0 ? (
          <div className={cn("mt-6 space-y-4 transition-opacity", loading && "opacity-60")}>
            {reviews.map((review) => (
              <ReviewCard key={review.id} review={review} onImageClick={setLightbox} />
            ))}
            {totalPages > 1 ? (
              <nav aria-label="Paginação das avaliações" className="pt-2">
                <ul className="flex items-center justify-center gap-1 sm:gap-1.5">
                  {/* Anterior */}
                  <li>
                    <button
                      type="button"
                      onClick={() => goToPage(page - 1)}
                      disabled={page <= 1}
                      aria-label="Página anterior"
                      className="inline-flex h-8 items-center gap-1 rounded-full border border-[#D9D1E3] px-2 text-sm text-[#6D6473] transition-colors hover:bg-[#F6F1FB] hover:text-[#6D28D9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D28D9] disabled:pointer-events-none disabled:opacity-40 sm:h-9 sm:px-2.5"
                    >
                      <ChevronLeft className="size-4 shrink-0" aria-hidden="true" />
                      <span className="hidden sm:inline">Anterior</span>
                    </button>
                  </li>

                  {/* Números */}
                  {pageItems.map((item, index) =>
                    item === "ellipsis" ? (
                      <li key={`e-${index}`}>
                        <span
                          aria-hidden="true"
                          className="inline-flex size-8 items-center justify-center text-sm text-[#6D6473] sm:size-9"
                        >
                          …
                        </span>
                      </li>
                    ) : (
                      <li key={item}>
                        <button
                          type="button"
                          onClick={() => goToPage(item)}
                          aria-current={item === page ? "page" : undefined}
                          aria-label={`Página ${item}`}
                          className={cn(
                            "inline-flex size-8 items-center justify-center rounded-full text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D28D9] sm:size-9",
                            item === page
                              ? "bg-[#6D28D9] text-white shadow-sm"
                              : "text-[#6D6473] hover:bg-[#F6F1FB] hover:text-[#6D28D9]",
                          )}
                        >
                          {item}
                        </button>
                      </li>
                    ),
                  )}

                  {/* Próxima */}
                  <li>
                    <button
                      type="button"
                      onClick={() => goToPage(page + 1)}
                      disabled={page >= totalPages}
                      aria-label="Próxima página"
                      className="inline-flex h-8 items-center gap-1 rounded-full border border-[#D9D1E3] px-2 text-sm text-[#6D6473] transition-colors hover:bg-[#F6F1FB] hover:text-[#6D28D9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D28D9] disabled:pointer-events-none disabled:opacity-40 sm:h-9 sm:px-2.5"
                    >
                      <span className="hidden sm:inline">Próxima</span>
                      <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
                    </button>
                  </li>
                </ul>
              </nav>
            ) : null}
            <p className="pt-1 text-center">
              <Link
                to="/avaliacoes"
                className="text-sm font-medium text-[#6D28D9] underline decoration-[#6D28D9]/40 underline-offset-4 transition-colors hover:text-[#5B21B6] hover:decoration-[#6D28D9]"
              >
                Ver todas as avaliações
              </Link>
            </p>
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