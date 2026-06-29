import type { AutoCaptionSettings, CaptionCue } from "./types";

export type EditorCaptionSidecarPayload = {
	format: "both";
	cues: Array<{
		startMs: number;
		endMs: number;
		text: string;
	}>;
};

export function buildCaptionSidecarPayload(
	captions: CaptionCue[],
	settings: AutoCaptionSettings,
): EditorCaptionSidecarPayload | undefined {
	if (!settings.enabled || captions.length === 0) {
		return undefined;
	}

	const cues = captions
		.filter(
			(cue) =>
				Number.isFinite(cue.startMs) &&
				Number.isFinite(cue.endMs) &&
				cue.endMs > cue.startMs &&
				typeof cue.text === "string" &&
				cue.text.trim().length > 0,
		)
		.map((cue) => ({
			startMs: cue.startMs,
			endMs: cue.endMs,
			text: cue.text,
		}));

	return cues.length > 0 ? { format: "both", cues } : undefined;
}
