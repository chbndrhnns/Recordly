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
});
