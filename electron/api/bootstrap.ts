import { randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { BrowserWindow, type BrowserWindow as ElectronBrowserWindow } from "electron";
import { generateAutoCaptionsFromVideo } from "../ipc/captions/generate";
import { LEGACY_PROJECT_FILE_EXTENSIONS, PROJECT_FILE_EXTENSION } from "../ipc/constants";
import {
	listProjectLibraryEntries,
	loadProjectFromPath,
	persistRecordingsDirectorySetting,
	rememberRecentProject,
	saveProjectThumbnail,
} from "../ipc/project/manager";
import { writeCountdownDelay, writeRecordingPreferences } from "../ipc/register/settings";
import { getApiDesktopSources } from "../ipc/register/sources";
import { currentProjectPath, setCurrentProjectPath, setSelectedSource } from "../ipc/state";
import type { SelectedSource } from "../ipc/types";
import { createRecordlyApiHandlers, getSmokeExportQueryForApiRequest } from "./appAdapter";
import type { ApiExportRequest } from "./config";
import { resolveApiModeConfig } from "./config";
import { getApiSmokeExportResult } from "./exportResult";
import { ensureApiHudWindow } from "./hudWindow";
import type { ApiProjectLoadRequest, ApiProjectSaveRequest } from "./projects";
import { createApiRendererCommandBridge } from "./rendererCommandBridge";
import { createRecordlyApiServer } from "./server";

type ApiModeStartOptions = {
	argv?: string[];
	env?: Partial<NodeJS.ProcessEnv>;
};

type ApiModeStatus = {
	recording: boolean;
	sourceName: string | null;
};

type RecordlyApiModeControllerOptions = {
	getStatus: () => ApiModeStatus;
	onSelectedSourceNameChange: (sourceName: string) => void;
	createEditorWindow: (queryOverride?: Record<string, string>) => ElectronBrowserWindow;
	createEditorWindowForCommands: () => ElectronBrowserWindow;
	getMainWindow: () => ElectronBrowserWindow | null;
	setMainWindow: (window: ElectronBrowserWindow) => void;
	getHudOverlayWindow: () => ElectronBrowserWindow | null;
	createHudOverlayWindow: () => ElectronBrowserWindow;
};

export type RecordlyApiModeController = {
	start: (options?: ApiModeStartOptions) => Promise<boolean>;
	close: () => Promise<void>;
};

function broadcastApiSelectedSourceChange(source: SelectedSource | null) {
	for (const window of BrowserWindow.getAllWindows()) {
		if (!window.isDestroyed()) {
			window.webContents.send("selected-source-changed", source);
		}
	}
}

async function setApiRecordingsDirectory(directoryPath: string) {
	const resolvedPath = path.resolve(directoryPath);
	await fs.mkdir(resolvedPath, { recursive: true });
	await fs.access(resolvedPath, fsConstants.W_OK);
	await persistRecordingsDirectorySetting(resolvedPath);
	return { success: true, path: resolvedPath };
}

function getApiProjectId(projectData: unknown) {
	if (!projectData || typeof projectData !== "object") {
		return null;
	}
	const projectId = (projectData as { projectId?: unknown }).projectId;
	return typeof projectId === "string" && projectId.trim().length > 0 ? projectId : null;
}

function withApiProjectId(projectData: unknown, projectId: string) {
	if (!projectData || typeof projectData !== "object" || Array.isArray(projectData)) {
		return projectData;
	}
	return {
		...projectData,
		projectId,
	};
}

function ensureApiProjectDataHasProjectId(projectData: unknown) {
	const existingProjectId = getApiProjectId(projectData);
	if (existingProjectId) {
		return { projectId: existingProjectId, projectData };
	}
	const projectId = randomUUID();
	return {
		projectId,
		projectData: withApiProjectId(projectData, projectId),
	};
}

function hasApiProjectSaveExtension(filePath: string) {
	const extension = path.extname(filePath).replace(/^\./, "").toLowerCase();
	return [PROJECT_FILE_EXTENSION, ...LEGACY_PROJECT_FILE_EXTENSIONS, "json"].includes(extension);
}

async function saveApiProjectFile(projectData: unknown, request: ApiProjectSaveRequest) {
	const targetPath = request.path
		? path.resolve(request.path)
		: currentProjectPath
			? path.resolve(currentProjectPath)
			: null;
	if (!targetPath) {
		throw new Error("Project save requires path when no current project is active");
	}
	if (!hasApiProjectSaveExtension(targetPath)) {
		throw new Error("Project save path must end with .recordly or .json");
	}

	const preparedProject = ensureApiProjectDataHasProjectId(projectData);
	await fs.mkdir(path.dirname(targetPath), { recursive: true });
	await fs.writeFile(targetPath, JSON.stringify(preparedProject.projectData, null, 2), "utf-8");
	if (request.project === undefined) {
		setCurrentProjectPath(targetPath);
	}
	await saveProjectThumbnail(targetPath, request.thumbnailDataUrl);
	await rememberRecentProject(targetPath);
	return {
		success: true,
		path: targetPath,
		projectId: preparedProject.projectId,
		message: "Project saved successfully",
	};
}

async function listApiProjectFiles() {
	const library = await listProjectLibraryEntries();
	return {
		success: true,
		projectsDir: library.projectsDir,
		entries: library.entries,
	};
}

async function loadApiProjectFile(request: ApiProjectLoadRequest) {
	const result = await loadProjectFromPath(request.path);
	if (!result.success) {
		throw new Error(result.message || "Failed to load project file");
	}
	return result;
}

export function createRecordlyApiModeController({
	getStatus,
	onSelectedSourceNameChange,
	createEditorWindow,
	createEditorWindowForCommands,
	getMainWindow,
	setMainWindow,
	getHudOverlayWindow,
	createHudOverlayWindow,
}: RecordlyApiModeControllerOptions): RecordlyApiModeController {
	let recordlyApiServer: ReturnType<typeof createRecordlyApiServer> | null = null;
	const apiRecordingCommandBridge = createApiRendererCommandBridge({
		commandChannel: "api-recording-command",
		resultChannel: "api-recording-command-result",
	});
	const apiEditorCommandBridge = createApiRendererCommandBridge({
		commandChannel: "api-editor-command",
		resultChannel: "api-editor-command-result",
	});

	function ensureHudWindowForApi() {
		const hud = ensureApiHudWindow({
			getHudOverlayWindow,
			createHudOverlayWindow,
		});
		const mainWindow = getMainWindow();
		if (!mainWindow || mainWindow.isDestroyed()) {
			setMainWindow(hud);
		}
		return hud;
	}

	async function dispatchApiRecordingCommand(
		payload: Record<string, unknown>,
	): Promise<Record<string, unknown>> {
		const result = await apiRecordingCommandBridge.send(ensureHudWindowForApi(), payload);
		if (!result.success) {
			throw new Error(
				typeof result.error === "string" ? result.error : "API recording command failed",
			);
		}
		return result;
	}

	async function dispatchApiEditorCommand(
		payload: Record<string, unknown>,
	): Promise<Record<string, unknown>> {
		const result = await apiEditorCommandBridge.send(createEditorWindowForCommands(), payload);
		if (!result.success) {
			throw new Error(
				typeof result.error === "string" ? result.error : "API editor command failed",
			);
		}
		return result;
	}

	async function runApiSmokeExport(request: ApiExportRequest) {
		if (!request.outputPath) {
			throw new Error("API export requires outputPath");
		}

		const query = getSmokeExportQueryForApiRequest(request);
		const exportWindow = createEditorWindow(query);
		const outputPath = path.resolve(request.outputPath);

		return await new Promise((resolve, reject) => {
			const timeout = setTimeout(
				() => {
					if (!exportWindow.isDestroyed()) {
						exportWindow.close();
					}
					reject(new Error("Timed out waiting for API export to finish"));
				},
				10 * 60 * 1000,
			);

			exportWindow.once("closed", async () => {
				clearTimeout(timeout);
				try {
					resolve(await getApiSmokeExportResult({ outputPath }));
				} catch (error) {
					reject(error);
				}
			});
		});
	}

	return {
		async start({ argv = process.argv, env = process.env }: ApiModeStartOptions = {}) {
			const apiModeConfig = resolveApiModeConfig({ argv, env });
			if (!apiModeConfig.enabled) {
				return false;
			}

			const apiToken = apiModeConfig.token ?? randomUUID();
			if (!apiModeConfig.token) {
				console.warn(`[api] RECORDLY_API_TOKEN was not set. Generated token: ${apiToken}`);
			}

			recordlyApiServer = createRecordlyApiServer({
				token: apiToken,
				handlers: createRecordlyApiHandlers({
					getStatus: async () => ({
						api: true,
						...getStatus(),
					}),
					listSources: getApiDesktopSources,
					selectSource: async (source) => {
						const selected = source as SelectedSource;
						setSelectedSource(selected);
						onSelectedSourceNameChange(selected.name);
						broadcastApiSelectedSourceChange(selected);
						return selected;
					},
					saveRecordingPreferences: writeRecordingPreferences,
					setCountdownDelay: writeCountdownDelay,
					setRecordingsDirectory: setApiRecordingsDirectory,
					startRecording: async (config) =>
						dispatchApiRecordingCommand({ type: "start", config }),
					stopRecording: async () => dispatchApiRecordingCommand({ type: "stop" }),
					exportRecording: runApiSmokeExport,
					listProjectFiles: listApiProjectFiles,
					saveProjectFile: saveApiProjectFile,
					loadProjectFile: loadApiProjectFile,
					dispatchEditorCommand: dispatchApiEditorCommand,
					generateCaptions: async (request) => generateAutoCaptionsFromVideo(request),
				}),
			});

			await recordlyApiServer.listen({
				host: apiModeConfig.host,
				port: apiModeConfig.port,
			});
			console.log(`[api] Recordly API listening on ${recordlyApiServer.url}`);
			return true;
		},
		async close() {
			if (!recordlyApiServer) {
				return;
			}
			await recordlyApiServer.close();
			recordlyApiServer = null;
		},
	};
}
