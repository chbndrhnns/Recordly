import { describe, expect, it, vi } from "vitest";

import { createRecordlyApiHandlers, getSmokeExportQueryForApiRequest } from "./appAdapter";

function createDeps(overrides: Partial<Parameters<typeof createRecordlyApiHandlers>[0]> = {}) {
	return {
		getStatus: vi.fn(async () => ({ recording: false })),
		listSources: vi.fn(async () => [
			{ id: "screen:1:0", name: "Screen 1", display_id: "101", sourceType: "screen" },
			{ id: "window:2:0", name: "Chrome", display_id: "", sourceType: "window" },
		]),
		selectSource: vi.fn(async () => undefined),
		saveRecordingPreferences: vi.fn(async () => undefined),
		setCountdownDelay: vi.fn(async () => undefined),
		setRecordingsDirectory: vi.fn(async () => undefined),
		startRecording: vi.fn(async () => ({ recording: true })),
		stopRecording: vi.fn(async () => ({ videoPath: "/tmp/recording.mp4" })),
		exportRecording: vi.fn(async () => ({ outputPath: "/tmp/export.mp4" })),
		...overrides,
	};
}

describe("getSmokeExportQueryForApiRequest", () => {
	it("maps API export requests onto the existing smoke export query contract", () => {
		expect(
			getSmokeExportQueryForApiRequest({
				inputPath: "/tmp/input.mp4",
				outputPath: "/tmp/output.mp4",
				webcamInputPath: "/tmp/webcam.mp4",
				encodingMode: "quality",
				quality: "source",
				fps: 60,
			}),
		).toEqual({
			windowType: "editor",
			smokeExport: "1",
			smokeInput: "/tmp/input.mp4",
			smokeOutput: "/tmp/output.mp4",
			smokeWebcamInput: "/tmp/webcam.mp4",
			smokeEncodingMode: "quality",
			smokeQuality: "source",
			smokeFps: "60",
		});
	});
});

describe("createRecordlyApiHandlers", () => {
	it("applies source, recording, countdown, and recordings directory config", async () => {
		const deps = createDeps();
		const handlers = createRecordlyApiHandlers(deps);

		await expect(
			handlers.setConfig({
				source: { displayId: "101", type: "screen" },
				recording: {
					microphoneEnabled: true,
					systemAudioEnabled: false,
					countdownDelay: 0,
					recordingsDirectory: "/tmp/Recordly",
				},
			}),
		).resolves.toMatchObject({
			source: { id: "screen:1:0" },
			recording: {
				microphoneEnabled: true,
				systemAudioEnabled: false,
				countdownDelay: 0,
				recordingsDirectory: "/tmp/Recordly",
			},
		});

		expect(deps.selectSource).toHaveBeenCalledWith({
			id: "screen:1:0",
			name: "Screen 1",
			display_id: "101",
			sourceType: "screen",
		});
		expect(deps.saveRecordingPreferences).toHaveBeenCalledWith({
			microphoneEnabled: true,
			systemAudioEnabled: false,
		});
		expect(deps.setCountdownDelay).toHaveBeenCalledWith(0);
		expect(deps.setRecordingsDirectory).toHaveBeenCalledWith("/tmp/Recordly");
	});

	it("fails config application when a requested source cannot be resolved", async () => {
		const handlers = createRecordlyApiHandlers(
			createDeps({ listSources: vi.fn(async () => []) }),
		);

		await expect(handlers.setConfig({ source: { id: "missing" } })).rejects.toThrow(
			/Source not found/,
		);
	});

	it("passes the retained API config into later recording start commands", async () => {
		const startRecording = vi.fn(async () => ({ recording: true }));
		const handlers = createRecordlyApiHandlers(createDeps({ startRecording }));

		await handlers.setConfig({
			recording: {
				microphoneEnabled: true,
				microphoneDeviceId: "mic-1",
				systemAudioEnabled: true,
			},
		});
		await handlers.startRecording();

		expect(startRecording).toHaveBeenCalledWith({
			recording: {
				microphoneEnabled: true,
				microphoneDeviceId: "mic-1",
				systemAudioEnabled: true,
			},
		});
	});

	it("applies a per-start source before dispatching the recording command", async () => {
		const startRecording = vi.fn(async () => ({ recording: true }));
		const deps = createDeps({ startRecording });
		const handlers = createRecordlyApiHandlers(deps);

		await handlers.startRecording({
			source: { id: "window:2:0" },
			recording: { systemAudioEnabled: false },
		});

		expect(deps.selectSource).toHaveBeenCalledWith({
			id: "window:2:0",
			name: "Chrome",
			display_id: "",
			sourceType: "window",
		});
		expect(startRecording).toHaveBeenCalledWith({
			source: { id: "window:2:0", name: "Chrome", displayId: "", type: "window" },
			recording: { systemAudioEnabled: false },
		});
	});

	it("merges stored export defaults into export requests", async () => {
		const exportRecording = vi.fn(async () => ({ outputPath: "/tmp/export.mp4" }));
		const handlers = createRecordlyApiHandlers(createDeps({ exportRecording }));

		await handlers.setConfig({
			export: {
				encodingMode: "quality",
				quality: "source",
				fps: 60,
			},
		});
		await handlers.exportRecording({
			inputPath: "/tmp/input.mp4",
			outputPath: "/tmp/export.mp4",
			quality: "good",
		});

		expect(exportRecording).toHaveBeenCalledWith({
			inputPath: "/tmp/input.mp4",
			outputPath: "/tmp/export.mp4",
			encodingMode: "quality",
			quality: "good",
			fps: 60,
		});
	});
});
