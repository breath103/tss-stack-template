import { useI18n } from "@ui/i18n/I18nContext";

import type { ApiFailure } from "./api-client";
import dict from "./api-error-message.i18n.json";

/** `(failure) => text` for a failed `api.fetch`: its `type`'s catalog entry, with the failure's
 *  fields substituted for `{field}`. */
export function useApiErrorMessage(): (failure: ApiFailure) => string {
  const messages: Record<ApiFailure["type"], string> = useI18n(dict);
  return failure =>
    Object.entries(failure).reduce(
      (text, [field, value]) => text.replaceAll(`{${field}}`, String(value)),
      messages[failure.type]
    );
}
