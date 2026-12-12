import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { sessionUser } from "@/lib/saas/access";
import { appOrigin } from "@/lib/saas/config";
import { normalizeProfileAvatar, profilePhotoMaxBytes } from "@/lib/saas/profile-avatar-image";
import { profileAvatarBucket, profileAvatarWriter, profileAvatarUrl } from "@/lib/saas/profile-avatar";

export const runtime = "nodejs";

const responseHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const respond = (data: { error: string } | { avatarUrl: string | null }, status = 200) =>
  Response.json(data, { status, headers: responseHeaders });
const invalidPhoto = "Choose a valid JPEG, PNG or WebP photo under 3 MB.";

async function ownAvatar() {
  const session = await sessionUser();
  if (!session) return null;

  const profile = await session.client.from("profiles").select("avatar_url").eq("id", session.user.id).maybeSingle();
  if (profile.error || !profile.data) return null;
  return { ...session, previous: profile.data.avatar_url as string | null };
}

async function photoForm(request: Request) {
  const maxBodyBytes = profilePhotoMaxBytes + 64 * 1024;
  const contentType = request.headers.get("content-type");
  if (!contentType?.toLowerCase().startsWith("multipart/form-data;") || !request.body) return null;
  if (Number(request.headers.get("content-length")) > maxBodyBytes) return null;

  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body.getReader();
  try {
    let part = await reader.read();
    while (!part.done) {
      size += part.value.byteLength;
      if (size > maxBodyBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(part.value);
      part = await reader.read();
    }

    const body = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const form = await new Response(body, { headers: { "Content-Type": contentType } }).formData();
    const files = form.getAll("photo");
    return files.length === 1 && files[0] instanceof File ? files[0] : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function GET(request: Request) {
  const current = await ownAvatar();
  const avatarUrl = current && profileAvatarUrl(current.user.id, current.previous);
  const requestedVersion = new URL(request.url).searchParams.get("v");
  if (!current || !current.previous || !avatarUrl || avatarUrl !== "/api/profile/avatar?v=" + requestedVersion) {
    return new Response(null, { status: 404, headers: responseHeaders });
  }

  const { data, error } = await current.client.storage.from(profileAvatarBucket).download(current.previous);
  if (error || !data) return new Response(null, { status: 404, headers: responseHeaders });
  return new Response(data, { headers: { ...responseHeaders, "Content-Type": "image/webp" } });
}

async function changeAvatar(request: Request, remove: boolean) {
  if (request.headers.get("origin") !== appOrigin()) return respond({ error: "Invalid photo request." }, 403);
  const current = await ownAvatar();
  if (!current) return respond({ error: "Sign in to manage your profile photo." }, 401);
  if (remove && !current.previous) return respond({ avatarUrl: null });

  const writer = profileAvatarWriter();
  if (!writer) return respond({ error: "Profile photo changes are unavailable." }, 503);
  const { storage } = writer;

  let next: string | null = null;
  if (!remove) {
    const photo = await photoForm(request);
    const image = photo && await normalizeProfileAvatar(photo);
    if (!image) return respond({ error: invalidPhoto }, 400);
    next = current.user.id + "/" + randomUUID() + ".webp";
    const uploaded = await storage.upload(next, image, { contentType: "image/webp", cacheControl: "0", upsert: false });
    if (uploaded.error) return respond({ error: "The profile photo could not be uploaded." }, 503);
  }

  const replacement = await writer.client.rpc("replace_profile_avatar", {
    p_user_id: current.user.id, p_previous: current.previous, p_next: next,
  });
  if (replacement.error) {
    // An ambiguous transport error may arrive after the database committed.
    // Check the reference before deciding whether the uploaded object can be removed.
    const actual = await ownAvatar();
    if (!actual || actual.previous !== next) {
      if (next && actual) await storage.remove([next]);
      return respond({ error: "The profile photo could not be saved." }, 503);
    }
  } else if (replacement.data !== true) {
    if (next) await storage.remove([next]);
    return respond({ error: "Your photo changed in another tab. Refresh and try again." }, 409);
  }

  if (current.previous && profileAvatarUrl(current.user.id, current.previous)) await storage.remove([current.previous]);
  revalidatePath("/profile");
  return respond({ avatarUrl: profileAvatarUrl(current.user.id, next) });
}

export async function POST(request: Request) {
  return changeAvatar(request, false);
}

export async function DELETE(request: Request) {
  return changeAvatar(request, true);
}
