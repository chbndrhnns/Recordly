import type { ApiConfig, ApiExportRequest } from "./config";
import { resolveApiSourceSelector } from "./config";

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
	};
}
