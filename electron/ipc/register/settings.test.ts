import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("recording preferences settings", () => {
	let tempRoot: string;

	beforeEach(async () => {
		tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "recordly-settings-"));
		vi.resetModules();
		vi.doMock("electron", () => ({
			app: {
				getVersion: () => "0.0.0-test",
				getPath: (name: string) =>
					name === "userData" ? tempRoot : path.join(tempRoot, name),
				setPath: vi.fn(),
			},
			ipcMain: {
				handle: vi.fn(),
				on: vi.fn(),
			},
		}));
		vi.doMock("../../cursorHider", () => ({
			hideCursor: vi.fn(),
		}));
		vi.doMock("../../windows", () => ({
			closeCountdownWindow: vi.fn(),
			createCountdownWindow: vi.fn(),
			getCountdownWindow: vi.fn(),
		}));
		vi.doMock("../constants", () => ({
			APP_SETTINGS_FILE: path.join(tempRoot, "app-settings.json"),
			COUNTDOWN_SETTINGS_FILE: path.join(tempRoot, "countdown-settings.json"),
			RECORDINGS_SETTINGS_FILE: path.join(tempRoot, "recordings-settings.json"),
			SHORTCUTS_FILE: path.join(tempRoot, "shortcuts.json"),
		}));
	});

	afterEach(async () => {
		vi.resetModules();
		vi.doUnmock("electron");
		vi.doUnmock("../../cursorHider");
		vi.doUnmock("../../windows");
		vi.doUnmock("../constants");
		await fs.rm(tempRoot, { recursive: true, force: true });
	});

	it("clears the saved microphone device when undefined is explicitly provided", async () => {
		const settingsPath = path.join(tempRoot, "recordings-settings.json");
		await fs.writeFile(
			settingsPath,
			JSON.stringify({
				microphoneEnabled: true,
				microphoneDeviceId: "stale-mic",
				systemAudioEnabled: true,
			}),
			"utf-8",
		);
		const { readRecordingPreferences, writeRecordingPreferences } = await import("./settings");

		await writeRecordingPreferences({ microphoneDeviceId: undefined });

		await expect(readRecordingPreferences()).resolves.toMatchObject({
			microphoneEnabled: true,
			microphoneDeviceId: undefined,
			systemAudioEnabled: true,
		});
		await expect(fs.readFile(settingsPath, "utf-8")).resolves.not.toContain("stale-mic");
	});
});
