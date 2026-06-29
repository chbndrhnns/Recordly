import { useEffect, useRef } from "react";

export type ApiRecordingStartOptions = {
	microphoneEnabled?: boolean;
	microphoneDeviceId?: string | null;
	systemAudioEnabled?: boolean;
};

export type ApiRecordingCommandResult = {
	success: boolean;
	recording?: boolean;
	videoPath?: string;
	webcamPath?: string | null;
	error?: string;
};

type UseApiRecordingCommandsOptions = {
	startRecording: (options?: ApiRecordingStartOptions) => Promise<ApiRecordingCommandResult>;
	stopRecording: () => Promise<ApiRecordingCommandResult>;
};

export function useApiRecordingCommands({
	startRecording,
	stopRecording,
}: UseApiRecordingCommandsOptions) {
	const startRecordingRef = useRef(startRecording);
	const stopRecordingRef = useRef(stopRecording);

	useEffect(() => {
		startRecordingRef.current = startRecording;
		stopRecordingRef.current = stopRecording;
	});

	useEffect(() => {
		if (
			typeof window.electronAPI?.onApiRecordingCommand !== "function" ||
			typeof window.electronAPI?.completeApiRecordingCommand !== "function"
		) {
			return;
		}

		return window.electronAPI.onApiRecordingCommand((command) => {
			void (async () => {
				let result: ApiRecordingCommandResult;
				try {
					if (command.type === "start") {
						result = await startRecordingRef.current(command.config?.recording ?? {});
					} else if (command.type === "stop") {
						result = await stopRecordingRef.current();
					} else {
						result = {
							success: false,
							error: `Unsupported API command: ${command.type}`,
						};
					}
				} catch (error) {
					result = {
						success: false,
						error: error instanceof Error ? error.message : String(error),
					};
				}

				await window.electronAPI.completeApiRecordingCommand(command.commandId, result);
			})();
		});
	}, []);
}
