import { describe, expect, it } from "vitest";

import {
	normalizeApiCaptionExportFormat,
	normalizeApiCaptionGeneratePayload,
	normalizeApiCaptionImportPayload,
	parseCaptionText,
	serializeCaptionText,
} from "./captionText";

describe("caption text API helpers", () => {
	it("parses SRT and VTT captions into editor cues", () => {
		expect(
			parseCaptionText({
				format: "srt",
				content: "1\n00:00:00,000 --> 00:00:01,200\nHello",
			}),
		).toEqual([{ id: "caption-1", startMs: 0, endMs: 1200, text: "Hello" }]);

		expect(
			parseCaptionText({
				format: "vtt",
				content: "WEBVTT\n\n00:00:02.000 --> 00:00:03.500\nWorld",
			}),
		).toEqual([{ id: "caption-1", startMs: 2000, endMs: 3500, text: "World" }]);
	});

	it("serializes editor cues as SRT or VTT text", () => {
		const captions = [{ id: "caption-1", startMs: 0, endMs: 1200, text: "Hello" }];

		expect(serializeCaptionText(captions, "srt")).toContain("00:00:00,000 --> 00:00:01,200");
		expect(serializeCaptionText(captions, "vtt")).toContain("00:00:00.000 --> 00:00:01.200");
	});

	it("normalizes import, export, and generate API payloads", () => {
		expect(
			normalizeApiCaptionImportPayload({
				format: "vtt",
				content: "WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHi",
			}),
		).toMatchObject({
			success: true,
			config: {
				captions: [{ id: "caption-1", text: "Hi" }],
			},
		});

		expect(normalizeApiCaptionExportFormat("vtt")).toEqual({
			success: true,
			config: "vtt",
		});

		expect(
			normalizeApiCaptionGeneratePayload({
				videoPath: "/tmp/input.mp4",
				whisperModelPath: "/tmp/model.bin",
				language: "en",
				applyToEditor: true,
			}),
		).toEqual({
			success: true,
			config: {
				videoPath: "/tmp/input.mp4",
				whisperModelPath: "/tmp/model.bin",
				language: "en",
				applyToEditor: true,
			},
		});
	});
});
