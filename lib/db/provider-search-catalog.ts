import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.generated";
import type { ProviderMarketplaceCatalog } from "../domain/provider-marketplace";
import { DomainError } from "../domain/errors";
import { recordOperationalEvent, type OperationalEvent } from "../observability";

export class SearchCatalogUnavailableError extends DomainError {
  constructor() { super("Search filters could not be loaded."); }
}

function failureKind(status: number, code: string): OperationalEvent["failureKind"] {
  if (status === 401 || code === "PGRST301" || code === "PGRST302" || code === "PGRST303") return "credentials";
  if (status === 403 || code === "42501") return "permission";
  if (["42P01", "42703", "3F000", "PGRST106", "PGRST200", "PGRST202", "PGRST204", "PGRST205"].includes(code)) return "schema";
  if (status === 0) return "network";
  return "upstream";
}

/** Record only table names, status, and database codes. Never log response text or credentials. */
async function catalogRead<T extends { error: { code: string } | null; status: number }>(
  table: string,
  query: PromiseLike<T>,
): Promise<T> {
  let response: T;
  try {
    response = await query;
  } catch {
    recordOperationalEvent({ event: "provider.catalog.load", outcome: "failure", operation: table, failureKind: "network" });
    throw new SearchCatalogUnavailableError();
  }
  if (response.error) {
    recordOperationalEvent({
      event: "provider.catalog.load", outcome: "failure", operation: table,
      status: response.status, databaseCode: response.error.code,
      failureKind: failureKind(response.status, response.error.code),
    });
    throw new SearchCatalogUnavailableError();
  }
  return response;
}

export async function loadProviderSearchCatalog(client: SupabaseClient<Database>): Promise<ProviderMarketplaceCatalog> {
  const [categories, definitions, states, lgas] = await Promise.all([
    catalogRead("service_categories", client.from("service_categories").select("id,slug,name,description,sort_order").eq("active", true).order("sort_order")),
    catalogRead("service_definitions", client.from("service_definitions").select("id,category_id,slug,name,description").eq("active", true).eq("moderation_status", "APPROVED").order("name")),
    catalogRead("nigeria_states", client.from("nigeria_states").select("code,name,kind").eq("active", true).order("name")),
    catalogRead("nigeria_lgas", client.from("nigeria_lgas").select("code,state_code,name,kind").eq("active", true).order("name")),
  ]);
  return {
    categories: (categories.data || []).map(category => ({
      id: category.id, slug: category.slug, name: category.name, description: category.description || undefined,
      definitions: (definitions.data || []).filter(definition => definition.category_id === category.id).map(definition => ({
        id: definition.id, categoryId: definition.category_id, slug: definition.slug, name: definition.name, description: definition.description || undefined,
      })),
    })).filter(category => category.definitions.length > 0),
    states: (states.data || []).map(state => ({
      code: state.code, name: state.name, kind: state.kind === "FCT" ? "FCT" : "STATE",
      lgas: (lgas.data || []).filter(lga => lga.state_code === state.code).map(lga => ({
        code: lga.code, stateCode: lga.state_code, name: lga.name, kind: lga.kind === "AREA_COUNCIL" ? "AREA_COUNCIL" : "LGA",
      })),
    })),
  };
}
