import { useState } from "react";

export function PaymentBrickFailure({ onRetry }: { onRetry: () => void }) {
  const [retrying, setRetrying] = useState(false);
  return (
    <div className="border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive">
      <p>Não foi possível carregar o pagamento com cartão.</p>
      <button
        type="button"
        className="mt-3 font-semibold underline"
        disabled={retrying}
        onClick={() => {
          setRetrying(true);
          onRetry();
          window.setTimeout(() => setRetrying(false), 250);
        }}
      >
        {retrying ? "Tentando novamente..." : "Tentar novamente"}
      </button>
    </div>
  );
}
