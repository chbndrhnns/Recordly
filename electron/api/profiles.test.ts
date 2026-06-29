import { describe, expect, it } from "vitest";

import { getApiProfileSchema, normalizeApiProfileCreatePayload } from "./profiles";

describe("normalizeApiProfileCreatePayload", () => {
	it("normalizes a named profile with API config defaults", () => {
		expect(
			normalizeApiProfileCreatePayload({
				id: "daily-demo",
				name: "Daily demo",
				config: {
					source: { displayId: "1", type: "screen" },
					recording: {
						microphoneEnabled: true,
						systemAudioEnabled: false,
						countdownDelay: 0,
					},
					export: {
						encodingMode: "balanced",
						quality: "good",
						fps: 60,
						includeCaptionSidecar: true,
					},
				},
			}),
		).toEqual({
			success: true,
			config: {
				id: "daily-demo",
				name: "Daily demo",
				config: {
					source: { displayId: "1", type: "screen" },
					recording: {
						microphoneEnabled: true,
						systemAudioEnabled: false,
						countdownDelay: 0,
					},
					export: {
						encodingMode: "balanced",
						quality: "good",
						fps: 60,
						includeCaptionSidecar: true,
					},
				},
			},
		});
	});

	it("rejects unsupported profile and nested config values", () => {
		expect(normalizeApiProfileCreatePayload({ name: "", config: {} })).toMatchObject({
			success: false,
			status: 400,
			error: "name must not be empty",
		});

		expect(
			normalizeApiProfileCreatePayload({
				name: "Bad export",
				config: { export: { fps: 25 } },
			}),
		).toMatchObject({
			success: false,
			status: 400,
			error: "fps must be 24, 30, or 60",
		});
	});
});

describe("getApiProfileSchema", () => {
	it("describes the supported profile config fields and enum values", () => {
		const schema = getApiProfileSchema();

		expect(schema).toMatchObject({
			$schema: "https://json-schema.org/draft/2020-12/schema",
			title: "Recordly API profile",
			type: "object",
			required: ["name", "config"],
		});
		expect(schema.properties.config.properties.export.properties.fps.enum).toEqual([
			24, 30, 60,
		]);
		expect(schema.properties.config.properties.export.properties.quality.enum).toEqual([
			"medium",
			"good",
			"high",
			"source",
		]);
		expect(
			schema.properties.config.properties.recording.properties.countdownDelay,
		).toMatchObject({
			type: "integer",
			minimum: 0,
			maximum: 60,
		});
	});
});
