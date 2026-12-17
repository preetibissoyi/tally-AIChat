export const API_BASE =
  import.meta.env.VITE_API_URL?.replace(/\/$/, "") || "http://localhost:3000";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException
    ? error.name === "AbortError"
    : error instanceof Error && error.name === "AbortError";
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  const isFormData =
    typeof FormData !== "undefined" && options.body instanceof FormData;
  if (options.body && !isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

  const data = (await response.json().catch(() => ({}))) as {
    success?: boolean;
    message?: string;
  } & T;

  if (!response.ok) {
    throw new ApiError(data.message || "Request failed", response.status);
  }

  return data;
}

export function sendFormRequest<T>(
  path: string,
  form: FormData,
  options: {
    signal?: AbortSignal;
    onUploadProgress?: (percent: number) => void;
  } = {}
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE}${path}`);
    xhr.withCredentials = true;

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || !options.onUploadProgress) return;
      options.onUploadProgress(
        Math.max(0, Math.min(100, Math.round((event.loaded / event.total) * 100)))
      );
    };

    xhr.onload = () => {
      let data: { success?: boolean; message?: string } & T;
      try {
        data = JSON.parse(xhr.responseText) as { success?: boolean; message?: string } & T;
      } catch {
        data = {} as { success?: boolean; message?: string } & T;
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new ApiError(data.message || "Request failed", xhr.status));
        return;
      }

      resolve(data);
    };

    xhr.onerror = () => {
      reject(new ApiError("Request failed", xhr.status || 0));
    };

    xhr.onabort = () => {
      const error = new DOMException("Aborted", "AbortError");
      reject(error);
    };

    const abort = () => xhr.abort();
    options.signal?.addEventListener("abort", abort, { once: true });
    xhr.send(form);
  });
}
