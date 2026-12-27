import type { ApiErrorBody } from "@backend/types/api-error";
import { type Defined, Result } from "@kurtlee/result.ts";
import { Subject } from "rxjs";

/** Why `ApiClient.fetch` failed. Show it with `useApiErrorMessage`. */
export type ApiFailure = ApiErrorBody | { type: "network_error" };

// Check if a type is never
type IsNever<T> = [T] extends [never] ? true : false;

// Routes shape from backend's ExtractRoutes
// oxlint-disable-next-line local/no-single-use-type -- structural shape used as a generic bound; inlining hurts readability
type Routes = {
  [path: string]: {
    [method: string]: {
      params: unknown;
      query: unknown;
      body: unknown;
      response: unknown;
    };
  };
};

// Build options type based on what the route needs
type FetchOptions<T> = (IsNever<T extends { params: infer P } ? P : never> extends true
  ? unknown
  : { params: T extends { params: infer P } ? P : never }) &
  (IsNever<T extends { query: infer Q } ? Q : never> extends true
    ? unknown
    : { query: T extends { query: infer Q } ? Q : never }) &
  (IsNever<T extends { body: infer B } ? B : never> extends true
    ? unknown
    : { body: T extends { body: infer B } ? B : never });

// Check if options are required
// oxlint-disable-next-line local/no-single-use-type -- multi-line conditional type; inlining hurts readability
type HasRequired<T> =
  IsNever<T extends { params: infer P } ? P : never> extends true
    ? IsNever<T extends { query: infer Q } ? Q : never> extends true
      ? IsNever<T extends { body: infer B } ? B : never> extends true
        ? false
        : true
      : true
    : true;

type ResponseOf<T> = T extends { response: infer R extends Defined } ? R : never;

export const unauthenticated$ = new Subject<void>();
// Carries when the request started, so a reload can ignore responses already in flight.
export const sessionStale$ = new Subject<number>();

// API client class
export class ApiClient<T extends Routes> {
  async fetch<P extends keyof T & string, M extends keyof T[P] & string>(
    ...args: HasRequired<T[P][M]> extends true
      ? [path: P, method: M, options: FetchOptions<T[P][M]>]
      : [path: P, method: M, options?: FetchOptions<T[P][M]>]
  ): Promise<Result<ResponseOf<T[P][M]>, ApiFailure>> {
    const [path, method, options] = args as [
      string,
      string,
      {
        params?: Record<string, string | number>;
        query?: Record<string, unknown>;
        body?: Record<string, unknown>;
      }?,
    ];

    // Replace path params
    let url = path;
    if (options?.params) {
      url = path.replace(/:(\w+)/g, (_, key: string) => {
        const value = options.params![key];
        // oxlint-disable-next-line typescript/no-unnecessary-condition -- runtime safety for missing params
        if (value === undefined) throw new Error(`Missing param: ${key}`);
        return encodeURIComponent(String(value));
      });
    }

    // Add query string
    if (options?.query) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(options.query)) {
        if (value !== undefined && value !== null) {
          params.append(
            key,
            typeof value === "object" ? JSON.stringify(value) : `${value as string | number | boolean}`
          );
        }
      }
      const qs = params.toString();
      if (qs) url += `?${qs}`;
    }

    const startedAt = performance.now();
    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: options?.body ? JSON.stringify(options.body) : undefined,
    }).catch(() => null);
    if (response === null) return Result.failure({ type: "network_error" });

    if (response.status === 401) unauthenticated$.next();
    if (!response.ok) {
      const { error } = (await response.json().catch(() => ({}))) as { error?: string | ApiErrorBody };
      return Result.failure(typeof error === "object" ? error : { type: "http_error" });
    }

    if (response.headers.has("x-session-stale")) sessionStale$.next(startedAt);

    return Result.success((await response.json()) as ResponseOf<T[P][M]>);
  }
}
