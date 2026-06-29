import http from "node:http";
import { URL } from "node:url";
import {
	type ApiConfig,
	type ApiExportRequest,
	normalizeApiConfigPayload,
	normalizeApiExportRequest,
} from "./config";
import { type ApiJobStore, createApiJobStore } from "./jobStore";

type ListenOptions = {
	host: string;
	port: number;
};

export type RecordlyApiHandlers = {
	getStatus: () => Promise<unknown>;
	listSources: () => Promise<unknown[]>;
	setConfig: (config: ApiConfig) => Promise<unknown>;
	startRecording: (request?: unknown) => Promise<unknown>;
	stopRecording: () => Promise<unknown>;
	exportRecording: (request: ApiExportRequest) => Promise<unknown>;
};

export type RecordlyApiServerOptions = {
	token: string | null;
	handlers: RecordlyApiHandlers;
	jobStore?: ApiJobStore;
};

function jsonResponse(response: http.ServerResponse, status: number, body: unknown) {
	response.writeHead(status, {
		"content-type": "application/json; charset=utf-8",
		"cache-control": "no-store",
	});
	response.end(JSON.stringify(body));
}

function readBody(request: http.IncomingMessage): Promise<unknown> {
	return new Promise((resolve, reject) => {
		const chunks: Buffer[] = [];
		request.on("data", (chunk) => {
			chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
		});
		request.on("end", () => {
			const raw = Buffer.concat(chunks).toString("utf-8").trim();
			if (!raw) {
				resolve({});
				return;
			}
			try {
				resolve(JSON.parse(raw));
			} catch (error) {
				reject(error);
			}
		});
		request.on("error", reject);
	});
}

function isAuthorized(token: string | null, request: http.IncomingMessage) {
	if (!token) {
		return true;
	}
	return request.headers.authorization === `Bearer ${token}`;
}

export function createRecordlyApiServer({
	token,
	handlers,
	jobStore = createApiJobStore({ idPrefix: "api" }),
}: RecordlyApiServerOptions) {
	let url: string | null = null;

	function runJob(kind: string, task: () => Promise<unknown>) {
		const job = jobStore.create(kind);
		void Promise.resolve()
			.then(() => {
				jobStore.markRunning(job.id);
				return task();
			})
			.then((result) => {
				jobStore.markSucceeded(job.id, result);
			})
			.catch((error) => {
				jobStore.markFailed(job.id, error);
			});
		return job;
	}

	const server = http.createServer(async (request, response) => {
		try {
			if (!isAuthorized(token, request)) {
				jsonResponse(response, 401, { error: "unauthorized" });
				return;
			}

			const parsedUrl = new URL(request.url ?? "/", "http://127.0.0.1");
			const method = request.method ?? "GET";

			if (method === "GET" && parsedUrl.pathname === "/v1/status") {
				jsonResponse(response, 200, await handlers.getStatus());
				return;
			}

			if (method === "GET" && parsedUrl.pathname === "/v1/sources") {
				jsonResponse(response, 200, { sources: await handlers.listSources() });
				return;
			}

			if (method === "PUT" && parsedUrl.pathname === "/v1/config") {
				const body = await readBody(request);
				const normalized = normalizeApiConfigPayload(body);
				if (!normalized.success) {
					jsonResponse(response, normalized.status, { error: normalized.error });
					return;
				}
				jsonResponse(response, 200, await handlers.setConfig(normalized.config));
				return;
			}

			if (method === "POST" && parsedUrl.pathname === "/v1/recordings/start") {
				const body = await readBody(request);
				const normalized = normalizeApiConfigPayload(body);
				if (!normalized.success) {
					jsonResponse(response, normalized.status, { error: normalized.error });
					return;
				}
				const job = runJob("recording.start", () =>
					handlers.startRecording(normalized.config),
				);
				jsonResponse(response, 202, { job });
				return;
			}

			if (method === "POST" && parsedUrl.pathname === "/v1/recordings/stop") {
				const job = runJob("recording.stop", () => handlers.stopRecording());
				jsonResponse(response, 202, { job });
				return;
			}

			if (method === "POST" && parsedUrl.pathname === "/v1/exports") {
				const body = await readBody(request);
				const normalized = normalizeApiExportRequest(body);
				if (!normalized.success) {
					jsonResponse(response, normalized.status, { error: normalized.error });
					return;
				}
				const job = runJob("export", () => handlers.exportRecording(normalized.config));
				jsonResponse(response, 202, { job });
				return;
			}

			const jobMatch = parsedUrl.pathname.match(/^\/v1\/jobs\/([^/]+)$/);
			if (method === "GET" && jobMatch) {
				const job = jobStore.get(decodeURIComponent(jobMatch[1]));
				if (!job) {
					jsonResponse(response, 404, { error: "job_not_found" });
					return;
				}
				jsonResponse(response, 200, { job });
				return;
			}

			jsonResponse(response, 404, { error: "not_found" });
		} catch (error) {
			jsonResponse(response, 500, {
				error: error instanceof Error ? error.message : String(error),
			});
		}
	});

	return {
		get url() {
			if (!url) {
				throw new Error("API server has not been started");
			}
			return url;
		},
		listen(options: ListenOptions) {
			return new Promise<void>((resolve, reject) => {
				server.once("error", reject);
				server.listen(options.port, options.host, () => {
					server.off("error", reject);
					const address = server.address();
					if (!address || typeof address === "string") {
						reject(new Error("Could not resolve API server address"));
						return;
					}
					url = `http://${options.host}:${address.port}`;
					resolve();
				});
			});
		},
		close() {
			return new Promise<void>((resolve, reject) => {
				if (!server.listening) {
					resolve();
					return;
				}
				server.close((error) => {
					if (error) {
						reject(error);
						return;
					}
					url = null;
					resolve();
				});
			});
		},
	};
}
