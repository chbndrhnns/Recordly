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
import type { ApiProfile, ApiProfileCreateRequest } from "./profiles";
import { deriveApiProfileId } from "./profiles";
import type { ApiProjectLoadRequest, ApiProjectSaveRequest } from "./projects";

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
	listProjectFiles: () => Promise<unknown>;
	saveProjectFile: (project: unknown, request: ApiProjectSaveRequest) => Promise<unknown>;
	loadProjectFile: (request: ApiProjectLoadRequest) => Promise<unknown>;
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
	const profiles = new Map<string, ApiProfile>();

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

	function cloneConfig(config: ApiConfig): ApiConfig {
		return {
			...(config.source ? { source: { ...config.source } } : {}),
			...(config.recording ? { recording: { ...config.recording } } : {}),
			...(config.export ? { export: { ...config.export } } : {}),
		};
	}

	function cloneProfile(profile: ApiProfile): ApiProfile {
		return {
			...profile,
			config: cloneConfig(profile.config),
		};
	}

	async function setConfig(config: ApiConfig) {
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

	function getProjectFromEditorResult(result: unknown) {
		if (!result || typeof result !== "object") {
			throw new Error("Current project is not available");
		}
		const candidate = result as { project?: unknown };
		if (!candidate.project || typeof candidate.project !== "object") {
			throw new Error("Current project is not available");
		}
		return candidate.project;
	}

	function getLoadedProjectFromResult(result: unknown) {
		if (!result || typeof result !== "object") {
			throw new Error("Project load failed");
		}
		const candidate = result as { success?: unknown; project?: unknown; message?: unknown };
		if (candidate.success === false) {
			throw new Error(
				typeof candidate.message === "string" ? candidate.message : "Project load failed",
			);
		}
		if (!candidate.project || typeof candidate.project !== "object") {
			throw new Error("Loaded project data is missing");
		}
		return candidate.project;
	}

	function getSavedProjectSyncPayload(
		project: unknown,
		result: unknown,
		request: ApiProjectSaveRequest,
	) {
		if (!result || typeof result !== "object") {
			return null;
		}
		const candidate = result as {
			success?: unknown;
			path?: unknown;
			projectId?: unknown;
		};
		if (candidate.success === false) {
			return null;
		}
		if (!project || typeof project !== "object" || Array.isArray(project)) {
			return null;
		}
		const path =
			typeof candidate.path === "string"
				? candidate.path
				: typeof request.path === "string"
					? request.path
					: null;
		const savedProject =
			typeof candidate.projectId === "string" && candidate.projectId.trim().length > 0
				? { ...project, projectId: candidate.projectId }
				: project;
		return { path, project: savedProject };
	}

	return {
		getStatus: deps.getStatus,
		listSources: deps.listSources,
		setConfig,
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
		listProjects: deps.listProjectFiles,
		getCurrentProject: async () => {
			try {
				return await dispatchEditorCommand({ type: "get-project" });
			} catch (error) {
				if (
					error instanceof Error &&
					/Current project is not available|No video loaded/.test(error.message)
				) {
					return null;
				}
				throw error;
			}
		},
		async saveProject(request: ApiProjectSaveRequest) {
			const usesCurrentEditorProject = request.project === undefined;
			const project =
				request.project ??
				getProjectFromEditorResult(await dispatchEditorCommand({ type: "get-project" }));
			const result = await deps.saveProjectFile(project, request);
			if (usesCurrentEditorProject) {
				const syncPayload = getSavedProjectSyncPayload(project, result, request);
				if (syncPayload) {
					await dispatchEditorCommand({
						type: "mark-project-saved",
						path: syncPayload.path,
						project: syncPayload.project,
					});
				}
			}
			return result;
		},
		async loadProject(request: ApiProjectLoadRequest) {
			const result = await deps.loadProjectFile(request);
			const project = getLoadedProjectFromResult(result);
			await dispatchEditorCommand({
				type: "load-project",
				project,
				path:
					result &&
					typeof result === "object" &&
					typeof (result as { path?: unknown }).path === "string"
						? (result as { path: string }).path
						: request.path,
			});
			return result;
		},
		listProfiles: async () => ({
			profiles: Array.from(profiles.values(), cloneProfile),
		}),
		async createProfile(request: ApiProfileCreateRequest) {
			const id = request.id ?? deriveApiProfileId(request.name);
			const existing = profiles.get(id);
			const now = new Date().toISOString();
			const profile: ApiProfile = {
				id,
				name: request.name,
				config: cloneConfig(request.config),
				createdAt: existing?.createdAt ?? now,
				updatedAt: now,
			};
			profiles.set(id, profile);
			return { profile: cloneProfile(profile) };
		},
		async getProfile(id: string) {
			const profile = profiles.get(id);
			return profile ? { profile: cloneProfile(profile) } : null;
		},
		async deleteProfile(id: string) {
			return { deleted: profiles.delete(id) };
		},
		async applyProfile(id: string) {
			const profile = profiles.get(id);
			if (!profile) {
				return null;
			}
			const applied = await setConfig(cloneConfig(profile.config));
			return {
				profile: cloneProfile(profile),
				applied,
			};
		},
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
