import { useEffect, useRef } from "react";
import {
	type ApiEditorCommand,
	type ApiEditorCommandResult,
	type ApiEditorCommandState,
	applyApiEditorCommand,
} from "./apiEditorCommands";
import type { EditorProjectData } from "./projectPersistence";

type ProjectCommandResult = ApiEditorCommandResult & {
	project?: EditorProjectData;
	path?: string | null;
};

type UseApiEditorCommandsOptions = {
	commandState: ApiEditorCommandState;
	applyCommandState: (state: ApiEditorCommandState) => void;
	suggestZooms: () => boolean;
	currentProject: EditorProjectData | null;
	currentProjectPath: string | null;
	applyLoadedProject: (candidate: unknown, path?: string | null) => Promise<boolean>;
	markProjectSaved: (project: unknown, path: string | null) => ProjectCommandResult;
};

export function useApiEditorCommands({
	commandState,
	applyCommandState,
	suggestZooms,
	currentProject,
	currentProjectPath,
	applyLoadedProject,
	markProjectSaved,
}: UseApiEditorCommandsOptions) {
	const commandStateRef = useRef(commandState);
	const applyCommandStateRef = useRef(applyCommandState);
	const suggestZoomsRef = useRef(suggestZooms);
	const currentProjectRef = useRef(currentProject);
	const currentProjectPathRef = useRef(currentProjectPath);
	const applyLoadedProjectRef = useRef(applyLoadedProject);
	const markProjectSavedRef = useRef(markProjectSaved);

	useEffect(() => {
		commandStateRef.current = commandState;
		applyCommandStateRef.current = applyCommandState;
		suggestZoomsRef.current = suggestZooms;
		currentProjectRef.current = currentProject;
		currentProjectPathRef.current = currentProjectPath;
		applyLoadedProjectRef.current = applyLoadedProject;
		markProjectSavedRef.current = markProjectSaved;
	});

	useEffect(() => {
		const electronAPI = window.electronAPI;
		if (
			typeof electronAPI?.onApiEditorCommand !== "function" ||
			typeof electronAPI?.completeApiEditorCommand !== "function"
		) {
			return;
		}

		return electronAPI.onApiEditorCommand((command) => {
			void (async () => {
				let result: ApiEditorCommandResult;
				try {
					if (command.type === "suggest-zooms") {
						result = suggestZoomsRef.current()
							? { success: true }
							: { success: false, error: "Timeline editor is not available" };
						await electronAPI.completeApiEditorCommand(command.commandId, result);
						return;
					}

					if (command.type === "get-project") {
						const project = currentProjectRef.current;
						result = project
							? {
									success: true,
									project,
									path: currentProjectPathRef.current,
								}
							: { success: false, error: "Current project is not available" };
						await electronAPI.completeApiEditorCommand(command.commandId, result);
						return;
					}

					if (command.type === "load-project") {
						const path = typeof command.path === "string" ? command.path : null;
						const restored = await applyLoadedProjectRef.current(command.project, path);
						result = restored
							? { success: true, project: command.project, path }
							: { success: false, error: "Invalid project file format" };
						await electronAPI.completeApiEditorCommand(command.commandId, result);
						return;
					}

					if (command.type === "mark-project-saved") {
						const path = typeof command.path === "string" ? command.path : null;
						const marked = markProjectSavedRef.current(command.project, path);
						if (marked.success) {
							currentProjectRef.current = marked.project ?? null;
							currentProjectPathRef.current = marked.path ?? null;
						}
						await electronAPI.completeApiEditorCommand(command.commandId, marked);
						return;
					}

					const currentState = commandStateRef.current;
					const applied = applyApiEditorCommand(
						command as ApiEditorCommand,
						currentState,
					);
					if (applied.result.success && applied.state !== currentState) {
						commandStateRef.current = applied.state;
						applyCommandStateRef.current(applied.state);
					}
					result = applied.result;
				} catch (error) {
					result = {
						success: false,
						error: error instanceof Error ? error.message : String(error),
					};
				}

				await electronAPI.completeApiEditorCommand(command.commandId, result);
			})();
		});
	}, []);
}
