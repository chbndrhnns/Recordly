import { describe, expect, it } from "vitest";

import { normalizeApiProjectLoadPayload, normalizeApiProjectSavePayload } from "./projects";

describe("normalizeApiProjectSavePayload", () => {
	it("normalizes explicit save paths and optional project payloads", () => {
		expect(
			normalizeApiProjectSavePayload({
				path: "/tmp/demo.recordly",
				project: {
					version: 1,
					videoPath: "/tmp/demo.mp4",
					editor: {},
				},
				thumbnailDataUrl: null,
			}),
		).toEqual({
			success: true,
			config: {
				path: "/tmp/demo.recordly",
				project: {
					version: 1,
					videoPath: "/tmp/demo.mp4",
					editor: {},
				},
				thumbnailDataUrl: null,
			},
		});
	});

	it("accepts saving the current editor project without an explicit project payload", () => {
		expect(normalizeApiProjectSavePayload({ path: "/tmp/current.recordly" })).toEqual({
			success: true,
			config: {
				path: "/tmp/current.recordly",
			},
		});
	});

	it("rejects invalid save payloads", () => {
		expect(normalizeApiProjectSavePayload({ path: "" })).toMatchObject({
			success: false,
			status: 400,
			error: "path must not be empty",
		});

		expect(normalizeApiProjectSavePayload({ project: [] })).toMatchObject({
			success: false,
			status: 400,
			error: "project must be an object",
		});

		expect(
			normalizeApiProjectSavePayload({
				path: "/tmp/demo.recordly",
				project: {},
			}),
		).toMatchObject({
			success: false,
			status: 400,
			error: "project.version must be a number",
		});

		expect(
			normalizeApiProjectSavePayload({
				path: "/tmp/demo.recordly",
				thumbnailDataUrl: "data:image/jpeg;base64,abc",
			}),
		).toMatchObject({
			success: false,
			status: 400,
			error: "thumbnailDataUrl must be a PNG data URL or null",
		});
	});
});

describe("normalizeApiProjectLoadPayload", () => {
	it("normalizes the required project path", () => {
		expect(normalizeApiProjectLoadPayload({ path: "/tmp/demo.recordly" })).toEqual({
			success: true,
			config: { path: "/tmp/demo.recordly" },
		});
	});

	it("rejects missing paths", () => {
		expect(normalizeApiProjectLoadPayload({})).toMatchObject({
			success: false,
			status: 400,
			error: "path must be a string",
		});
	});
});
