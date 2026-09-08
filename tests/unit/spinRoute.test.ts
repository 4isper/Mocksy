import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST, OPTIONS } from "@/app/api/spin/route";
import { renderSceneToPngBuffer } from "@/lib/server/pngRender";

// The route is tested at the contract level: the renderer itself is covered by
// pngRenderCache.test.ts and the e2e spinRender specs. Mocking it here keeps
// playwright-core (and Chromium) out of the unit suite.
vi.mock("@/lib/server/pngRender", () => ({ renderSceneToPngBuffer: vi.fn() }));

const renderPng = vi.mocked(renderSceneToPngBuffer);

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47];

function spinRequest(body: unknown, url = "http://localhost/api/spin"): Request {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

beforeEach(() => {
  renderPng.mockReset();
});

describe("POST /api/spin", () => {
  it("spins a scene with media and returns a seed", async () => {
    const res = await POST(spinRequest({
      pack: { frames: [{ id: "iphone" }], backgrounds: [{ id: "sunset" }] },
      media: "data:image/png;base64,iVBORw0KGgo=",
      seed: 42
    }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    const body = await res.json();
    expect(body.seed).toBe(42);
    expect(body.scene.frame).toBe("iphone");
    expect(body.scene.layers[0].mediaUrl).toBe("data:image/png;base64,iVBORw0KGgo=");
  });

  it("rejects non-data media URLs", async () => {
    const res = await POST(spinRequest({ media: "https://example.com/img.png", seed: 1 }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(
      "`media` must be a data URL (data:image/*;base64,... or data:video/*;base64,...)."
    );
  });

  it("rejects oversized media", async () => {
    // 40MB of media crosses the whole-body budget first, so the streaming
    // guard answers — with the same 413 status but the body-level message.
    const res = await POST(spinRequest({ media: `data:image/png;base64,${"A".repeat(40 * 1024 * 1024)}`, seed: 1 }));
    expect(res.status).toBe(413);
    expect((await res.json()).error).toBe("Request body exceeds the 40MB limit.");
  });

  it("rejects media above the 32MB media limit but within the body budget", async () => {
    const res = await POST(spinRequest({ media: `data:image/png;base64,${"A".repeat(33 * 1024 * 1024)}`, seed: 1 }));
    expect(res.status).toBe(413);
    expect((await res.json()).error).toBe("`media` exceeds the 32MB size limit.");
  });

  it("rejects malformed JSON", async () => {
    const res = await POST(new Request("http://localhost/api/spin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{not json"
    }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Invalid JSON body.");
  });

  it("rejects a body-less POST", async () => {
    const res = await POST(new Request("http://localhost/api/spin", { method: "POST" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Invalid JSON body.");
  });

  it("rejects a non-numeric seed instead of coercing it", async () => {
    const res = await POST(spinRequest({ seed: "banana" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("`seed` must be a finite number.");
  });

  it("rejects a request whose body exceeds the byte budget", async () => {
    // Content-Length above MAX_BODY_BYTES is rejected before parsing; the
    // oversized media payload (40MB base64) also crosses the line while
    // streaming, exercising both guards.
    const res = await POST(spinRequest({ media: `data:image/png;base64,${"A".repeat(40 * 1024 * 1024)}`, seed: 1 }));
    expect(res.status).toBe(413);
    expect((await res.json()).error).toBe("Request body exceeds the 40MB limit.");
  });

  it("rejects an oversized Content-Length without reading the body", async () => {
    const res = await POST(new Request("http://localhost/api/spin", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": String(50 * 1024 * 1024) },
      body: JSON.stringify({ seed: 1 })
    }));
    expect(res.status).toBe(413);
    expect((await res.json()).error).toBe("Request body exceeds the 40MB limit.");
  });

  it("rejects a null body", async () => {
    const res = await POST(spinRequest(null));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Request body must be a JSON object.");
  });

  it("spins without media using the demo layer", async () => {
    const res = await POST(spinRequest({ seed: 7 }));
    const body = await res.json();
    expect(body.scene.layers.length).toBeGreaterThan(0);
    expect(typeof body.seed).toBe("number");
  });

  it("treats video mediaType as video", async () => {
    const res = await POST(spinRequest({
      media: "data:video/mp4;base64,AAAA",
      mediaType: "video",
      seed: 3
    }));
    const body = await res.json();
    expect(body.scene.layers[0].mediaType).toBe("video");
  });
});

describe("POST /api/spin (png format)", () => {
  it("returns PNG bytes with seed/frame headers for format=png", async () => {
    renderPng.mockResolvedValue(Buffer.from([...PNG_MAGIC, 0x0d, 0x0a, 0x1a, 0x0a]));
    const res = await POST(spinRequest({ seed: 42, format: "png", width: 640, height: 480 }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("X-Mocksy-Seed")).toBe("42");
    expect(res.headers.get("X-Mocksy-Frame")).toBeTruthy();
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.subarray(0, 4)]).toEqual(PNG_MAGIC);
    // Explicit width/height win over the scale anchor; the harness page is the
    // en-locale spin-render route.
    expect(renderPng).toHaveBeenCalledTimes(1);
    const opts = renderPng.mock.calls[0]![0]!;
    expect(opts.width).toBe(640);
    expect(opts.height).toBe(480);
    expect(opts.pageUrl).toBe("http://localhost/en/spin-render");
  });

  it("falls back to JSON with image:null when the renderer is unavailable", async () => {
    renderPng.mockResolvedValue(null);
    const res = await POST(spinRequest({ seed: 5, format: "png" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("application/json");
    const body = await res.json();
    expect(body.image).toBeNull();
    expect(body.seed).toBe(5);
    expect(body.scene).toBeTruthy();
  });

  it("accepts format=png via the ?format=png query parameter", async () => {
    renderPng.mockResolvedValue(Buffer.from([...PNG_MAGIC]));
    const res = await POST(spinRequest({ seed: 9 }, "http://localhost/api/spin?format=png"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(renderPng).toHaveBeenCalledTimes(1);
  });

  it("honors ?format=json explicitly", async () => {
    const res = await POST(spinRequest({ seed: 9 }, "http://localhost/api/spin?format=json"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("application/json");
    expect(renderPng).not.toHaveBeenCalled();
    expect((await res.json()).scene).toBeTruthy();
  });

  it("ignores an unknown ?format value and returns JSON", async () => {
    const res = await POST(spinRequest({ seed: 9 }, "http://localhost/api/spin?format=webp"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("application/json");
    expect(renderPng).not.toHaveBeenCalled();
  });
});

describe("OPTIONS /api/spin", () => {
  it("answers a CORS preflight", async () => {
    const res = await OPTIONS();
    expect(res.status).toBe(204);
    expect(res.headers.get("Allow")).toBe("POST, OPTIONS");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(res.headers.get("Access-Control-Allow-Headers")).toBe("Content-Type");
  });
});
