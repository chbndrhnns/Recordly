import { parseSrtCues } from "../ipc/captions/parser";
import { serializeSrt, serializeVtt } from "../ipc/register/exportCaptionSidecars";
import type { ApiNormalizeResult } from "./config";
import type { ApiCaptionCue } from "./editorState";

export type ApiCaptionTextFormat = "srt" | "vtt";

export type ApiCaptionGenerateRequest = {
	videoPath: string;
	whisperExecutablePath?: string;
	whisperModelPath: string;
	language?: string;
	applyToEditor?: boolean;
};

function normalize<T>(callback: () => T): ApiNormalizeResult<T> {
	try {
		return { success: true, config: callback() };
	} catch (error) {
		return {
			success: false,
			status: 400,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function normalizeNonEmptyString(value: unknown, field: string): string {
	if (typeof value !== "string") {
		throw new Error(`${field} must be a string`);
	}
	const trimmed = value.trim();
	if (!trimmed) {
		throw new Error(`${field} must not be empty`);
	}
	return trimmed;
}

function normalizeFormat(value: unknown): ApiCaptionTextFormat {
	if (value !== "srt" && value !== "vtt") {
		throw new Error("format must be srt or vtt");
	}
	return value;
}

function parseVttTimestamp(value: string): number | null {
	const parts = value.trim().split(":");
	if (parts.length !== 2 && parts.length !== 3) {
		return null;
	}

	const secondsPart = parts[parts.length - 1];
	const secondsMatch = secondsPart?.match(/^(\d{2})\.(\d{3})$/);
	if (!secondsMatch) {
		return null;
	}

	const seconds = Number(secondsMatch[1]);
	const milliseconds = Number(secondsMatch[2]);
	const minutes = Number(parts[parts.length - 2]);
	const hours = parts.length === 3 ? Number(parts[0]) : 0;
	if (![hours, minutes, seconds, milliseconds].every(Number.isFinite)) {
		return null;
	}

	return hours * 3_600_000 + minutes * 60_000 + seconds * 1000 + milliseconds;
}

function parseVttCues(content: string): ApiCaptionCue[] {
	return content
		.replace(/^\uFEFF/, "")
		.split(/\r?\n\r?\n/)
		.map((block, index) => {
			const lines = block
				.split(/\r?\n/)
				.map((line) => line.trim())
				.filter((line) => line.length > 0);
			if (lines[0]?.toUpperCase().startsWith("WEBVTT")) {
				return null;
			}
			const timingLine = lines.find((line) => line.includes("-->"));
			if (!timingLine) {
				return null;
			}
			const [rawStart, rawEndWithSettings] = timingLine
				.split("-->")
				.map((part) => part.trim());
			const rawEnd = rawEndWithSettings?.split(/\s+/)[0];
			const startMs = parseVttTimestamp(rawStart);
			const endMs = parseVttTimestamp(rawEnd ?? "");
			if (startMs == null || endMs == null || endMs <= startMs) {
				return null;
			}
			const text = lines
				.slice(lines.indexOf(timingLine) + 1)
				.filter((line) => !line.startsWith("NOTE"))
				.join("\n")
				.trim();
			if (!text) {
				return null;
			}
			return {
				id: `caption-${index + 1}`,
				startMs,
				endMs,
				text,
			};
		})
		.filter((cue): cue is ApiCaptionCue => cue != null)
		.map((cue, index) => ({ ...cue, id: `caption-${index + 1}` }));
}

export function parseCaptionText({
	format,
	content,
}: {
	format: ApiCaptionTextFormat;
	content: string;
}): ApiCaptionCue[] {
	return format === "srt" ? parseSrtCues(content) : parseVttCues(content);
}

export function serializeCaptionText(
	captions: ApiCaptionCue[],
	format: ApiCaptionTextFormat,
): string {
	const cues = captions.map((caption) => ({
		startMs: caption.startMs,
		endMs: caption.endMs,
		text: caption.text,
	}));
	return format === "srt" ? serializeSrt(cues) : serializeVtt(cues);
}

export function normalizeApiCaptionImportPayload(
	value: unknown,
): ApiNormalizeResult<{ captions: ApiCaptionCue[]; format: ApiCaptionTextFormat }> {
	return normalize(() => {
		if (!isRecord(value)) {
			throw new Error("request body must be an object");
		}
		const content = normalizeNonEmptyString(value.content, "content");
		const format =
			value.format === undefined
				? content.trimStart().toUpperCase().startsWith("WEBVTT")
					? "vtt"
					: "srt"
				: normalizeFormat(value.format);
		const captions = parseCaptionText({ format, content });
		if (captions.length === 0) {
			throw new Error("caption import did not contain any cues");
		}
		return { captions, format };
	});
}

export function normalizeApiCaptionExportFormat(
	value: unknown,
): ApiNormalizeResult<ApiCaptionTextFormat> {
	return normalize(() => normalizeFormat(value ?? "srt"));
}

export function normalizeApiCaptionGeneratePayload(
	value: unknown,
): ApiNormalizeResult<ApiCaptionGenerateRequest> {
	return normalize(() => {
		if (!isRecord(value)) {
			throw new Error("request body must be an object");
		}
		const request: ApiCaptionGenerateRequest = {
			videoPath: normalizeNonEmptyString(value.videoPath, "videoPath"),
			whisperModelPath: normalizeNonEmptyString(value.whisperModelPath, "whisperModelPath"),
		};
		if (value.whisperExecutablePath !== undefined) {
			request.whisperExecutablePath = normalizeNonEmptyString(
				value.whisperExecutablePath,
				"whisperExecutablePath",
			);
		}
		if (value.language !== undefined) {
			request.language = normalizeNonEmptyString(value.language, "language");
		}
		if (value.applyToEditor !== undefined) {
			if (typeof value.applyToEditor !== "boolean") {
				throw new Error("applyToEditor must be a boolean");
			}
			request.applyToEditor = value.applyToEditor;
		}
		return request;
	});
}
