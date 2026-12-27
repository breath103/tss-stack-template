import type { ApiRoutes } from "@backend/api";
import type { ResultOf } from "@kurtlee/result.ts";
import { createRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { ApiClient, type ApiFailure } from "../../lib/api-client";
import { useApiErrorMessage } from "../../lib/api-error-message";
import { rootRoute } from "../__root";

const api = new ApiClient<ApiRoutes>();

export const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: Home,
});

function Home() {
  const [health, setHealth] = useState<ResultOf<typeof api.fetch<"/api/health", "GET">>["success"] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [echoResult, setEchoResult] = useState<ResultOf<typeof api.fetch<"/api/echo/:id", "POST">>["success"] | null>(
    null
  );
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const errorMessage = useApiErrorMessage();

  useEffect(() => {
    void api.fetch("/api/health", "GET").then(result => result.switch(setHealth, setFailure));

    void api
      .fetch("/api/hello", "GET", { query: { name: "TypeSafe" } })
      .then(result => result.switch(hello => setMessage(hello.message), setFailure));

    void api
      .fetch("/api/echo/:id", "POST", {
        params: { id: "test-123" },
        body: {
          message: "Hello from frontend!",
          count: 42,
          complexPayload: {
            tuple: ["String", 1, 2, 3],
          },
        },
      })
      .then(result => result.switch(setEchoResult, setFailure));
  }, []);

  return (
    <div className="mx-auto max-w-4xl space-y-8 p-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">TSS Stack Template</h1>
        <p className="mt-1 text-gray-600">Type-Safe Full Serverless Stack</p>
      </div>

      {failure !== null && <p className="rounded-lg bg-red-50 p-4 text-red-700">{errorMessage(failure)}</p>}

      <section className="rounded-lg bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-xl font-semibold text-gray-800">Frontend Env</h2>
        <pre className="overflow-auto rounded-sm bg-gray-100 p-4 text-sm">
          {JSON.stringify(
            {
              REQUIRED_FOO: process.env.REQUIRED_FOO,
              OPTIONAL_FOO: process.env.OPTIONAL_FOO,
            },
            null,
            2
          )}
        </pre>
      </section>

      <section className="rounded-lg bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-xl font-semibold text-gray-800">Backend Health</h2>
        {health ? (
          <pre className="overflow-auto rounded-sm bg-gray-100 p-4 text-sm">{JSON.stringify(health, null, 2)}</pre>
        ) : (
          <p className="text-gray-500">Loading...</p>
        )}
      </section>

      <section className="rounded-lg bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-xl font-semibold text-gray-800">API Response</h2>
        {message ? <p className="text-gray-700">{message}</p> : <p className="text-gray-500">Loading...</p>}
      </section>

      <section className="rounded-lg bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-xl font-semibold text-gray-800">Echo Test (POST with params + body)</h2>
        {echoResult ? (
          <pre className="overflow-auto rounded-sm bg-gray-100 p-4 text-sm">{JSON.stringify(echoResult, null, 2)}</pre>
        ) : (
          <p className="text-gray-500">Loading...</p>
        )}
      </section>
    </div>
  );
}
