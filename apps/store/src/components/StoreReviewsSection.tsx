import { useState, type FormEvent } from "react";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { submitStoreReview, type StoreReview } from "@florleve/shared/lib/store-reviews-db";
import { Button } from "@florleve/shared/components/ui/button";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import { Textarea } from "@florleve/shared/components/ui/textarea";

export function StoreReviewsSection({ reviews }: { reviews: StoreReview[] }) {
  const [showForm, setShowForm] = useState(false);
  const visibleReviews = reviews.filter((review) => review.comment.trim()).slice(0, 4);

  return (
    <section className="bg-[#FFFDFC] py-12 sm:py-16">
      <div className="container-page">
        <div className="mx-auto max-w-2xl text-center">
          <p className="eyebrow">Quem compra recomenda</p>
          <h2 className="mt-2 text-3xl text-[#28232E] sm:text-4xl">Avaliações</h2>
          <div className="mt-4 flex flex-col items-center gap-1">
            <div className="flex items-center gap-2">
              <RatingStars rating={4.8} />
              <span className="text-sm font-semibold text-[#4B4656]">
                <span className="font-bold text-[#F2B21B]">4,8</span> de 5
              </span>
            </div>
            <p className="text-xs text-[#8A8299]">Baseado nas avaliações dos nossos clientes</p>
          </div>
        </div>

        {visibleReviews.length ? (
          <div className="mx-auto mt-7 flex max-w-[600px] flex-col gap-4 lg:grid lg:max-w-none lg:grid-cols-3 lg:gap-5">
            {visibleReviews.map((review) => (
              <StoreReviewItem key={review.id} review={review} />
            ))}
          </div>
        ) : (
          <p className="mx-auto mt-8 max-w-xl text-center text-sm text-[#746C7C]">
            Ainda não há avaliações publicadas. Seja a primeira a avaliar.
          </p>
        )}

        <div className="mt-9 text-center">
          <Button
            type="button"
            variant="outline"
            className="rounded-xl border-[#DDD6FE] text-[#6D28D9] hover:bg-[#F8F3FF]"
            onClick={() => setShowForm((current) => !current)}
          >
            {showForm ? "Fechar formulário" : "Avaliar a Flor Leve"}
          </Button>
        </div>

        {showForm ? <StoreReviewForm onSuccess={() => setShowForm(false)} /> : null}
      </div>
    </section>
  );
}

function StoreReviewItem({ review }: { review: StoreReview }) {
  const rating = Math.max(1, Math.min(5, review.rating));
  return (
    <article className="w-full rounded-2xl border border-[#F0E8F7] bg-white p-5 shadow-[0_4px_18px_rgba(40,35,46,0.04)] sm:p-6 lg:min-h-[250px]">
      <div className="flex items-start gap-3">
        <div
          className="grid size-11 shrink-0 place-items-center rounded-full bg-[#F6F1FB] text-sm font-semibold text-[#6D28D9]"
          aria-label={`Avatar de ${review.customerName}`}
        >
          {reviewInitials(review.customerName)}
        </div>
        <div className="min-w-0">
          <p className="font-semibold leading-5 text-[#28232E]">{review.customerName}</p>
          <div className="mt-1 flex items-center gap-2">
            <RatingStars rating={rating} />
            <span className="sr-only">{rating} de 5 estrelas</span>
          </div>
          <p className="mt-1 text-xs font-medium text-[#6D28D9]">Compra verificada ✓</p>
        </div>
      </div>
      <blockquote className="mt-5 max-w-prose text-left text-sm leading-6 text-[#4B4656] sm:text-[15px]">
        {review.comment}
      </blockquote>
    </article>
  );
}

function RatingStars({ rating }: { rating: number }) {
  const percentage = `${Math.max(0, Math.min(5, rating)) * 20}%`;
  return (
    <span className="relative inline-flex text-[#E5E0EB]" aria-hidden="true">
      <span className="flex">
        {Array.from({ length: 5 }, (_, index) => (
          <Star key={index} className="size-6" />
        ))}
      </span>
      <span
        className="absolute inset-y-0 left-0 flex overflow-hidden text-[#F2B21B]"
        style={{ width: percentage }}
      >
        {Array.from({ length: 5 }, (_, index) => (
          <Star key={index} className="size-6 shrink-0" fill="currentColor" />
        ))}
      </span>
    </span>
  );
}

function reviewInitials(name: string): string {
  return name.trim().charAt(0).toUpperCase() || "C";
}

function StoreReviewForm({ onSuccess }: { onSuccess: () => void }) {
  const [customerName, setCustomerName] = useState("");
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (website) return;
    if (!rating) {
      toast.error("Escolha uma nota de 1 a 5 estrelas.");
      return;
    }

    setSubmitting(true);
    try {
      await submitStoreReview({ customerName, rating, comment, email });
      toast.success("Obrigada pela sua avaliação! Ela foi enviada para análise.");
      setCustomerName("");
      setRating(0);
      setComment("");
      setEmail("");
      onSuccess();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível enviar sua avaliação.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      className="mx-auto mt-9 max-w-2xl space-y-5 rounded-2xl border border-[#EDE9FE] bg-white p-5 text-left shadow-[0_8px_25px_rgba(109,40,217,0.05)] sm:p-7"
      onSubmit={(event) => void handleSubmit(event)}
    >
      <div>
        <h3 className="text-xl font-semibold text-[#28232E]">Avalie sua experiência</h3>
      </div>

      <div className="space-y-2">
        <Label htmlFor="store-review-name">Seu nome *</Label>
        <Input
          id="store-review-name"
          value={customerName}
          onChange={(event) => setCustomerName(event.target.value)}
          maxLength={60}
          minLength={2}
          required
          placeholder="Como podemos chamar você?"
        />
      </div>

      <div className="space-y-2">
        <Label>Sua avaliação *</Label>
        <div className="flex gap-1" role="radiogroup" aria-label="Sua nota">
          {Array.from({ length: 5 }, (_, index) => {
            const value = index + 1;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-label={`${value} estrela${value > 1 ? "s" : ""}`}
                aria-checked={rating === value}
                onClick={() => setRating(value)}
                className="rounded-md p-1 transition hover:bg-[#FEF3C7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
              >
                <Star
                  className={`size-7 ${
                    value <= rating ? "fill-[#F2B21B] text-[#F2B21B]" : "text-[#C9C5CC]"
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="store-review-comment">Conte como foi sua experiência *</Label>
        <Textarea
          id="store-review-comment"
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          minLength={10}
          maxLength={600}
          required
          rows={5}
          placeholder="Escreva sua avaliação..."
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="store-review-email">E-mail (opcional)</Label>
        <Input
          id="store-review-email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          type="email"
          placeholder="voce@email.com"
        />
      </div>

      <div className="absolute -left-[10000px] h-px w-px overflow-hidden" aria-hidden="true">
        <Label htmlFor="store-review-website">Website</Label>
        <Input
          id="store-review-website"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(event) => setWebsite(event.target.value)}
        />
      </div>

      <Button type="submit" disabled={submitting} className="h-12 rounded-xl px-7 font-bold">
        {submitting ? "Enviando..." : "Enviar avaliação"}
      </Button>
    </form>
  );
}
