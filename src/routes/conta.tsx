import { useEffect, useState } from "react";
import {
  createFileRoute,
  Link,
  Navigate,
  Outlet,
  useRouterState,
  useSearch,
} from "@tanstack/react-router";
import { Check, Heart, LogOut, MapPin, Package, ShieldCheck, Truck, User } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { GoogleButton } from "@/components/GoogleButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/conta")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Minha conta — Flor Leve" },
      {
        name: "description",
        content:
          "Entre na sua conta Flor Leve ou crie seu cadastro para acompanhar pedidos, dados e endereços.",
      },
      { property: "og:title", content: "Minha conta — Flor Leve" },
      {
        property: "og:description",
        content: "Acesse sua área de cliente Flor Leve: pedidos, dados, endereços e favoritos.",
      },
    ],
  }),
  component: ContaPage,
});

function Divider() {
  return (
    <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      ou
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

function AuthPanel() {
  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [pending, setPending] = useState<string | null>(null);

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) {
      toast.error("E-mail ou senha inválidos.");
      return;
    }
    toast.success("Bem-vinda de volta!");
  };

  const signUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      toast.error("A senha precisa ter ao menos 8 caracteres.");
      return;
    }
    if (password !== confirm) {
      toast.error("As senhas não conferem.");
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/conta`,
        data: { first_name: firstName.trim(), last_name: lastName.trim() },
      },
    });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    if (!data.session) {
      setPending(email.trim());
      return;
    }
    toast.success("Conta criada com sucesso!");
  };

  const forgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/redefinir-senha`,
    });
    setBusy(false);
    if (error) {
      toast.error("Não foi possível enviar o e-mail de recuperação.");
      return;
    }
    toast.success("Enviamos um link de recuperação para o seu e-mail.");
    setMode("login");
  };

  if (pending) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-border bg-card p-8 text-center">
        <h1 className="font-display text-2xl">Confirme seu e-mail</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Enviamos um link de confirmação para <strong>{pending}</strong>. Clique nele para ativar
          sua conta Flor Leve.
        </p>
        <Button variant="outline" className="mt-6 rounded-full" onClick={() => setPending(null)}>
          Voltar
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md rounded-3xl border border-border bg-card p-6 sm:p-8">
      {mode === "forgot" ? (
        <>
          <h1 className="font-display text-2xl">Esqueci minha senha</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Informe seu e-mail e enviaremos um link para criar uma nova senha.
          </p>
          <form onSubmit={forgot} className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="forgot-email">E-mail</Label>
              <Input
                id="forgot-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@email.com"
              />
            </div>
            <Button type="submit" className="w-full rounded-full" disabled={busy}>
              Enviar link de recuperação
            </Button>
          </form>
          <button
            type="button"
            className="mt-4 w-full text-sm text-primary hover:underline"
            onClick={() => setMode("login")}
          >
            Voltar para o login
          </button>
        </>
      ) : mode === "login" ? (
        <>
          <h1 className="font-display text-2xl">Entrar</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Acesse sua conta Flor Leve para acompanhar pedidos e favoritos.
          </p>
          <form onSubmit={signIn} className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="login-email">E-mail</Label>
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@email.com"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="login-password">Senha</Label>
              <Input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>
            <button
              type="button"
              className="text-sm text-primary hover:underline"
              onClick={() => setMode("forgot")}
            >
              Esqueci minha senha
            </button>
            <Button type="submit" className="w-full rounded-full" disabled={busy}>
              Entrar
            </Button>
          </form>
          <div className="my-5">
            <Divider />
          </div>
          <GoogleButton />
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Ainda não tem conta?{" "}
            <button
              type="button"
              className="font-medium text-primary hover:underline"
              onClick={() => setMode("signup")}
            >
              Criar conta
            </button>
          </p>
        </>
      ) : (
        <>
          <h1 className="font-display text-2xl">Criar conta</h1>
          <p className="mt-2 text-sm text-muted-foreground">Leva menos de um minuto. 🌸</p>
          <form onSubmit={signUp} className="mt-6 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="first-name">Nome</Label>
                <Input
                  id="first-name"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="last-name">Sobrenome</Label>
                <Input
                  id="last-name"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="signup-email">E-mail</Label>
              <Input
                id="signup-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="signup-password">Senha</Label>
              <Input
                id="signup-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="signup-confirm">Confirmar senha</Label>
              <Input
                id="signup-confirm"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </div>
            <Button type="submit" className="w-full rounded-full" disabled={busy}>
              Criar minha conta
            </Button>
          </form>
          <div className="my-5">
            <Divider />
          </div>
          <GoogleButton />
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Já tem conta?{" "}
            <button
              type="button"
              className="font-medium text-primary hover:underline"
              onClick={() => setMode("login")}
            >
              Entrar
            </button>
          </p>
        </>
      )}
    </div>
  );
}

type Address = {
  id: string;
  label: string;
  recipient: string;
  zip_code: string;
  street: string;
  number: string;
  complement: string | null;
  district: string;
  city: string;
  state: string;
};

function AddressesSection({ userId }: { userId: string }) {
  const [items, setItems] = useState<Address[]>([]);
  const [form, setForm] = useState({
    label: "Casa",
    recipient: "",
    zip_code: "",
    street: "",
    number: "",
    complement: "",
    district: "",
    city: "",
    state: "",
  });
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const { data } = await supabase
      .from("addresses")
      .select("id, label, recipient, zip_code, street, number, complement, district, city, state")
      .order("created_at", { ascending: true });
    setItems((data as Address[]) ?? []);
  };

  useEffect(() => {
    void load();
  }, [userId]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.from("addresses").insert({ ...form, user_id: userId });
    setBusy(false);
    if (error) {
      toast.error("Não foi possível salvar o endereço.");
      return;
    }
    toast.success("Endereço salvo!");
    setForm({
      label: "Casa",
      recipient: "",
      zip_code: "",
      street: "",
      number: "",
      complement: "",
      district: "",
      city: "",
      state: "",
    });
    void load();
  };

  const remove = async (id: string) => {
    await supabase.from("addresses").delete().eq("id", id);
    void load();
  };

  const field = (key: keyof typeof form, label: string, extra?: string) => (
    <div className={`space-y-2 ${extra ?? ""}`}>
      <Label htmlFor={`addr-${key}`}>{label}</Label>
      <Input
        id={`addr-${key}`}
        value={form[key]}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
      />
    </div>
  );

  return (
    <div className="space-y-6">
      {items.length ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {items.map((a) => (
            <li key={a.id} className="rounded-2xl border border-border p-4 text-sm">
              <p className="font-medium">{a.label}</p>
              <p className="mt-1 text-muted-foreground">
                {a.recipient} · {a.street}, {a.number}
                {a.complement ? ` — ${a.complement}` : ""}
                <br />
                {a.district} · {a.city}/{a.state} · CEP {a.zip_code}
              </p>
              <button
                type="button"
                className="mt-3 text-xs text-primary hover:underline"
                onClick={() => remove(a.id)}
              >
                Remover
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Você ainda não cadastrou endereços.</p>
      )}

      <form
        onSubmit={add}
        className="grid gap-4 rounded-2xl border border-border p-4 sm:grid-cols-2"
      >
        {field("label", "Apelido do endereço")}
        {field("recipient", "Destinatário")}
        {field("zip_code", "CEP")}
        {field("street", "Rua")}
        {field("number", "Número")}
        {field("complement", "Complemento")}
        {field("district", "Bairro")}
        {field("city", "Cidade")}
        {field("state", "Estado")}
        <div className="sm:col-span-2">
          <Button type="submit" className="rounded-full" disabled={busy}>
            Salvar endereço
          </Button>
        </div>
      </form>
    </div>
  );
}

function DataSection() {
  const { profile, user, refreshProfile } = useAuth();
  const [firstName, setFirstName] = useState(profile?.first_name ?? "");
  const [lastName, setLastName] = useState(profile?.last_name ?? "");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setFirstName(profile?.first_name ?? "");
    setLastName(profile?.last_name ?? "");
    setPhone(profile?.phone ?? "");
  }, [profile]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    const { error } = await supabase.from("profiles").upsert({
      id: user.id,
      first_name: firstName,
      last_name: lastName,
      phone,
      email: user.email ?? null,
    });
    setBusy(false);
    if (error) {
      toast.error("Não foi possível salvar seus dados.");
      return;
    }
    toast.success("Dados atualizados!");
    void refreshProfile();
  };

  return (
    <form onSubmit={save} className="grid max-w-xl gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <Label htmlFor="p-first">Nome</Label>
        <Input id="p-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="p-last">Sobrenome</Label>
        <Input id="p-last" value={lastName} onChange={(e) => setLastName(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="p-email">E-mail</Label>
        <Input id="p-email" value={user?.email ?? ""} disabled />
      </div>
      <div className="space-y-2">
        <Label htmlFor="p-phone">Telefone</Label>
        <Input id="p-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      <div className="sm:col-span-2">
        <Button type="submit" className="rounded-full" disabled={busy}>
          Salvar alterações
        </Button>
      </div>
    </form>
  );
}

function PasswordSection() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next.length < 8) {
      toast.error("A nova senha precisa ter ao menos 8 caracteres.");
      return;
    }
    if (next !== confirm) {
      toast.error("As senhas não conferem.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({
      password: next,
      current_password: current,
    } as never);
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Senha alterada com sucesso!");
    setCurrent("");
    setNext("");
    setConfirm("");
  };

  return (
    <form onSubmit={submit} className="grid max-w-md gap-4">
      <div className="space-y-2">
        <Label htmlFor="cur-pass">Senha atual</Label>
        <Input
          id="cur-pass"
          type="password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="new-pass">Nova senha</Label>
        <Input
          id="new-pass"
          type="password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="new-pass2">Confirmar nova senha</Label>
        <Input
          id="new-pass2"
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
      </div>
      <Button type="submit" className="rounded-full" disabled={busy}>
        Alterar senha
      </Button>
    </form>
  );
}

const TABS = [
  { key: "pedidos", label: "Meus pedidos", icon: Package },
  { key: "dados", label: "Meus dados", icon: User },
  { key: "enderecos", label: "Endereços", icon: MapPin },
  { key: "favoritos", label: "Favoritos", icon: Heart },
  { key: "senha", label: "Alterar senha", icon: ShieldCheck },
] as const;

function AccountArea() {
  const { displayName, user, signOut, isAdmin } = useAuth();
  const showingOrderDetails = useRouterState({
    select: (state) => state.matches.some((match) => match.routeId === "/conta/pedidos/$id"),
  });
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>(() => {
    const requestedTab = new URLSearchParams(window.location.search).get("tab");
    return TABS.some(({ key }) => key === requestedTab)
      ? (requestedTab as (typeof TABS)[number]["key"])
      : "pedidos";
  });

  return (
    <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
      <aside className="space-y-1 rounded-3xl border border-border bg-card p-3">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-sm transition-colors ${
              tab === key ? "bg-primary text-primary-foreground" : "hover:bg-accent"
            }`}
          >
            <Icon className="size-4" />
            {label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => signOut()}
          className="flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-accent"
        >
          <LogOut className="size-4" />
          Sair
        </button>
      </aside>

      <section className="rounded-3xl border border-border bg-card p-6 sm:p-8">
        {showingOrderDetails ? (
          <Outlet />
        ) : (
          <>
            <h1 className="font-display text-2xl">Olá, {displayName}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Acompanhe seus pedidos e consulte as informações da sua conta.
            </p>
            {isAdmin ? (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center rounded-full border border-[#C4B5FD] bg-[#F5F3FF] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6D28D9]">
                  Acesso admin
                </div>
                <Button asChild size="sm" className="rounded-full">
                  <Link to="/admin">Entrar na área admin</Link>
                </Button>
              </div>
            ) : null}

            <div className="mt-8">
              {tab === "pedidos" ? <CustomerOrders userId={user?.id ?? null} /> : null}
              {tab === "dados" ? (
                <div className="space-y-4">
                  <h2 className="font-display text-lg">Meus dados</h2>
                  <DataSection />
                </div>
              ) : null}
              {tab === "enderecos" && user ? (
                <div className="space-y-4">
                  <h2 className="font-display text-lg">Endereços</h2>
                  <AddressesSection userId={user.id} />
                </div>
              ) : null}
              {tab === "favoritos" ? (
                <div className="space-y-3">
                  <h2 className="font-display text-lg">Favoritos</h2>
                  <p className="text-sm text-muted-foreground">
                    Seus favoritos ficam salvos neste navegador e serão vinculados à sua conta em
                    breve.
                  </p>
                  <Button asChild variant="outline" className="rounded-full">
                    <Link to="/favoritos">Ver meus favoritos</Link>
                  </Button>
                </div>
              ) : null}
              {tab === "senha" ? (
                <div className="space-y-4">
                  <h2 className="font-display text-lg">Alterar senha</h2>
                  <PasswordSection />
                </div>
              ) : null}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function CustomerOrders({ userId }: { userId: string | null }) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [orders, setOrders] = useState<
    Array<{
      id: string;
      order_number: string;
      payment_method: string;
      total: number;
      payment_status: string;
      fulfillment_status: string;
      tracking_code: string | null;
      created_at: string;
      order_items: Array<{
        product_name: string;
        variant_name: string | null;
        quantity: number;
        unit_price: number;
      }>;
    }>
  >([]);

  useEffect(() => {
    if (!userId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(false);
    let active = true;
    const load = async () => {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      console.debug("[ORDERS ACCOUNT] auth", {
        expectedUserId: userId,
        authUserId: user?.id ?? null,
        authEmail: user?.email ?? null,
        error: userError?.message ?? null,
      });
      if (userError || !user || user.id !== userId) {
        if (active) {
          setLoadError(true);
          setLoading(false);
        }
        return;
      }
      // The generated client types predate the orders schema.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabase as any).rpc("claim_guest_orders");
      // The customer RLS policy limits this query to the signed-in user.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("orders")
        .select(
          "id, order_number, total, payment_method, payment_status, fulfillment_status, tracking_code, created_at, order_items(product_name, variant_name, quantity, unit_price)",
        )
        .eq("customer_id", userId)
        .order("created_at", { ascending: false });
      if (active) {
        console.debug("[ORDERS ACCOUNT] result", {
          userId: user.id,
          rows: data?.length ?? 0,
          error: error
            ? { message: error.message, code: error.code, details: error.details, hint: error.hint }
            : null,
        });
        if (error) {
          console.error("[ORDERS ACCOUNT ERROR]", error);
          setLoadError(true);
        } else {
          setOrders(data ?? []);
        }
        setLoading(false);
      }
    };
    void load();
    const channel = supabase
      .channel(`customer-orders-${userId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "orders", filter: `customer_id=eq.${userId}` },
        (payload) => {
          const updated = payload.new as Partial<(typeof orders)[number]> & { id: string };
          setOrders((current) =>
            current.map((order) => (order.id === updated.id ? { ...order, ...updated } : order)),
          );
        },
      )
      .subscribe();
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg">Últimos pedidos</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Suas compras mais recentes na Flor Leve.
          </p>
        </div>
        {orders.length > 0 ? (
          <Button
            variant="ghost"
            className="rounded-full text-primary"
            onClick={() => setShowAll((current) => !current)}
          >
            {showAll ? "Mostrar recentes" : "Ver todos"}
          </Button>
        ) : null}
      </div>
      {loading ? (
        <div className="space-y-3" aria-live="polite">
          {[1, 2].map((item) => (
            <div key={item} className="h-40 animate-pulse rounded-2xl bg-muted" />
          ))}
        </div>
      ) : loadError ? (
        <div className="rounded-2xl border border-destructive/20 bg-destructive/5 p-5 text-sm text-destructive">
          Não foi possível carregar seus pedidos.
        </div>
      ) : orders.length === 0 ? (
        <>
          <p className="text-sm text-muted-foreground">Você ainda não tem pedidos por aqui.</p>
          <Button asChild className="rounded-full">
            <Link to="/produtos">Ver produtos</Link>
          </Button>
        </>
      ) : (
        orders.slice(0, showAll ? undefined : 3).map((order) => (
          <article key={order.id} className="rounded-2xl border border-border p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="font-semibold">Pedido #{order.order_number.replace(/^#/, "")}</p>
                <p className="text-xs text-muted-foreground">
                  {new Date(order.created_at).toLocaleDateString("pt-BR")}
                </p>
                <p className="text-sm">
                  {paymentMethodLabel(order.payment_method, order.payment_status)}
                </p>
              </div>
              <div className="text-right">
                <p className="font-semibold">
                  {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
                    order.total,
                  )}
                </p>
                <p
                  className={`text-xs font-semibold ${order.payment_status === "approved" ? "text-emerald-600" : "text-primary"}`}
                >
                  {paymentLabel(order.payment_status)}
                </p>
              </div>
            </div>
            <div className="mt-4 border-t border-border pt-4 text-sm">
              {order.order_items?.slice(0, 2).map((item, index) => (
                <p key={`${order.id}-${index}`}>
                  {item.quantity}x {item.product_name}
                  {item.variant_name ? ` · ${item.variant_name}` : ""}
                </p>
              ))}
              <p className="mt-2 flex items-center gap-2 font-medium text-primary">
                {order.fulfillment_status === "delivered" ? (
                  <Check className="size-4 text-emerald-600" />
                ) : (
                  <Package className="size-4" />
                )}
                Entrega: {fulfillmentLabel(order.fulfillment_status)}
              </p>
              {order.tracking_code ? (
                <p className="text-xs text-muted-foreground">Rastreio: {order.tracking_code}</p>
              ) : null}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild variant="outline" className="rounded-full">
                <Link to="/conta/pedidos/$id" params={{ id: order.id }}>
                  Ver pedido
                </Link>
              </Button>
              {order.tracking_code ? (
                <Button asChild variant="ghost" className="rounded-full text-primary">
                  <a
                    href="https://rastreamento.correios.com.br/app/index.php"
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Truck className="mr-2 size-4" />
                    Rastrear pedido
                  </a>
                </Button>
              ) : null}
              <Button asChild variant="ghost" className="rounded-full text-muted-foreground">
                <a href="mailto:contato@florleve.com.br">Contatar suporte</a>
              </Button>
            </div>
          </article>
        ))
      )}
    </div>
  );
}

function paymentLabel(status: string) {
  return (
    (
      {
        approved: "Pagamento aprovado",
        pending: "Aguardando pagamento",
        rejected: "Pagamento recusado",
        cancelled: "Cancelado",
        refunded: "Reembolsado",
      } as Record<string, string>
    )[status] ?? status
  );
}

function paymentMethodLabel(method: string, status: string) {
  const methodLabel = method === "pix" ? "PIX" : method === "boleto" ? "Boleto" : "Cartão";
  const statusLabel =
    status === "approved"
      ? "Aprovado"
      : status === "pending"
        ? "Aguardando pagamento"
        : status === "rejected"
          ? "Recusado"
          : status === "cancelled"
            ? "Cancelado"
            : status;
  return `${methodLabel} — ${statusLabel}`;
}

function fulfillmentLabel(status: string) {
  return (
    (
      {
        processing: "Em preparo",
        preparing: "Em preparo",
        shipping: "Em entrega",
        shipped: "Em entrega",
        delivered: "Entregue",
      } as Record<string, string>
    )[status] ?? "Em preparo"
  );
}

function ContaPage() {
  const { user, loading } = useAuth();
  // Retorno pós-login do Admin: somente rotas /admin (evita open redirect).
  // Leitura flexível para não tornar `search` obrigatório nas rotas filhas.
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  const redirect = typeof search["redirect"] === "string" ? search["redirect"] : null;
  const safeRedirect = redirect?.startsWith("/admin") ? redirect : null;

  if (!loading && user && safeRedirect) {
    return <Navigate to={safeRedirect} replace />;
  }

  return (
    <div className="container-page pt-3 pb-12 md:py-12">
      {loading ? (
        <p className="text-center text-sm text-muted-foreground">Carregando...</p>
      ) : user ? (
        <AccountArea />
      ) : (
        <AuthPanel />
      )}
    </div>
  );
}
