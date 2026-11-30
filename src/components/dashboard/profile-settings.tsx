"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Image from "next/image";
import { Loader2, Upload, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getInitials } from "@/lib/utils";
import { useLocations } from "@/lib/use-locations";
import { friendlyError } from "@/lib/client-errors";
import { setTripProgressEnabled, tripProgressEnabled } from "@/lib/trip-progress";

type Props = {
  userId: string;
  email: string;
  initialName: string;
  initialUsername?: string;
  initialFirstName?: string;
  initialLastName?: string;
  initialPhone?: string;
  initialAvatar?: string;
  initialCity?: string;
};

export function ProfileSettings({
  userId,
  email,
  initialName,
  initialUsername,
  initialFirstName,
  initialLastName,
  initialPhone,
  initialAvatar,
  initialCity,
}: Props) {
  const [username, setUsername] = useState(initialUsername ?? "");
  const [firstName, setFirstName] = useState(
    initialFirstName ?? initialName.split(" ")[0] ?? "",
  );
  const [lastName, setLastName] = useState(
    initialLastName ?? initialName.split(" ").slice(1).join(" "),
  );
  const [phone, setPhone] = useState(initialPhone ?? "");
  const [city, setCity] = useState(initialCity ?? "");
  const [region, setRegion] = useState("");
  const [avatarUrl, setAvatarUrl] = useState(initialAvatar ?? "");
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { regions, citiesByRegion } = useLocations();
  // Kept on this device only: whether current trips show above search on the home page.
  const [showTripProgress, setShowTripProgress] = useState(true);
  useEffect(() => {
    setShowTripProgress(tripProgressEnabled());
  }, []);

  const bucket =
    process.env.NEXT_PUBLIC_SUPABASE_AVATAR_BUCKET ||
    process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET ||
    "avatars";

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setStatus(null);
    setSaving(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user || auth.user.id !== userId) {
        throw new Error("Please sign in again to upload a photo.");
      }

      const ext = file.name.split(".").pop();
      const path = `${auth.user.id}/avatar-${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(path, file, {
          cacheControl: "3600",
          upsert: true,
        });
      if (uploadError) throw uploadError;

      const {
        data: { publicUrl },
      } = supabase.storage.from(bucket).getPublicUrl(path);

      const supa = supabase as any;
      const { error: profileError } = await supa.from("profiles").upsert(
        {
          id: auth.user.id,
          avatar_url: publicUrl,
          first_name: firstName || null,
          last_name: lastName || null,
          full_name: `${firstName} ${lastName}`.trim() || initialName,
          phone: phone || null,
          city: city || null,
        },
        { onConflict: "id" },
      );
      if (profileError) throw profileError;

      setAvatarUrl(publicUrl);
      setStatus("Photo updated");
    } catch (error: any) {
      setStatus(friendlyError(error, "Upload failed"));
    } finally {
      setSaving(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus(null);
    setSaving(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const supa = supabase as any;
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user || auth.user.id !== userId) {
        throw new Error("Please sign in again to save.");
      }
      const { error } = await supa.from("profiles").upsert(
        {
          id: auth.user.id,
          first_name: firstName || null,
          last_name: lastName || null,
          full_name: `${firstName} ${lastName}`.trim() || initialName,
          avatar_url: avatarUrl || null,
          phone: phone || null,
          city: city || null,
        },
        { onConflict: "id" },
      );
      if (error) throw error;

      const fullName = `${firstName} ${lastName}`.trim() || initialName;
      const { error: authUpdateError } = await supabase.auth.updateUser({
        data: {
          ...(auth.user.user_metadata ?? {}),
          username: username || null,
          first_name: firstName || null,
          last_name: lastName || null,
          full_name: fullName,
          city: city || null,
          phone: phone || null,
        },
      });
      if (authUpdateError) throw authUpdateError;

      setStatus("Profile saved");
    } catch (error: any) {
      setStatus(friendlyError(error, "Could not save profile"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="space-y-6" onSubmit={saveProfile}>
      <div className="flex items-start gap-4">
        <div className="relative h-20 w-20 overflow-hidden rounded-full border border-border bg-gray-50">
          {avatarUrl ? (
            <Image
              src={avatarUrl}
              alt={initialName}
              fill
              className="object-cover"
              sizes="80px"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-primary/10 text-sm font-semibold text-primary">
              {getInitials(`${firstName} ${lastName}`) || (
                <UserRound className="h-6 w-6" />
              )}
            </div>
          )}
        </div>
        <div className="space-y-2">
          <p className="text-sm font-semibold text-foreground">Profile photo</p>
          <p className="text-xs text-gray-600">
            We recommend a clear headshot. JPG or PNG up to 2MB.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="mr-2 h-4 w-4" />
              {saving ? "Uploading..." : "Upload photo"}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileChange}
              disabled={saving}
            />
            {avatarUrl ? (
              <a
                href={avatarUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-primary underline"
              >
                View current
              </a>
            ) : null}
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <label className="text-sm font-semibold text-gray-700">
            Username
          </label>
          <Input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="yourname"
          />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-semibold text-gray-700">
            First name
          </label>
          <Input
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            placeholder="Ama"
          />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-semibold text-gray-700">
            Last name
          </label>
          <Input
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            placeholder="Owusu"
          />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-semibold text-gray-700">Email</label>
          <Input value={email} disabled />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-semibold text-gray-700">
            Phone number
          </label>
          <Input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+233..."
          />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-semibold text-gray-700">Region</label>
          <select
            className="w-full rounded-md border border-border bg-white px-3 py-2 text-sm"
            value={region}
            onChange={(e) => {
              setRegion(e.target.value);
              setCity("");
            }}
          >
            <option value="">Select region</option>
            {regions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <label className="text-sm font-semibold text-gray-700">
            City (optional)
          </label>
          <select
            className="w-full rounded-md border border-border bg-white px-3 py-2 text-sm"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            disabled={!region}
          >
            <option value="">Select city</option>
            {/* A place saved before the list changed still shows as chosen. */}
            {city && !(citiesByRegion[region] ?? []).includes(city) ? (
              <option value={city}>{city}</option>
            ) : null}
            {(citiesByRegion[region] ?? []).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      <label className="flex cursor-pointer items-start gap-3 rounded-md border border-border bg-white p-3">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 accent-[#1484D9]"
          checked={showTripProgress}
          onChange={(e) => {
            setShowTripProgress(e.target.checked);
            setTripProgressEnabled(e.target.checked);
          }}
        />
        <span>
          <span className="block text-sm font-semibold text-gray-700">
            Trip progress on the home page
          </span>
          <span className="block text-sm text-gray-600">
            Show your current trips above search. This applies to this device
            and is saved as soon as you change it.
          </span>
        </span>
      </label>

      {status ? <p className="text-sm text-gray-700">{status}</p> : null}

      <Button type="submit" disabled={saving}>
        {saving ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Saving...
          </>
        ) : (
          "Save profile"
        )}
      </Button>
    </form>
  );
}
