/** ## Modification Guide: unit tests and negative proofs for the public storage bucket and storage.objects RLS guard. */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { analyzeStorageMigrations } from "../../scripts/checkStorageBuckets";

describe("CI Guard: Storage Buckets & storage.objects RLS", () => {
  it("passes cleanly on current supabase/migrations", () => {
    const res = analyzeStorageMigrations();
    expect(res.violations).toEqual([]);
    const avatars = res.buckets.get("avatars");
    expect(avatars).toEqual({
      id: "avatars",
      isPublic: true,
      fileSizeLimit: 2097152,
      allowedMimeTypes: ["image/webp", "image/jpeg", "image/png"],
    });
    expect(res.policies.size).toBe(4);
  });

  it("rejects an unrestricted public bucket without file_size_limit or allowed_mime_types", () => {
    const dir = mkdtempSync(join(tmpdir(), "storage-guard-"));
    try {
      writeFileSync(
        join(dir, "20261223000000_baseline.sql"),
        `
          INSERT INTO storage.buckets (id, name, public)
          VALUES ('avatars', 'avatars', true);
        `
      );
      const res = analyzeStorageMigrations(dir);
      expect(res.violations).toEqual(
        expect.arrayContaining([
          expect.stringContaining("must enforce a positive file_size_limit"),
          expect.stringContaining("must enforce non-empty allowed_mime_types"),
        ])
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rejects dangerous MIME types like image/svg+xml or text/html on public buckets", () => {
    const dir = mkdtempSync(join(tmpdir(), "storage-guard-"));
    try {
      writeFileSync(
        join(dir, "20261223000000_baseline.sql"),
        `
          INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
          VALUES ('avatars', 'avatars', true, 2097152, ARRAY['image/webp', 'image/svg+xml']);
        `
      );
      const res = analyzeStorageMigrations(dir);
      expect(res.violations).toEqual([
        "Public bucket 'avatars' allows unsafe MIME type 'image/svg+xml' in allowed_mime_types",
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rejects storage.objects policies missing TO role, missing UPDATE WITH CHECK, or using foldername on avatars", () => {
    const dir = mkdtempSync(join(tmpdir(), "storage-guard-"));
    try {
      writeFileSync(
        join(dir, "20261223000000_baseline.sql"),
        `
          INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
          VALUES ('avatars', 'avatars', true, 2097152, ARRAY['image/webp']);
          CREATE POLICY "Users can update their own avatar"
            ON storage.objects
            FOR UPDATE
            USING (bucket_id = 'avatars'::text AND auth.uid()::text = (storage.foldername(name))[1]);
        `
      );
      const res = analyzeStorageMigrations(dir);
      expect(res.violations).toEqual(
        expect.arrayContaining([
          expect.stringContaining("must explicitly scope TO <role>"),
          expect.stringContaining("must declare an explicit WITH CHECK"),
          expect.stringContaining("must restrict exact object path"),
        ])
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
