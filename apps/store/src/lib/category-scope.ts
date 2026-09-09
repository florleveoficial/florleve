import { getPublicCategories } from "@florleve/shared/lib/catalog-db";
import { fetchWorkerCategories } from "./worker-api";

// Serializable identity created by beforeLoad for each load, never a global key.
export type CategoryScope = { kind: "category-load" };
type Readers = {
  publicResult?: ReturnType<typeof getPublicCategories>;
  workerResult?: ReturnType<typeof fetchWorkerCategories>;
};
// Weak keys do not retain completed loads; no result is shared across scopes.
const loads = new WeakMap<CategoryScope, Readers>();
export function createCategoryScope(): CategoryScope {
  return { kind: "category-load" };
}
function readers(scope: CategoryScope): Readers {
  let value = loads.get(scope);
  if (!value) { value = {}; loads.set(scope, value); }
  return value;
}
export function getScopedPublicCategories(scope: CategoryScope) {
  return (readers(scope).publicResult ??= getPublicCategories());
}
export function getScopedWorkerCategories(scope: CategoryScope) {
  return (readers(scope).workerResult ??= fetchWorkerCategories());
}
