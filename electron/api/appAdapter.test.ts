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
		listProjectFiles: vi.fn(async () => ({ projectsDir: "/tmp/projects", entries: [] })),
		saveProjectFile: vi.fn(async () => ({
			success: true,
			path: "/tmp/projects/demo.recordly",
		})),
		loadProjectFile: vi.fn(async (request) => ({
			success: true,
			path: request.path,
			project: { version: 1, videoPath: "/tmp/input.mp4", editor: {} },
		})),
		dispatchEditorCommand: vi.fn(async (payload) => ({ success: true, payload })),
		generateCaptions: vi.fn(async () => ({
			cues: [{ id: "caption-1", startMs: 0, endMs: 1000, text: "Hello" }],
		})),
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
				includeCaptionSidecar: true,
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
			smokeCaptionSidecar: "1",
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

	it("creates, lists, gets, deletes, and applies API config profiles", async () => {
		const exportRecording = vi.fn(async () => ({ outputPath: "/tmp/export.mp4" }));
		const deps = createDeps({ exportRecording });
		const handlers = createRecordlyApiHandlers(deps);

		await expect(
			handlers.createProfile({
				id: "daily-demo",
				name: "Daily demo",
				config: {
					source: { displayId: "101", type: "screen" },
					recording: {
						microphoneEnabled: true,
						systemAudioEnabled: false,
						countdownDelay: 0,
					},
					export: {
						encodingMode: "balanced",
						quality: "good",
						fps: 60,
					},
				},
			}),
		).resolves.toMatchObject({
			profile: {
				id: "daily-demo",
				name: "Daily demo",
				config: {
					recording: { microphoneEnabled: true },
					export: { fps: 60 },
				},
			},
		});

		expect(await handlers.listProfiles()).toMatchObject({
			profiles: [{ id: "daily-demo", name: "Daily demo" }],
		});
		expect(await handlers.getProfile("daily-demo")).toMatchObject({
			profile: { id: "daily-demo" },
		});

		await expect(handlers.applyProfile("daily-demo")).resolves.toMatchObject({
			profile: { id: "daily-demo" },
			applied: {
				source: { id: "screen:1:0" },
				recording: { microphoneEnabled: true, countdownDelay: 0 },
				export: { fps: 60 },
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

		await handlers.exportRecording({
			inputPath: "/tmp/input.mp4",
			outputPath: "/tmp/export.mp4",
		});
		expect(exportRecording).toHaveBeenCalledWith({
			inputPath: "/tmp/input.mp4",
			outputPath: "/tmp/export.mp4",
			encodingMode: "balanced",
			quality: "good",
			fps: 60,
		});

		expect(await handlers.deleteProfile("daily-demo")).toEqual({ deleted: true });
		expect(await handlers.getProfile("daily-demo")).toBeNull();
	});

	it("lists projects and saves explicit or current editor project files", async () => {
		const explicitProject = { version: 1, videoPath: "/tmp/explicit.mp4", editor: {} };
		const currentProject = { version: 1, videoPath: "/tmp/current.mp4", editor: {} };
		const saveProjectFile = vi.fn(async (project, request) => ({
			success: true,
			path: request.path,
			projectId: "project-1",
			project,
		}));
		const dispatchEditorCommand = vi.fn(async (payload) => {
			if (payload.type === "get-project") {
				return { success: true, project: currentProject, path: "/tmp/current.recordly" };
			}
			return { success: true, payload };
		});
		const handlers = createRecordlyApiHandlers(
			createDeps({ saveProjectFile, dispatchEditorCommand }),
		);

		await expect(handlers.listProjects()).resolves.toMatchObject({
			projectsDir: "/tmp/projects",
			entries: [],
		});

		await handlers.saveProject({
			path: "/tmp/explicit.recordly",
			project: explicitProject,
		});
		expect(saveProjectFile).toHaveBeenCalledWith(explicitProject, {
			path: "/tmp/explicit.recordly",
			project: explicitProject,
		});
		expect(dispatchEditorCommand).not.toHaveBeenCalled();

		await handlers.saveProject({ path: "/tmp/current.recordly" });
		expect(dispatchEditorCommand).toHaveBeenNthCalledWith(1, { type: "get-project" });
		expect(saveProjectFile).toHaveBeenLastCalledWith(currentProject, {
			path: "/tmp/current.recordly",
		});
		expect(dispatchEditorCommand).toHaveBeenNthCalledWith(2, {
			type: "mark-project-saved",
			path: "/tmp/current.recordly",
			project: {
				...currentProject,
				projectId: "project-1",
			},
		});
	});

	it("loads project files and applies them to the editor", async () => {
		const project = { version: 1, videoPath: "/tmp/input.mp4", editor: {} };
		const loadProjectFile = vi.fn(async (request) => ({
			success: true,
			path: request.path,
			project,
		}));
		const dispatchEditorCommand = vi.fn(async (payload) => ({ success: true, payload }));
		const handlers = createRecordlyApiHandlers(
			createDeps({ loadProjectFile, dispatchEditorCommand }),
		);

		await expect(
			handlers.loadProject({ path: "/tmp/projects/demo.recordly" }),
		).resolves.toMatchObject({
			success: true,
			path: "/tmp/projects/demo.recordly",
			project,
		});

		expect(loadProjectFile).toHaveBeenCalledWith({ path: "/tmp/projects/demo.recordly" });
		expect(dispatchEditorCommand).toHaveBeenCalledWith({
			type: "load-project",
			project,
			path: "/tmp/projects/demo.recordly",
		});
	});

	it("dispatches editor zoom and caption commands to the renderer", async () => {
		const dispatchEditorCommand = vi.fn(async (payload) => ({ success: true, payload }));
		const handlers = createRecordlyApiHandlers(createDeps({ dispatchEditorCommand }));

		await handlers.setEditorZooms([
			{
				id: "zoom-1",
				startMs: 0,
				endMs: 1000,
				depth: 2,
				focus: { cx: 0.5, cy: 0.5 },
			},
		]);
		await handlers.updateEditorCaption("caption-1", { text: "Updated" });
		await handlers.setEditorCaptionSettings({ enabled: true, fontSize: 36 });
		await handlers.addEditorCaption({
			id: "caption-2",
			startMs: 1000,
			endMs: 2000,
			text: "There",
		});
		await handlers.suggestEditorZooms();

		expect(dispatchEditorCommand).toHaveBeenNthCalledWith(1, {
			type: "set-zooms",
			zooms: [
				{
					id: "zoom-1",
					startMs: 0,
					endMs: 1000,
					depth: 2,
					focus: { cx: 0.5, cy: 0.5 },
				},
			],
		});
		expect(dispatchEditorCommand).toHaveBeenNthCalledWith(2, {
			type: "update-caption",
			id: "caption-1",
			patch: { text: "Updated" },
		});
		expect(dispatchEditorCommand).toHaveBeenNthCalledWith(3, {
			type: "set-caption-settings",
			settings: { enabled: true, fontSize: 36 },
		});
		expect(dispatchEditorCommand).toHaveBeenNthCalledWith(4, {
			type: "add-caption",
			caption: {
				id: "caption-2",
				startMs: 1000,
				endMs: 2000,
				text: "There",
			},
		});
		expect(dispatchEditorCommand).toHaveBeenNthCalledWith(5, {
			type: "suggest-zooms",
		});
	});

	it("imports, exports, and generates captions through editor commands", async () => {
		const dispatchEditorCommand = vi.fn(async (payload) => {
			if (payload.type === "get-captions") {
				return {
					success: true,
					captions: [{ id: "caption-1", startMs: 0, endMs: 1000, text: "Hello" }],
				};
			}
			return { success: true, payload };
		});
		const generateCaptions = vi.fn(async () => ({
			cues: [{ id: "caption-2", startMs: 1000, endMs: 2000, text: "Generated" }],
		}));
		const handlers = createRecordlyApiHandlers(
			createDeps({ dispatchEditorCommand, generateCaptions }),
		);

		await handlers.importEditorCaptions([
			{ id: "caption-1", startMs: 0, endMs: 1000, text: "Hello" },
		]);
		await expect(handlers.exportEditorCaptions("srt")).resolves.toMatchObject({
			format: "srt",
			content: expect.stringContaining("Hello"),
		});
		await handlers.generateCaptions({
			videoPath: "/tmp/input.mp4",
			whisperModelPath: "/tmp/model.bin",
			applyToEditor: true,
		});

		expect(dispatchEditorCommand).toHaveBeenCalledWith({
			type: "set-captions",
			captions: [{ id: "caption-1", startMs: 0, endMs: 1000, text: "Hello" }],
		});
		expect(generateCaptions).toHaveBeenCalledWith({
			videoPath: "/tmp/input.mp4",
			whisperModelPath: "/tmp/model.bin",
			applyToEditor: true,
		});
		expect(dispatchEditorCommand).toHaveBeenCalledWith({
			type: "set-captions",
			captions: [{ id: "caption-2", startMs: 1000, endMs: 2000, text: "Generated" }],
		});
	});
});
