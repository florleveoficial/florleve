import { createFileRoute } from "@tanstack/react-router";
import { Clock, Instagram, Mail, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/contato")({
  head: () => ({
    meta: [
      { title: "Contato — Flor Leve" },
      {
        name: "description",
        content:
          "Fale com a equipe da Flor Leve: dúvidas sobre produtos, pedidos, trocas e prazos de entrega.",
      },
      { property: "og:title", content: "Contato — Flor Leve" },
      { property: "og:description", content: "Fale com a equipe da Flor Leve." },
    ],
  }),
  component: ContactPage,
});

function ContactPage() {
  return (
    <div className="container-page py-10">
      <header className="max-w-2xl">
        <p className="eyebrow">Estamos por aqui</p>
        <h1 className="mt-1 text-4xl">Fale com a gente</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Dúvidas sobre um produto, pedido ou troca? Responde a gente que retornamos rapidinho.
        </p>
      </header>

      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_20rem]">
        <form
          className="space-y-4 rounded-2xl border border-border bg-card p-6 shadow-soft"
          onSubmit={(e) => {
            e.preventDefault();
            toast.success("Mensagem enviada! Responderemos em breve.");
            (e.currentTarget as HTMLFormElement).reset();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="nome">Nome</Label>
              <Input id="nome" name="nome" required placeholder="Seu nome" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input id="email" name="email" type="email" required placeholder="voce@email.com" />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="assunto">Assunto</Label>
            <Input id="assunto" name="assunto" required placeholder="Sobre o que quer falar?" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="mensagem">Mensagem</Label>
            <Textarea
              id="mensagem"
              name="mensagem"
              required
              rows={6}
              placeholder="Escreva aqui..."
            />
          </div>
          <Button type="submit" size="lg">
            Enviar mensagem
          </Button>
        </form>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
            <h2 className="text-lg">Canais</h2>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li className="flex items-center gap-2">
                <Mail className="size-4" /> contato@florleve.com.br
              </li>
              <li className="flex items-center gap-2">
                <MessageCircle className="size-4" /> WhatsApp de seg. a sex.
              </li>
              <li className="flex items-center gap-2">
                <Instagram className="size-4" /> @florleve
              </li>
            </ul>
          </div>
          <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
            <h2 className="flex items-center gap-2 text-lg">
              <Clock className="size-4" /> Atendimento
            </h2>
            <p className="mt-3 text-sm text-muted-foreground">
              Segunda a sexta, das 9h às 18h.
              <br />
              Sábado, das 9h às 13h.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
