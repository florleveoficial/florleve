// Components
export { Button } from "./components/ui/button";
export { Input } from "./components/ui/input";
export { Label } from "./components/ui/label";
export { Textarea } from "./components/ui/textarea";
export { Checkbox } from "./components/ui/checkbox";
export { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "./components/ui/dialog";
export { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogAction, AlertDialogCancel } from "./components/ui/alert-dialog";
export { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./components/ui/select";
export { Switch } from "./components/ui/switch";
export { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "./components/ui/accordion";
export { Toaster } from "./components/ui/sonner";
export { Logo } from "./components/Logo";
export { SiteBranding } from "./components/SiteBranding";
export { GlobalPageLoader } from "./components/GlobalPageLoader";
export { AnalyticsTracker } from "./components/AnalyticsTracker";
export { LegalPage } from "./components/LegalPage";
export { ProductTitle } from "./components/ProductTitle";
export { ProductRating } from "./components/ProductRating";
export { VariantColorLabel } from "./components/VariantColorLabel";
export { DescriptionEditor } from "./components/DescriptionEditor";
export { MobileHeaderDivider } from "./components/MobileHeaderDivider";

// Lib
export { AuthProvider, useAuth, ADMIN_EMAIL, isAdminEmail } from "./lib/auth";
export type { Profile } from "./lib/auth";
export { StoreProvider, useStore } from "./lib/store";
export type { CartLine, AddToCartVariant } from "./lib/store";
export { cn, formatCurrency, formatDate } from "./lib/utils";
export { getProductsBySlug, getProductsBySlugs, getRelatedProducts, getCategories, getCategoryBySlug, getAllProducts, searchProducts } from "./lib/catalog-db";
export type { Product, ProductImage, Category, ProductVariant } from "./lib/catalog";
export { getSettings } from "./lib/settings-db";
export { getBanners } from "./lib/banners-db";
export { getStoreReviews } from "./lib/store-reviews-db";
export { getProductVariants } from "./lib/product-variants-db";
export { DROPSHIPPING_ENABLED, DROPSHIPPING_ROUTES } from "./lib/features";
export { updateSiteBranding } from "./lib/site-branding";
export { richTextToPlainText } from "./lib/rich-text";
export { getRouteLoadingConfig } from "./lib/route-loading";

// Integrations
export { supabase } from "./integrations/supabase/client";
export { supabaseAdmin } from "./integrations/supabase/client.server";
export type { Database } from "./integrations/supabase/types";

// Hooks
export { useIsMobile } from "./hooks/use-mobile";
