import http from "node:http";
import { URL } from "node:url";
import {
	type ApiCaptionGenerateRequest,
	type ApiCaptionTextFormat,
	normalizeApiCaptionExportFormat,
	normalizeApiCaptionGeneratePayload,
	normalizeApiCaptionImportPayload,
} from "./captionText";
import {
	type ApiConfig,
	type ApiExportRequest,
	normalizeApiConfigPayload,
	normalizeApiExportRequest,
} from "./config";
import {
	type ApiCaptionCue,
	type ApiCaptionCuePatch,
	type ApiCaptionSettings,
	type ApiZoomRegion,
	type ApiZoomRegionPatch,
	type ApiZoomSettings,
	normalizeApiCaptionCueListPayload,
	normalizeApiCaptionCuePatchPayload,
	normalizeApiCaptionCuePayload,
	normalizeApiCaptionSettingsPayload,
	normalizeApiZoomRegionListPayload,
	normalizeApiZoomRegionPatchPayload,
	normalizeApiZoomRegionPayload,
	normalizeApiZoomSettingsPayload,
} from "./editorState";
import { type ApiJobStore, createApiJobStore } from "./jobStore";
import { getRecordlyApiOpenApiDocument } from "./openApi";
import {
	API_PROFILE_SCHEMA_VERSION,
	type ApiProfileCreateRequest,
	getApiProfileSchema,
	normalizeApiProfileCreatePayload,
} from "./profiles";
import {
	type ApiProjectLoadRequest,
	type ApiProjectSaveRequest,
	normalizeApiProjectLoadPayload,
	normalizeApiProjectSavePayload,
} from "./projects";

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
	listProjects: () => Promise<unknown>;
	getCurrentProject: () => Promise<unknown | null>;
	saveProject: (request: ApiProjectSaveRequest) => Promise<unknown>;
	loadProject: (request: ApiProjectLoadRequest) => Promise<unknown>;
	listProfiles: () => Promise<unknown>;
	createProfile: (profile: ApiProfileCreateRequest) => Promise<unknown>;
	getProfile: (id: string) => Promise<unknown | null>;
	deleteProfile: (id: string) => Promise<unknown | null>;
	applyProfile: (id: string) => Promise<unknown | null>;
	getEditorZooms: () => Promise<unknown>;
	setEditorZooms: (zooms: ApiZoomRegion[]) => Promise<unknown>;
	addEditorZoom: (zoom: ApiZoomRegion) => Promise<unknown>;
	updateEditorZoom: (id: string, patch: ApiZoomRegionPatch) => Promise<unknown>;
	deleteEditorZoom: (id: string) => Promise<unknown>;
	suggestEditorZooms: () => Promise<unknown>;
	getEditorZoomSettings: () => Promise<unknown>;
	setEditorZoomSettings: (settings: ApiZoomSettings) => Promise<unknown>;
	getEditorCaptions: () => Promise<unknown>;
	setEditorCaptions: (captions: ApiCaptionCue[]) => Promise<unknown>;
	addEditorCaption: (caption: ApiCaptionCue) => Promise<unknown>;
	updateEditorCaption: (id: string, patch: ApiCaptionCuePatch) => Promise<unknown>;
	deleteEditorCaption: (id: string) => Promise<unknown>;
	clearEditorCaptions: () => Promise<unknown>;
	getEditorCaptionSettings: () => Promise<unknown>;
	setEditorCaptionSettings: (settings: ApiCaptionSettings) => Promise<unknown>;
	importEditorCaptions: (captions: ApiCaptionCue[]) => Promise<unknown>;
	exportEditorCaptions: (format: ApiCaptionTextFormat) => Promise<unknown>;
	generateCaptions: (request: ApiCaptionGenerateRequest) => Promise<unknown>;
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

function decodePathId(value: string | undefined): string {
	const id = decodeURIComponent(value ?? "").trim();
	if (!id) {
		throw new Error("id must not be empty");
	}
	return id;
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

			if (method === "GET" && parsedUrl.pathname === "/v1/openapi.json") {
				jsonResponse(response, 200, getRecordlyApiOpenApiDocument());
				return;
			}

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

			if (method === "GET" && parsedUrl.pathname === "/v1/projects") {
				jsonResponse(response, 200, await handlers.listProjects());
				return;
			}

			if (method === "GET" && parsedUrl.pathname === "/v1/projects/current") {
				const result = await handlers.getCurrentProject();
				if (!result) {
					jsonResponse(response, 404, { error: "project_not_found" });
					return;
				}
				jsonResponse(response, 200, result);
				return;
			}

			if (method === "POST" && parsedUrl.pathname === "/v1/projects/save") {
				const body = await readBody(request);
				const normalized = normalizeApiProjectSavePayload(body);
				if (!normalized.success) {
					jsonResponse(response, normalized.status, { error: normalized.error });
					return;
				}
				jsonResponse(response, 200, await handlers.saveProject(normalized.config));
				return;
			}

			if (method === "POST" && parsedUrl.pathname === "/v1/projects/load") {
				const body = await readBody(request);
				const normalized = normalizeApiProjectLoadPayload(body);
				if (!normalized.success) {
					jsonResponse(response, normalized.status, { error: normalized.error });
					return;
				}
				jsonResponse(response, 200, await handlers.loadProject(normalized.config));
				return;
			}

			if (method === "GET" && parsedUrl.pathname === "/v1/profiles/schema") {
				jsonResponse(response, 200, {
					schemaVersion: API_PROFILE_SCHEMA_VERSION,
					schema: getApiProfileSchema(),
				});
				return;
			}

			if (method === "GET" && parsedUrl.pathname === "/v1/profiles") {
				jsonResponse(response, 200, await handlers.listProfiles());
				return;
			}

			if (method === "POST" && parsedUrl.pathname === "/v1/profiles") {
				const body = await readBody(request);
				const normalized = normalizeApiProfileCreatePayload(body);
				if (!normalized.success) {
					jsonResponse(response, normalized.status, { error: normalized.error });
					return;
				}
				jsonResponse(response, 201, await handlers.createProfile(normalized.config));
				return;
			}

			const profileApplyMatch = parsedUrl.pathname.match(/^\/v1\/profiles\/([^/]+)\/apply$/);
			if (profileApplyMatch && method === "POST") {
				const result = await handlers.applyProfile(decodePathId(profileApplyMatch[1]));
				if (!result) {
					jsonResponse(response, 404, { error: "profile_not_found" });
					return;
				}
				jsonResponse(response, 200, result);
				return;
			}

			const profileMatch = parsedUrl.pathname.match(/^\/v1\/profiles\/([^/]+)$/);
			if (profileMatch && method === "GET") {
				const result = await handlers.getProfile(decodePathId(profileMatch[1]));
				if (!result) {
					jsonResponse(response, 404, { error: "profile_not_found" });
					return;
				}
				jsonResponse(response, 200, result);
				return;
			}

			if (profileMatch && method === "DELETE") {
				const result = await handlers.deleteProfile(decodePathId(profileMatch[1]));
				if (
					!result ||
					(typeof result === "object" &&
						"deleted" in result &&
						(result as { deleted?: unknown }).deleted === false)
				) {
					jsonResponse(response, 404, { error: "profile_not_found" });
					return;
				}
				jsonResponse(response, 200, result);
				return;
			}

			if (method === "GET" && parsedUrl.pathname === "/v1/editor/zooms") {
				jsonResponse(response, 200, await handlers.getEditorZooms());
				return;
			}

			if (method === "PUT" && parsedUrl.pathname === "/v1/editor/zooms") {
				const body = await readBody(request);
				const normalized = normalizeApiZoomRegionListPayload(body);
				if (!normalized.success) {
					jsonResponse(response, normalized.status, { error: normalized.error });
					return;
				}
				jsonResponse(response, 200, await handlers.setEditorZooms(normalized.config.zooms));
				return;
			}

			if (method === "POST" && parsedUrl.pathname === "/v1/editor/zooms") {
				const body = await readBody(request);
				const normalized = normalizeApiZoomRegionPayload(body);
				if (!normalized.success) {
					jsonResponse(response, normalized.status, { error: normalized.error });
					return;
				}
				jsonResponse(response, 200, await handlers.addEditorZoom(normalized.config));
				return;
			}

			if (method === "POST" && parsedUrl.pathname === "/v1/editor/zooms/suggest") {
				jsonResponse(response, 200, await handlers.suggestEditorZooms());
				return;
			}

			const zoomMatch = parsedUrl.pathname.match(/^\/v1\/editor\/zooms\/([^/]+)$/);
			if (zoomMatch && method === "PATCH") {
				const body = await readBody(request);
				const normalized = normalizeApiZoomRegionPatchPayload(body);
				if (!normalized.success) {
					jsonResponse(response, normalized.status, { error: normalized.error });
					return;
				}
				jsonResponse(
					response,
					200,
					await handlers.updateEditorZoom(decodePathId(zoomMatch[1]), normalized.config),
				);
				return;
			}

			if (zoomMatch && method === "DELETE") {
				jsonResponse(
					response,
					200,
					await handlers.deleteEditorZoom(decodePathId(zoomMatch[1])),
				);
				return;
			}

			if (method === "GET" && parsedUrl.pathname === "/v1/editor/zoom-settings") {
				jsonResponse(response, 200, await handlers.getEditorZoomSettings());
				return;
			}

			if (method === "PUT" && parsedUrl.pathname === "/v1/editor/zoom-settings") {
				const body = await readBody(request);
				const normalized = normalizeApiZoomSettingsPayload(body);
				if (!normalized.success) {
					jsonResponse(response, normalized.status, { error: normalized.error });
					return;
				}
				jsonResponse(
					response,
					200,
					await handlers.setEditorZoomSettings(normalized.config),
				);
				return;
			}

			if (method === "GET" && parsedUrl.pathname === "/v1/editor/captions") {
				jsonResponse(response, 200, await handlers.getEditorCaptions());
				return;
			}

			if (method === "PUT" && parsedUrl.pathname === "/v1/editor/captions") {
				const body = await readBody(request);
				const normalized = normalizeApiCaptionCueListPayload(body);
				if (!normalized.success) {
					jsonResponse(response, normalized.status, { error: normalized.error });
					return;
				}
				jsonResponse(
					response,
					200,
					await handlers.setEditorCaptions(normalized.config.captions),
				);
				return;
			}

			if (method === "POST" && parsedUrl.pathname === "/v1/editor/captions") {
				const body = await readBody(request);
				const normalized = normalizeApiCaptionCuePayload(body);
				if (!normalized.success) {
					jsonResponse(response, normalized.status, { error: normalized.error });
					return;
				}
				jsonResponse(response, 200, await handlers.addEditorCaption(normalized.config));
				return;
			}

			if (method === "DELETE" && parsedUrl.pathname === "/v1/editor/captions") {
				jsonResponse(response, 200, await handlers.clearEditorCaptions());
				return;
			}

			if (method === "POST" && parsedUrl.pathname === "/v1/editor/captions/import") {
				const body = await readBody(request);
				const normalized = normalizeApiCaptionImportPayload(body);
				if (!normalized.success) {
					jsonResponse(response, normalized.status, { error: normalized.error });
					return;
				}
				jsonResponse(
					response,
					200,
					await handlers.importEditorCaptions(normalized.config.captions),
				);
				return;
			}

			if (method === "GET" && parsedUrl.pathname === "/v1/editor/captions/export") {
				const normalized = normalizeApiCaptionExportFormat(
					parsedUrl.searchParams.get("format"),
				);
				if (!normalized.success) {
					jsonResponse(response, normalized.status, { error: normalized.error });
					return;
				}
				jsonResponse(response, 200, await handlers.exportEditorCaptions(normalized.config));
				return;
			}

			const captionMatch = parsedUrl.pathname.match(/^\/v1\/editor\/captions\/([^/]+)$/);
			if (captionMatch && method === "PATCH") {
				const body = await readBody(request);
				const normalized = normalizeApiCaptionCuePatchPayload(body);
				if (!normalized.success) {
					jsonResponse(response, normalized.status, { error: normalized.error });
					return;
				}
				jsonResponse(
					response,
					200,
					await handlers.updateEditorCaption(
						decodePathId(captionMatch[1]),
						normalized.config,
					),
				);
				return;
			}

			if (captionMatch && method === "DELETE") {
				jsonResponse(
					response,
					200,
					await handlers.deleteEditorCaption(decodePathId(captionMatch[1])),
				);
				return;
			}

			if (method === "GET" && parsedUrl.pathname === "/v1/editor/caption-settings") {
				jsonResponse(response, 200, await handlers.getEditorCaptionSettings());
				return;
			}

			if (method === "PUT" && parsedUrl.pathname === "/v1/editor/caption-settings") {
				const body = await readBody(request);
				const normalized = normalizeApiCaptionSettingsPayload(body);
				if (!normalized.success) {
					jsonResponse(response, normalized.status, { error: normalized.error });
					return;
				}
				jsonResponse(
					response,
					200,
					await handlers.setEditorCaptionSettings(normalized.config),
				);
				return;
			}

			if (method === "POST" && parsedUrl.pathname === "/v1/captions/generate") {
				const body = await readBody(request);
				const normalized = normalizeApiCaptionGeneratePayload(body);
				if (!normalized.success) {
					jsonResponse(response, normalized.status, { error: normalized.error });
					return;
				}
				const job = runJob("captions.generate", () =>
					handlers.generateCaptions(normalized.config),
				);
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
