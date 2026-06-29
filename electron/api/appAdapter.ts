import {
	type ApiCaptionGenerateRequest,
	type ApiCaptionTextFormat,
	serializeCaptionText,
} from "./captionText";
import type { ApiConfig, ApiExportRequest } from "./config";
import { resolveApiSourceSelector } from "./config";
import type {
	ApiCaptionCue,
	ApiCaptionCuePatch,
	ApiCaptionSettings,
	ApiZoomRegion,
	ApiZoomRegionPatch,
	ApiZoomSettings,
} from "./editorState";

type ApiDesktopSource = Record<string, unknown> & {
	id?: string;
	name?: string;
	display_id?: string;
	sourceType?: "screen" | "window";
};

type RecordingPreferences = {
	microphoneEnabled?: boolean;
	microphoneDeviceId?: string | null;
	systemAudioEnabled?: boolean;
};

export type RecordlyApiAdapterDependencies = {
	getStatus: () => Promise<unknown>;
	listSources: () => Promise<ApiDesktopSource[]>;
	selectSource: (source: ApiDesktopSource) => Promise<unknown>;
	saveRecordingPreferences: (prefs: RecordingPreferences) => Promise<unknown>;
	setCountdownDelay: (delay: number) => Promise<unknown>;
	setRecordingsDirectory: (directoryPath: string) => Promise<unknown>;
	startRecording: (config?: ApiConfig) => Promise<unknown>;
	stopRecording: () => Promise<unknown>;
	exportRecording: (request: ApiExportRequest) => Promise<unknown>;
	dispatchEditorCommand: (payload: Record<string, unknown>) => Promise<unknown>;
	generateCaptions: (request: ApiCaptionGenerateRequest) => Promise<unknown>;
};

function setIfDefined(
	target: Record<string, string>,
	key: string,
	value: string | number | undefined,
) {
	if (value !== undefined) {
		target[key] = String(value);
	}
}

export function getSmokeExportQueryForApiRequest(
	request: ApiExportRequest,
): Record<string, string> {
	const query: Record<string, string> = {
		windowType: "editor",
		smokeExport: "1",
	};

	setIfDefined(query, "smokeInput", request.inputPath);
	setIfDefined(query, "smokeProject", request.projectPath);
	setIfDefined(query, "smokeOutput", request.outputPath);
	setIfDefined(query, "smokeWebcamInput", request.webcamInputPath);
	setIfDefined(query, "smokeEncodingMode", request.encodingMode);
	setIfDefined(query, "smokeQuality", request.quality);
	setIfDefined(query, "smokeFps", request.fps);
	if (request.includeCaptionSidecar) {
		query.smokeCaptionSidecar = "1";
	}

	return query;
}

export function createRecordlyApiHandlers(deps: RecordlyApiAdapterDependencies) {
	let currentConfig: ApiConfig = {};

	async function applySourceConfig(sourceConfig: NonNullable<ApiConfig["source"]>) {
		const sources = await deps.listSources();
		const source = resolveApiSourceSelector(sources, sourceConfig);
		if (!source) {
			throw new Error("Source not found for API config");
		}
		await deps.selectSource(source);
		return {
			id: typeof source.id === "string" ? source.id : undefined,
			name: typeof source.name === "string" ? source.name : undefined,
			displayId: typeof source.display_id === "string" ? source.display_id : undefined,
			type: source.sourceType,
		};
	}

	function mergeConfig(nextConfig: ApiConfig) {
		currentConfig = {
			source: nextConfig.source ?? currentConfig.source,
			recording: {
				...(currentConfig.recording ?? {}),
				...(nextConfig.recording ?? {}),
			},
			export: {
				...(currentConfig.export ?? {}),
				...(nextConfig.export ?? {}),
			},
		};

		if (!currentConfig.recording || Object.keys(currentConfig.recording).length === 0) {
			delete currentConfig.recording;
		}
		if (!currentConfig.export || Object.keys(currentConfig.export).length === 0) {
			delete currentConfig.export;
		}
	}

	function resolveStartConfig(request?: unknown): ApiConfig | undefined {
		const requestConfig =
			request && typeof request === "object" && !Array.isArray(request)
				? (request as ApiConfig)
				: {};
		const merged: ApiConfig = {
			source: requestConfig.source ?? currentConfig.source,
			recording: {
				...(currentConfig.recording ?? {}),
				...(requestConfig.recording ?? {}),
			},
			export: {
				...(currentConfig.export ?? {}),
				...(requestConfig.export ?? {}),
			},
		};
		if (!merged.source) {
			delete merged.source;
		}
		if (!merged.recording || Object.keys(merged.recording).length === 0) {
			delete merged.recording;
		}
		if (!merged.export || Object.keys(merged.export).length === 0) {
			delete merged.export;
		}
		return Object.keys(merged).length > 0 ? merged : undefined;
	}

	async function dispatchEditorCommand(payload: Record<string, unknown>) {
		const result = await deps.dispatchEditorCommand(payload);
		if (
			result &&
			typeof result === "object" &&
			"success" in result &&
			(result as { success?: unknown }).success === false
		) {
			const error = (result as { error?: unknown }).error;
			throw new Error(typeof error === "string" ? error : "Editor API command failed");
		}
		return result;
	}

	function getCaptionsFromEditorResult(result: unknown): ApiCaptionCue[] {
		if (!result || typeof result !== "object") {
			return [];
		}
		const candidate = result as { captions?: unknown; cues?: unknown };
		if (Array.isArray(candidate.captions)) {
			return candidate.captions as ApiCaptionCue[];
		}
		if (Array.isArray(candidate.cues)) {
			return candidate.cues as ApiCaptionCue[];
		}
		return [];
	}

	return {
		getStatus: deps.getStatus,
		listSources: deps.listSources,
		async setConfig(config: ApiConfig) {
			const applied: ApiConfig = {};

			if (config.source) {
				applied.source = await applySourceConfig(config.source);
			}

			if (config.recording) {
				const prefs: RecordingPreferences = {};
				if (config.recording.microphoneEnabled !== undefined) {
					prefs.microphoneEnabled = config.recording.microphoneEnabled;
				}
				if (config.recording.microphoneDeviceId !== undefined) {
					prefs.microphoneDeviceId = config.recording.microphoneDeviceId;
				}
				if (config.recording.systemAudioEnabled !== undefined) {
					prefs.systemAudioEnabled = config.recording.systemAudioEnabled;
				}
				if (Object.keys(prefs).length > 0) {
					await deps.saveRecordingPreferences(prefs);
				}
				if (config.recording.countdownDelay !== undefined) {
					await deps.setCountdownDelay(config.recording.countdownDelay);
				}
				if (config.recording.recordingsDirectory !== undefined) {
					await deps.setRecordingsDirectory(config.recording.recordingsDirectory);
				}
				applied.recording = { ...config.recording };
			}

			if (config.export) {
				applied.export = { ...config.export };
			}

			mergeConfig(applied);
			return applied;
		},
		async startRecording(request?: unknown) {
			const config = resolveStartConfig(request);
			if (config?.source) {
				config.source = await applySourceConfig(config.source);
			}
			return deps.startRecording(config);
		},
		stopRecording: deps.stopRecording,
		exportRecording: (request: ApiExportRequest) =>
			deps.exportRecording({
				...(currentConfig.export ?? {}),
				...request,
			}),
		getEditorZooms: () => dispatchEditorCommand({ type: "get-zooms" }),
		setEditorZooms: (zooms: ApiZoomRegion[]) =>
			dispatchEditorCommand({ type: "set-zooms", zooms }),
		addEditorZoom: (zoom: ApiZoomRegion) => dispatchEditorCommand({ type: "add-zoom", zoom }),
		updateEditorZoom: (id: string, patch: ApiZoomRegionPatch) =>
			dispatchEditorCommand({ type: "update-zoom", id, patch }),
		deleteEditorZoom: (id: string) => dispatchEditorCommand({ type: "delete-zoom", id }),
		suggestEditorZooms: () => dispatchEditorCommand({ type: "suggest-zooms" }),
		getEditorZoomSettings: () => dispatchEditorCommand({ type: "get-zoom-settings" }),
		setEditorZoomSettings: (settings: ApiZoomSettings) =>
			dispatchEditorCommand({ type: "set-zoom-settings", settings }),
		getEditorCaptions: () => dispatchEditorCommand({ type: "get-captions" }),
		setEditorCaptions: (captions: ApiCaptionCue[]) =>
			dispatchEditorCommand({ type: "set-captions", captions }),
		addEditorCaption: (caption: ApiCaptionCue) =>
			dispatchEditorCommand({ type: "add-caption", caption }),
		updateEditorCaption: (id: string, patch: ApiCaptionCuePatch) =>
			dispatchEditorCommand({ type: "update-caption", id, patch }),
		deleteEditorCaption: (id: string) => dispatchEditorCommand({ type: "delete-caption", id }),
		clearEditorCaptions: () => dispatchEditorCommand({ type: "clear-captions" }),
		getEditorCaptionSettings: () => dispatchEditorCommand({ type: "get-caption-settings" }),
		setEditorCaptionSettings: (settings: ApiCaptionSettings) =>
			dispatchEditorCommand({ type: "set-caption-settings", settings }),
		importEditorCaptions: (captions: ApiCaptionCue[]) =>
			dispatchEditorCommand({ type: "set-captions", captions }),
		async exportEditorCaptions(format: ApiCaptionTextFormat) {
			const result = await dispatchEditorCommand({ type: "get-captions" });
			const captions = getCaptionsFromEditorResult(result);
			return {
				format,
				content: serializeCaptionText(captions, format),
				count: captions.length,
			};
		},
		async generateCaptions(request: ApiCaptionGenerateRequest) {
			const result = await deps.generateCaptions(request);
			const captions = getCaptionsFromEditorResult(result);
			if (request.applyToEditor && captions.length > 0) {
				await dispatchEditorCommand({ type: "set-captions", captions });
			}
			return result;
		},
	};
}
