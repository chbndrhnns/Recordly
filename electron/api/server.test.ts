import { afterEach, describe, expect, it, vi } from "vitest";

import { createRecordlyApiServer } from "./server";

const servers: Array<ReturnType<typeof createRecordlyApiServer>> = [];

async function startTestServer(
	handlers: Partial<Parameters<typeof createRecordlyApiServer>[0]["handlers"]> = {},
) {
	const server = createRecordlyApiServer({
		token: "test-token",
		handlers: {
			getStatus: vi.fn(async () => ({ recording: false })),
			listSources: vi.fn(async () => []),
			setConfig: vi.fn(async (config) => ({ config })),
			startRecording: vi.fn(async () => ({ recording: true })),
			stopRecording: vi.fn(async () => ({ videoPath: "/tmp/recording.mp4" })),
			exportRecording: vi.fn(async (request) => ({
				outputPath: request.outputPath ?? "/tmp/export.mp4",
			})),
			listProjects: vi.fn(async () => ({ projectsDir: "/tmp/projects", entries: [] })),
			getCurrentProject: vi.fn(async () => null),
			saveProject: vi.fn(async (request) => ({
				success: true,
				path: request.path ?? "/tmp/current.recordly",
			})),
			loadProject: vi.fn(async (request) => ({
				success: true,
				path: request.path,
				project: { version: 1, videoPath: "/tmp/input.mp4", editor: {} },
			})),
			listProfiles: vi.fn(async () => ({ profiles: [] })),
			createProfile: vi.fn(async (profile) => ({
				profile: {
					...profile,
					id: profile.id ?? "daily-demo",
					createdAt: "2026-01-01T00:00:00.000Z",
					updatedAt: "2026-01-01T00:00:00.000Z",
				},
			})),
			getProfile: vi.fn(async () => null),
			deleteProfile: vi.fn(async () => ({ deleted: true })),
			applyProfile: vi.fn(async () => null),
			getEditorZooms: vi.fn(async () => ({ zooms: [] })),
			setEditorZooms: vi.fn(async (zooms) => ({ zooms })),
			addEditorZoom: vi.fn(async (zoom) => ({ zoom })),
			updateEditorZoom: vi.fn(async (id, patch) => ({ id, patch })),
			deleteEditorZoom: vi.fn(async (id) => ({ id })),
			suggestEditorZooms: vi.fn(async () => ({ success: true })),
			getEditorZoomSettings: vi.fn(async () => ({ settings: {} })),
			setEditorZoomSettings: vi.fn(async (settings) => ({ settings })),
			getEditorCaptions: vi.fn(async () => ({ captions: [] })),
			setEditorCaptions: vi.fn(async (captions) => ({ captions })),
			addEditorCaption: vi.fn(async (caption) => ({ caption })),
			updateEditorCaption: vi.fn(async (id, patch) => ({ id, patch })),
			deleteEditorCaption: vi.fn(async (id) => ({ id })),
			clearEditorCaptions: vi.fn(async () => ({ captions: [] })),
			getEditorCaptionSettings: vi.fn(async () => ({ settings: {} })),
			setEditorCaptionSettings: vi.fn(async (settings) => ({ settings })),
			importEditorCaptions: vi.fn(async (captions) => ({ captions })),
			exportEditorCaptions: vi.fn(async (format) => ({ format, content: "" })),
			generateCaptions: vi.fn(async () => ({
				cues: [{ id: "caption-1", startMs: 0, endMs: 1000, text: "Hello" }],
			})),
			...handlers,
		},
	});
	await server.listen({ host: "127.0.0.1", port: 0 });
	servers.push(server);
	return server;
}

async function readJson(response: Response) {
	return (await response.json()) as Record<string, unknown>;
}

afterEach(async () => {
	await Promise.allSettled(servers.splice(0).map((server) => server.close()));
	vi.restoreAllMocks();
});

describe("createRecordlyApiServer", () => {
	it("requires bearer auth for every route", async () => {
		const server = await startTestServer();

		const response = await fetch(`${server.url}/v1/status`);

		expect(response.status).toBe(401);
		expect(await readJson(response)).toMatchObject({
			error: "unauthorized",
		});
	});

	it("serves status and sources", async () => {
		const listSources = vi.fn(async () => [{ id: "screen:1:0", name: "Screen 1" }]);
		const server = await startTestServer({ listSources });

		const statusResponse = await fetch(`${server.url}/v1/status`, {
			headers: { authorization: "Bearer test-token" },
		});
		const sourcesResponse = await fetch(`${server.url}/v1/sources`, {
			headers: { authorization: "Bearer test-token" },
		});

		expect(statusResponse.status).toBe(200);
		expect(await readJson(statusResponse)).toMatchObject({ recording: false });
		expect(sourcesResponse.status).toBe(200);
		expect(await readJson(sourcesResponse)).toMatchObject({
			sources: [{ id: "screen:1:0", name: "Screen 1" }],
		});
	});

	it("serves the OpenAPI discovery document", async () => {
		const server = await startTestServer();

		const response = await fetch(`${server.url}/v1/openapi.json`, {
			headers: { authorization: "Bearer test-token" },
		});

		expect(response.status).toBe(200);
		expect(await readJson(response)).toMatchObject({
			openapi: "3.1.0",
			info: { title: "Recordly Local API" },
			paths: {
				"/v1/status": {
					get: { operationId: "getStatus" },
				},
				"/v1/recordings/start": {
					post: { operationId: "startRecording" },
				},
				"/v1/openapi.json": {
					get: { operationId: "getOpenApiDocument" },
				},
			},
			components: {
				securitySchemes: {
					bearerAuth: { type: "http", scheme: "bearer" },
				},
			},
		});
	});

	it("normalizes config payloads before handing them to the app adapter", async () => {
		const setConfig = vi.fn(async (config) => ({ applied: config }));
		const server = await startTestServer({ setConfig });

		const response = await fetch(`${server.url}/v1/config`, {
			method: "PUT",
			headers: {
				authorization: "Bearer test-token",
				"content-type": "application/json",
			},
			body: JSON.stringify({
				recording: { microphoneEnabled: true, countdownDelay: 0 },
			}),
		});

		expect(response.status).toBe(200);
		expect(setConfig).toHaveBeenCalledWith({
			recording: { microphoneEnabled: true, countdownDelay: 0 },
		});
		expect(await readJson(response)).toMatchObject({
			applied: {
				recording: { microphoneEnabled: true, countdownDelay: 0 },
			},
		});
	});

	it("validates recording start payloads before queueing a job", async () => {
		const startRecording = vi.fn(async () => ({ recording: true }));
		const server = await startTestServer({ startRecording });

		const response = await fetch(`${server.url}/v1/recordings/start`, {
			method: "POST",
			headers: {
				authorization: "Bearer test-token",
				"content-type": "application/json",
			},
			body: JSON.stringify({
				recording: { microphoneEnabled: "yes" },
			}),
		});

		expect(response.status).toBe(400);
		expect(await readJson(response)).toMatchObject({
			error: "microphoneEnabled must be a boolean",
		});
		expect(startRecording).not.toHaveBeenCalled();
	});

	it("runs recording and export requests as jobs", async () => {
		const server = await startTestServer();

		const startResponse = await fetch(`${server.url}/v1/recordings/start`, {
			method: "POST",
			headers: { authorization: "Bearer test-token" },
		});
		expect(startResponse.status).toBe(202);
		const startJob = await readJson(startResponse);
		expect(startJob).toMatchObject({
			job: { kind: "recording.start", status: "queued" },
		});

		await vi.waitFor(async () => {
			const jobResponse = await fetch(`${server.url}/v1/jobs/${startJob.job.id}`, {
				headers: { authorization: "Bearer test-token" },
			});
			expect(await readJson(jobResponse)).toMatchObject({
				job: { status: "succeeded", result: { recording: true } },
			});
		});

		const exportResponse = await fetch(`${server.url}/v1/exports`, {
			method: "POST",
			headers: {
				authorization: "Bearer test-token",
				"content-type": "application/json",
			},
			body: JSON.stringify({
				inputPath: "/tmp/recording.mp4",
				outputPath: "/tmp/export.mp4",
			}),
		});
		expect(exportResponse.status).toBe(202);
		expect(await readJson(exportResponse)).toMatchObject({
			job: { kind: "export", status: "queued" },
		});
	});

	it("lists, saves, loads, and returns the current project", async () => {
		const project = { version: 1, videoPath: "/tmp/input.mp4", editor: {} };
		const listProjects = vi.fn(async () => ({
			projectsDir: "/tmp/projects",
			entries: [{ path: "/tmp/projects/demo.recordly", name: "demo" }],
		}));
		const getCurrentProject = vi.fn(async () => ({
			project,
			path: "/tmp/projects/demo.recordly",
		}));
		const saveProject = vi.fn(async (request) => ({
			success: true,
			path: request.path,
			projectId: "project-1",
		}));
		const loadProject = vi.fn(async (request) => ({
			success: true,
			path: request.path,
			project,
		}));
		const server = await startTestServer({
			listProjects,
			getCurrentProject,
			saveProject,
			loadProject,
		});

		const listResponse = await fetch(`${server.url}/v1/projects`, {
			headers: { authorization: "Bearer test-token" },
		});
		expect(listResponse.status).toBe(200);
		expect(await readJson(listResponse)).toMatchObject({
			projectsDir: "/tmp/projects",
			entries: [{ name: "demo" }],
		});

		const currentResponse = await fetch(`${server.url}/v1/projects/current`, {
			headers: { authorization: "Bearer test-token" },
		});
		expect(currentResponse.status).toBe(200);
		expect(await readJson(currentResponse)).toMatchObject({
			path: "/tmp/projects/demo.recordly",
			project: { videoPath: "/tmp/input.mp4" },
		});

		const saveResponse = await fetch(`${server.url}/v1/projects/save`, {
			method: "POST",
			headers: {
				authorization: "Bearer test-token",
				"content-type": "application/json",
			},
			body: JSON.stringify({
				path: "/tmp/projects/demo.recordly",
				project,
			}),
		});
		expect(saveResponse.status).toBe(200);
		expect(saveProject).toHaveBeenCalledWith({
			path: "/tmp/projects/demo.recordly",
			project,
		});
		expect(await readJson(saveResponse)).toMatchObject({
			success: true,
			path: "/tmp/projects/demo.recordly",
		});

		const loadResponse = await fetch(`${server.url}/v1/projects/load`, {
			method: "POST",
			headers: {
				authorization: "Bearer test-token",
				"content-type": "application/json",
			},
			body: JSON.stringify({ path: "/tmp/projects/demo.recordly" }),
		});
		expect(loadResponse.status).toBe(200);
		expect(loadProject).toHaveBeenCalledWith({ path: "/tmp/projects/demo.recordly" });
		expect(await readJson(loadResponse)).toMatchObject({
			success: true,
			project: { videoPath: "/tmp/input.mp4" },
		});
	});

	it("returns not found when no current project is open", async () => {
		const server = await startTestServer({
			getCurrentProject: vi.fn(async () => null),
		});

		const response = await fetch(`${server.url}/v1/projects/current`, {
			headers: { authorization: "Bearer test-token" },
		});

		expect(response.status).toBe(404);
		expect(await readJson(response)).toMatchObject({
			error: "project_not_found",
		});
	});

	it("serves profile schema and creates, lists, and applies profiles", async () => {
		const profile = {
			id: "daily-demo",
			name: "Daily demo",
			config: {
				recording: { microphoneEnabled: true, countdownDelay: 0 },
				export: { encodingMode: "balanced", quality: "good", fps: 60 },
			},
			createdAt: "2026-01-01T00:00:00.000Z",
			updatedAt: "2026-01-01T00:00:00.000Z",
		};
		const listProfiles = vi.fn(async () => ({ profiles: [profile] }));
		const createProfile = vi.fn(async (request) => ({ profile: { ...profile, ...request } }));
		const applyProfile = vi.fn(async (id) => ({ profile, applied: profile.config, id }));
		const server = await startTestServer({
			listProfiles,
			createProfile,
			getProfile: vi.fn(async () => profile),
			applyProfile,
		});

		const schemaResponse = await fetch(`${server.url}/v1/profiles/schema`, {
			headers: { authorization: "Bearer test-token" },
		});
		expect(schemaResponse.status).toBe(200);
		expect(await readJson(schemaResponse)).toMatchObject({
			schemaVersion: 1,
			schema: {
				title: "Recordly API profile",
				properties: {
					config: {
						properties: {
							export: {
								properties: {
									fps: { enum: [24, 30, 60] },
								},
							},
						},
					},
				},
			},
		});

		const createResponse = await fetch(`${server.url}/v1/profiles`, {
			method: "POST",
			headers: {
				authorization: "Bearer test-token",
				"content-type": "application/json",
			},
			body: JSON.stringify({
				id: "daily-demo",
				name: "Daily demo",
				config: {
					recording: { microphoneEnabled: true, countdownDelay: 0 },
					export: { encodingMode: "balanced", quality: "good", fps: 60 },
				},
			}),
		});
		expect(createResponse.status).toBe(201);
		expect(createProfile).toHaveBeenCalledWith({
			id: "daily-demo",
			name: "Daily demo",
			config: {
				recording: { microphoneEnabled: true, countdownDelay: 0 },
				export: { encodingMode: "balanced", quality: "good", fps: 60 },
			},
		});

		const listResponse = await fetch(`${server.url}/v1/profiles`, {
			headers: { authorization: "Bearer test-token" },
		});
		expect(listResponse.status).toBe(200);
		expect(await readJson(listResponse)).toMatchObject({ profiles: [profile] });
		expect(listProfiles).toHaveBeenCalled();

		const applyResponse = await fetch(`${server.url}/v1/profiles/daily-demo/apply`, {
			method: "POST",
			headers: { authorization: "Bearer test-token" },
		});
		expect(applyResponse.status).toBe(200);
		expect(applyProfile).toHaveBeenCalledWith("daily-demo");
		expect(await readJson(applyResponse)).toMatchObject({
			profile: { id: "daily-demo" },
			applied: {
				recording: { microphoneEnabled: true, countdownDelay: 0 },
			},
		});
	});

	it("returns not found for missing profiles", async () => {
		const server = await startTestServer({
			getProfile: vi.fn(async () => null),
			applyProfile: vi.fn(async () => null),
			deleteProfile: vi.fn(async () => ({ deleted: false })),
		});

		const getResponse = await fetch(`${server.url}/v1/profiles/missing`, {
			headers: { authorization: "Bearer test-token" },
		});
		expect(getResponse.status).toBe(404);

		const applyResponse = await fetch(`${server.url}/v1/profiles/missing/apply`, {
			method: "POST",
			headers: { authorization: "Bearer test-token" },
		});
		expect(applyResponse.status).toBe(404);

		const deleteResponse = await fetch(`${server.url}/v1/profiles/missing`, {
			method: "DELETE",
			headers: { authorization: "Bearer test-token" },
		});
		expect(deleteResponse.status).toBe(404);
	});

	it("serves and mutates editor zooms", async () => {
		const setEditorZooms = vi.fn(async (zooms) => ({ zooms }));
		const updateEditorZoom = vi.fn(async (id, patch) => ({ id, patch }));
		const suggestEditorZooms = vi.fn(async () => ({ success: true }));
		const server = await startTestServer({
			getEditorZooms: vi.fn(async () => ({
				zooms: [
					{
						id: "zoom-1",
						startMs: 0,
						endMs: 1000,
						depth: 2,
						focus: { cx: 0.5, cy: 0.5 },
					},
				],
			})),
			setEditorZooms,
			updateEditorZoom,
			suggestEditorZooms,
		});

		const listResponse = await fetch(`${server.url}/v1/editor/zooms`, {
			headers: { authorization: "Bearer test-token" },
		});
		expect(listResponse.status).toBe(200);
		expect(await readJson(listResponse)).toMatchObject({
			zooms: [{ id: "zoom-1", depth: 2 }],
		});

		const putResponse = await fetch(`${server.url}/v1/editor/zooms`, {
			method: "PUT",
			headers: {
				authorization: "Bearer test-token",
				"content-type": "application/json",
			},
			body: JSON.stringify({
				zooms: [
					{
						id: "zoom-2",
						startMs: 500,
						endMs: 1500,
						depth: 3,
						focus: { cx: 0.25, cy: 0.75 },
						mode: "manual",
					},
				],
			}),
		});
		expect(putResponse.status).toBe(200);
		expect(setEditorZooms).toHaveBeenCalledWith([
			{
				id: "zoom-2",
				startMs: 500,
				endMs: 1500,
				depth: 3,
				focus: { cx: 0.25, cy: 0.75 },
				mode: "manual",
			},
		]);

		const patchResponse = await fetch(`${server.url}/v1/editor/zooms/zoom-2`, {
			method: "PATCH",
			headers: {
				authorization: "Bearer test-token",
				"content-type": "application/json",
			},
			body: JSON.stringify({ depth: 4 }),
		});
		expect(patchResponse.status).toBe(200);
		expect(updateEditorZoom).toHaveBeenCalledWith("zoom-2", { depth: 4 });

		const suggestResponse = await fetch(`${server.url}/v1/editor/zooms/suggest`, {
			method: "POST",
			headers: { authorization: "Bearer test-token" },
		});
		expect(suggestResponse.status).toBe(200);
		expect(suggestEditorZooms).toHaveBeenCalled();
	});

	it("serves and mutates editor captions", async () => {
		const setEditorCaptions = vi.fn(async (captions) => ({ captions }));
		const addEditorCaption = vi.fn(async (caption) => ({ caption }));
		const setEditorCaptionSettings = vi.fn(async (settings) => ({ settings }));
		const server = await startTestServer({
			setEditorCaptions,
			addEditorCaption,
			setEditorCaptionSettings,
		});

		const putResponse = await fetch(`${server.url}/v1/editor/captions`, {
			method: "PUT",
			headers: {
				authorization: "Bearer test-token",
				"content-type": "application/json",
			},
			body: JSON.stringify({
				captions: [{ id: "caption-1", startMs: 0, endMs: 1200, text: "Hello" }],
			}),
		});
		expect(putResponse.status).toBe(200);
		expect(setEditorCaptions).toHaveBeenCalledWith([
			{ id: "caption-1", startMs: 0, endMs: 1200, text: "Hello" },
		]);

		const addResponse = await fetch(`${server.url}/v1/editor/captions`, {
			method: "POST",
			headers: {
				authorization: "Bearer test-token",
				"content-type": "application/json",
			},
			body: JSON.stringify({ id: "caption-2", startMs: 1300, endMs: 1800, text: "There" }),
		});
		expect(addResponse.status).toBe(200);
		expect(addEditorCaption).toHaveBeenCalledWith({
			id: "caption-2",
			startMs: 1300,
			endMs: 1800,
			text: "There",
		});

		const settingsResponse = await fetch(`${server.url}/v1/editor/caption-settings`, {
			method: "PUT",
			headers: {
				authorization: "Bearer test-token",
				"content-type": "application/json",
			},
			body: JSON.stringify({ enabled: true, language: "en", fontSize: 34 }),
		});
		expect(settingsResponse.status).toBe(200);
		expect(setEditorCaptionSettings).toHaveBeenCalledWith({
			enabled: true,
			language: "en",
			fontSize: 34,
		});
	});

	it("imports and exports editor captions as text", async () => {
		const importEditorCaptions = vi.fn(async (captions) => ({ captions }));
		const exportEditorCaptions = vi.fn(async (format) => ({
			format,
			content: "WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHello",
		}));
		const server = await startTestServer({
			importEditorCaptions,
			exportEditorCaptions,
		});

		const importResponse = await fetch(`${server.url}/v1/editor/captions/import`, {
			method: "POST",
			headers: {
				authorization: "Bearer test-token",
				"content-type": "application/json",
			},
			body: JSON.stringify({
				format: "srt",
				content: "1\n00:00:00,000 --> 00:00:01,000\nHello",
			}),
		});
		expect(importResponse.status).toBe(200);
		expect(importEditorCaptions).toHaveBeenCalledWith([
			{ id: "caption-1", startMs: 0, endMs: 1000, text: "Hello" },
		]);

		const exportResponse = await fetch(`${server.url}/v1/editor/captions/export?format=vtt`, {
			headers: { authorization: "Bearer test-token" },
		});
		expect(exportResponse.status).toBe(200);
		expect(exportEditorCaptions).toHaveBeenCalledWith("vtt");
		expect(await readJson(exportResponse)).toMatchObject({
			format: "vtt",
			content: expect.stringContaining("WEBVTT"),
		});
	});

	it("runs caption generation requests as jobs", async () => {
		const generateCaptions = vi.fn(async () => ({
			cues: [{ id: "caption-1", startMs: 0, endMs: 1000, text: "Hello" }],
		}));
		const server = await startTestServer({ generateCaptions });

		const response = await fetch(`${server.url}/v1/captions/generate`, {
			method: "POST",
			headers: {
				authorization: "Bearer test-token",
				"content-type": "application/json",
			},
			body: JSON.stringify({
				videoPath: "/tmp/input.mp4",
				whisperModelPath: "/tmp/model.bin",
				applyToEditor: true,
			}),
		});

		expect(response.status).toBe(202);
		const body = await readJson(response);
		expect(body).toMatchObject({
			job: { kind: "captions.generate", status: "queued" },
		});

		await vi.waitFor(async () => {
			const jobResponse = await fetch(`${server.url}/v1/jobs/${body.job.id}`, {
				headers: { authorization: "Bearer test-token" },
			});
			expect(await readJson(jobResponse)).toMatchObject({
				job: { status: "succeeded", result: { cues: [{ text: "Hello" }] } },
			});
		});
		expect(generateCaptions).toHaveBeenCalledWith({
			videoPath: "/tmp/input.mp4",
			whisperModelPath: "/tmp/model.bin",
			applyToEditor: true,
		});
	});
});
