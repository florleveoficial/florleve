import { useState, type FormEvent } from "react";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { submitStoreReview, type StoreReview } from "@/lib/store-reviews-db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function StoreReviewsSection({ reviews }: { reviews: StoreReview[] }) {
  const [showForm, setShowForm] = useState(false);
  const visibleReviews = reviews.filter((review) => review.comment.trim()).slice(0, 4);

  return (
    <section className="bg-[#FFFDFC] py-16">
      <div className="container-page">
        <div className="mx-auto max-w-2xl text-center">
          <p className="eyebrow">Quem compra recomenda</p>
          <h2 className="mt-2 text-3xl text-[#28232E] sm:text-4xl">Avaliações</h2>
        </div>

        {visibleReviews.length ? (
          <div className="mx-auto mt-10 grid max-w-6xl grid-cols-1 gap-10 md:grid-cols-3">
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
    <article className="flex flex-col items-center text-center">
      <div
        className="grid size-16 shrink-0 place-items-center rounded-full border-2 border-[#EDE3F7] bg-[#F6F1FB] text-lg font-semibold text-[#6D28D9] shadow-[0_4px_14px_rgba(109,40,217,0.08)]"
        aria-label={`Avatar de ${review.customerName}`}
      >
        {reviewInitials(review.customerName)}
      </div>
      <div
        className="mt-4 flex justify-center gap-1 text-[#EAB308]"
        aria-label={`${rating} de 5 estrelas`}
      >
        {Array.from({ length: 5 }, (_, index) => (
          <Star
            key={index}
            className="size-4"
            fill={index < rating ? "currentColor" : "none"}
            aria-hidden="true"
          />
        ))}
      </div>
      <blockquote className="mt-4 text-sm leading-7 text-[#746C7C] sm:text-base">
        “{review.comment}”
      </blockquote>
      <p className="mt-4 font-semibold text-[#28232E]">{review.customerName}</p>
    </article>
  );
}

function reviewInitials(name: string): string {
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
  return initials || "CL";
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
                className="rounded-md p-1 text-[#EAB308] transition hover:bg-[#FEF3C7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
              >
                <Star className="size-7" fill={value <= rating ? "currentColor" : "none"} />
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
