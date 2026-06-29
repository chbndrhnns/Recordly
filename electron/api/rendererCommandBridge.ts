import { type BrowserWindow, ipcMain } from "electron";

export type ApiRendererCommandResult = {
	success: boolean;
	[key: string]: unknown;
};

type PendingCommand = {
	resolve: (result: ApiRendererCommandResult) => void;
	reject: (error: Error) => void;
	timeout: NodeJS.Timeout;
};

export function createApiRendererCommandBridge({
	commandChannel,
	resultChannel,
	timeoutMs = 120_000,
}: {
	commandChannel: string;
	resultChannel: string;
	timeoutMs?: number;
}) {
	const pending = new Map<string, PendingCommand>();
	let nextCommandId = 1;
	let registered = false;

	function register() {
		if (registered) {
			return;
		}
		registered = true;

		ipcMain.handle(
			resultChannel,
			(_event, payload: { commandId?: string; result?: ApiRendererCommandResult }) => {
				const commandId = payload?.commandId;
				if (!commandId) {
					return { success: false, error: "Missing commandId" };
				}

				const command = pending.get(commandId);
				if (!command) {
					return { success: false, error: "Command not pending" };
				}

				pending.delete(commandId);
				clearTimeout(command.timeout);
				command.resolve(payload.result ?? { success: true });
				return { success: true };
			},
		);
	}

	async function send(
		window: BrowserWindow | null,
		payload: Record<string, unknown>,
	): Promise<ApiRendererCommandResult> {
		register();

		if (!window || window.isDestroyed()) {
			throw new Error("Renderer window is not available");
		}

		if (window.webContents.isLoadingMainFrame()) {
			await new Promise<void>((resolve) => {
				window.webContents.once("did-finish-load", () => resolve());
			});
		}

		const commandId = `api-command-${nextCommandId++}`;
		return new Promise<ApiRendererCommandResult>((resolve, reject) => {
			const timeout = setTimeout(() => {
				pending.delete(commandId);
				reject(new Error(`Timed out waiting for renderer command ${commandId}`));
			}, timeoutMs);

			pending.set(commandId, { resolve, reject, timeout });
			window.webContents.send(commandChannel, {
				...payload,
				commandId,
			});
		});
	}

	return { register, send };
}
