import { useState, useEffect } from "react";
import { Clock3 } from "lucide-react";

const OFFER_COUNTDOWN_KEY = "florleve.checkout.offer-deadline";
const OFFER_DURATION_MS = 60 * 60 * 1000;

export function OfferCountdownBar() {
  const [remainingMs, setRemainingMs] = useState<number | null>(null);

  useEffect(() => {
    const now = Date.now();
    let storedDeadline = 0;
    try {
      storedDeadline = Number(window.localStorage.getItem(OFFER_COUNTDOWN_KEY));
    } catch {
      storedDeadline = 0;
    }
    let deadline =
      Number.isFinite(storedDeadline) && storedDeadline > now
        ? storedDeadline
        : now + OFFER_DURATION_MS;
    try {
      window.localStorage.setItem(OFFER_COUNTDOWN_KEY, String(deadline));
    } catch {
      // O timer continua funcionando apenas em memória.
    }

    const update = () => {
      const current = Date.now();
      if (current >= deadline) {
        deadline = current + OFFER_DURATION_MS;
        try {
          window.localStorage.setItem(OFFER_COUNTDOWN_KEY, String(deadline));
        } catch {
          // O timer continua funcionando apenas em memória.
        }
        setRemainingMs(OFFER_DURATION_MS);
        return;
      }
      setRemainingMs(deadline - current);
    };

    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const totalSeconds = Math.max(0, Math.floor((remainingMs ?? OFFER_DURATION_MS) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const time = [hours, minutes, seconds].map((unit) => String(unit).padStart(2, "0")).join(":");

  return (
    <div className="flex min-h-10 items-center justify-center gap-1.5 bg-[#EDE9FE] px-3 py-2 text-center text-xs font-medium text-[#3B176D] sm:text-sm">
      <Clock3 className="size-4 shrink-0 text-[#7C3AED]" aria-hidden="true" />
      <span className="inline-flex items-center gap-1.5">
        Oferta termina em <strong className="font-extrabold tracking-wide">{time}</strong>
      </span>
    </div>
  );
}
