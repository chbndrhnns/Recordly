import { describe, expect, it } from "vitest";

import {
	normalizeApiConfigPayload,
	resolveApiModeConfig,
	resolveApiSourceSelector,
} from "./config";

describe("resolveApiModeConfig", () => {
	it("keeps API mode disabled by default", () => {
		expect(resolveApiModeConfig({ argv: [], env: {} })).toMatchObject({
			enabled: false,
			host: "127.0.0.1",
			port: 0,
			token: null,
		});
	});

	it("enables API mode from argv and reads host, port, and token from env", () => {
		expect(
			resolveApiModeConfig({
				argv: ["--api"],
				env: {
					RECORDLY_API_HOST: "127.0.0.1",
					RECORDLY_API_PORT: "49321",
					RECORDLY_API_TOKEN: "secret-token",
				},
			}),
		).toEqual({
			enabled: true,
			host: "127.0.0.1",
			port: 49321,
			token: "secret-token",
		});
	});
});

describe("normalizeApiConfigPayload", () => {
	it("normalizes the MVP recording and export config contract", () => {
		const result = normalizeApiConfigPayload({
			source: { id: "screen:1:0" },
			recording: {
				microphoneEnabled: true,
				microphoneDeviceId: "mic-1",
				systemAudioEnabled: false,
				countdownDelay: 0,
				recordingsDirectory: "/tmp/Recordly API",
			},
			export: {
				outputPath: "/tmp/out.mp4",
				encodingMode: "balanced",
				quality: "good",
				fps: 60,
				includeCaptionSidecar: true,
			},
		});

		expect(result).toEqual({
			success: true,
			config: {
				source: { id: "screen:1:0" },
				recording: {
					microphoneEnabled: true,
					microphoneDeviceId: "mic-1",
					systemAudioEnabled: false,
					countdownDelay: 0,
					recordingsDirectory: "/tmp/Recordly API",
				},
				export: {
					outputPath: "/tmp/out.mp4",
					encodingMode: "balanced",
					quality: "good",
					fps: 60,
					includeCaptionSidecar: true,
				},
			},
		});
	});

	it("rejects invalid primitive values instead of silently accepting them", () => {
		expect(
			normalizeApiConfigPayload({
				recording: { microphoneEnabled: "yes" },
			}),
		).toMatchObject({
			success: false,
			status: 400,
		});

		expect(
			normalizeApiConfigPayload({
				export: { encodingMode: "slow" },
			}),
		).toMatchObject({
			success: false,
			status: 400,
		});
	});
});

describe("resolveApiSourceSelector", () => {
	it("selects sources by id first, then by display id, then by exact normalized name", () => {
		const sources = [
			{ id: "screen:1:0", name: "Screen 1", display_id: "101", sourceType: "screen" },
			{ id: "window:2:0", name: "Terminal", display_id: "101", sourceType: "window" },
		];

		expect(resolveApiSourceSelector(sources, { id: "window:2:0" })?.id).toBe("window:2:0");
		expect(resolveApiSourceSelector(sources, { displayId: "101", type: "screen" })?.id).toBe(
			"screen:1:0",
		);
		expect(resolveApiSourceSelector(sources, { name: " terminal " })?.id).toBe("window:2:0");
	});
});
