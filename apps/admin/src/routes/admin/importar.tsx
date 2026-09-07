import { useState } from "react";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, PageHeader } from "@/components/admin/AdminLayout";
import { Button } from "@florleve/shared/components/ui/button";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import { useAuth } from "@florleve/shared/lib/auth";
import { DROPSHIPPING_ENABLED } from "@florleve/shared/lib/features";
import { getSupplierProvider, parseAliExpressInput } from "@/lib/suppliers";
import { supabase } from "@florleve/shared/integrations/supabase/client";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export const Route = createFileRoute("/admin/importar")({
  ssr: false,
  beforeLoad: () => {
    if (!DROPSHIPPING_ENABLED) throw redirect({ to: "/admin" });
  },
  head: () => ({ meta: [{ title: "Importar produto — Flor Leve Admin" }] }),
  component: ImportPage,
});

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 60) || `importado-${Date.now()}`
  );
}

function ImportPage() {
  const { isAdmin } = useAuth();
  const [input, setInput] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);

  if (!isAdmin) {
    return (
      <AdminLayout>
        <div className="rounded-xl border border-[#FECACA] bg-white p-8 text-center">
          <h1 className="text-lg font-semibold text-[#991B1B]">Acesso restrito</h1>
          <p className="mt-2 text-sm text-[#6B7280]">
            Somente administradores podem importar produtos.
          </p>
        </div>
      </AdminLayout>
    );
  }

  async function importDraft() {
    const parsed = parseAliExpressInput(input);
    if ("error" in parsed) {
      toast.error(parsed.error);
      return;
    }
    const provider = getSupplierProvider("aliexpress");
    if (provider && !provider.capabilities().getProduct) {
      // Sem API oficial: cria rascunho vinculado, sem inventar dados do fornecedor.
    }
    setBusy(true);
    try {
      const { data: supplier } = await db
        .from("suppliers")
        .select("id")
        .eq("slug", "aliexpress")
        .maybeSingle();
      if (!supplier) throw new Error("Fornecedor AliExpress não encontrado.");
      const productTitle = title.trim() || `Produto importado ${parsed.productId}`;
      const { data: product, error: productError } = await db
        .from("products")
        .insert({
          name: productTitle,
          slug: `${slugify(productTitle)}-${parsed.productId}`,
          price: 0,
          cost_price: null,
          stock: 0,
          status: "draft",
        })
        .select("id")
        .single();
      if (productError) throw productError;
      const { error: linkError } = await db.from("supplier_products").insert({
        product_id: product.id,
        supplier_id: supplier.id,
        supplier_product_id: parsed.productId,
        supplier_url: provider?.buyUrl(parsed.productId) ?? input.trim(),
        sync_status: "pending",
        sync_error: "Importação automática indisponível: API do fornecedor não configurada.",
      });
      if (linkError) throw linkError;
      setCreatedId(product.id);
      toast.success(
        "Integração automática com AliExpress ainda não configurada. O produto foi criado como rascunho.",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível importar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminLayout>
      <PageHeader
        title="Importar produto"
        description="Cole a URL ou o ID do produto no AliExpress para criar um rascunho vinculado."
      />
      <div className="max-w-2xl rounded-xl border border-[#ECE7F2] bg-white p-5 shadow-sm sm:p-6">
        <div className="rounded-xl bg-[#FFFBEB] p-3 text-xs leading-relaxed text-[#92400E]">
          Integração automática com AliExpress ainda não configurada. O produto será criado como
          rascunho. Nenhum título, imagem, preço ou estoque será inventado. Complete os dados
          manualmente no editor do produto.
        </div>
        <div className="mt-4">
          <Label>URL ou ID do produto AliExpress</Label>
          <Input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="https://www.aliexpress.com/item/....html ou 100500..."
            className="mt-2"
          />
        </div>
        <div className="mt-4">
          <Label>Título provisório (opcional)</Label>
          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Será ajustado no editor"
            className="mt-2"
          />
        </div>
        <Button onClick={() => void importDraft()} disabled={busy} className="mt-4">
          <Download className="size-4" />
          {busy ? "Importando..." : "Criar rascunho vinculado"}
        </Button>
        {createdId ? (
          <p className="mt-4 text-sm text-[#6D7280]">
            Rascunho criado.{" "}
            <Link
              to="/admin/produtos/$id"
              params={{ id: createdId }}
              className="font-semibold text-[#6D28D9] hover:underline"
            >
              Abrir no editor
            </Link>
          </p>
        ) : null}
      </div>
    </AdminLayout>
  );
}
