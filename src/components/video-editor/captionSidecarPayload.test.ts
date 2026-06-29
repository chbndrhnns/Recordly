import { describe, expect, it } from "vitest";

import { buildCaptionSidecarPayload } from "./captionSidecarPayload";
import { DEFAULT_AUTO_CAPTION_SETTINGS } from "./types";

describe("buildCaptionSidecarPayload", () => {
	it("builds a sidecar payload from enabled captions without depending on the UI toggle", () => {
		expect(
			buildCaptionSidecarPayload(
				[{ id: "caption-1", startMs: 0, endMs: 1000, text: "Hello" }],
				{ ...DEFAULT_AUTO_CAPTION_SETTINGS, enabled: true },
			),
		).toEqual({
			format: "both",
			cues: [{ startMs: 0, endMs: 1000, text: "Hello" }],
		});
	});

	it("omits invalid or disabled caption sidecars", () => {
		expect(
			buildCaptionSidecarPayload(
				[{ id: "caption-1", startMs: 0, endMs: 1000, text: "Hello" }],
				{ ...DEFAULT_AUTO_CAPTION_SETTINGS, enabled: false },
			),
		).toBeUndefined();

		expect(
			buildCaptionSidecarPayload(
				[{ id: "caption-1", startMs: 1000, endMs: 1000, text: "Hello" }],
				{ ...DEFAULT_AUTO_CAPTION_SETTINGS, enabled: true },
			),
		).toBeUndefined();
	});
});
