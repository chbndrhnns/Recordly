import { describe, expect, it, vi } from "vitest";

import { ensureApiHudWindow } from "./hudWindow";

describe("ensureApiHudWindow", () => {
	it("reuses an existing live HUD window", () => {
		const existing = { isDestroyed: vi.fn(() => false) };
		const createHudOverlayWindow = vi.fn();

		expect(
			ensureApiHudWindow({
				getHudOverlayWindow: () => existing,
				createHudOverlayWindow,
			}),
		).toBe(existing);
		expect(createHudOverlayWindow).not.toHaveBeenCalled();
	});

	it("creates a HUD directly when none exists", () => {
		const created = { isDestroyed: vi.fn(() => false) };
		const createHudOverlayWindow = vi.fn(() => created);

		expect(
			ensureApiHudWindow({
				getHudOverlayWindow: () => null,
				createHudOverlayWindow,
			}),
		).toBe(created);
		expect(createHudOverlayWindow).toHaveBeenCalledTimes(1);
	});

	it("creates a replacement HUD when the tracked HUD is destroyed", () => {
		const destroyed = { isDestroyed: vi.fn(() => true) };
		const created = { isDestroyed: vi.fn(() => false) };

		expect(
			ensureApiHudWindow({
				getHudOverlayWindow: () => destroyed,
				createHudOverlayWindow: vi.fn(() => created),
			}),
		).toBe(created);
	});
});
