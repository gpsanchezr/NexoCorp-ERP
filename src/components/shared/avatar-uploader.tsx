"use client";

import { useRef, useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import { createClient } from "@/utils/supabase/client";

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILE_SIZE = 5 * 1024 * 1024;

type AvatarUploaderProps = {
  userId: string;
  value: string | null;
  fallbackInitial: string;
  onChange: (avatarUrl: string) => void;
  size?: number;
};

export function AvatarUploader({ userId, value, fallbackInitial, onChange, size = 88 }: AvatarUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState("");

  async function uploadFile(file: File) {
    setError("");
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError("Usa una imagen JPG, PNG o WebP.");
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setError("La imagen debe pesar máximo 5 MB.");
      return;
    }

    setIsUploading(true);
    try {
      const supabase = createClient();
      const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
      // Un solo archivo por usuario (upsert) — no acumula fotos viejas en el bucket.
      const path = `${userId}/avatar.${extension}`;
      const { error: uploadError } = await supabase.storage.from("avatars").upload(path, file, {
        cacheControl: "3600",
        contentType: file.type,
        upsert: true,
      });
      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from("avatars").getPublicUrl(path);
      // Cache-bust: si el usuario sube otra foto, la URL pública no cambia de
      // ruta (mismo nombre por el upsert), así que sin esto el navegador
      // seguiría mostrando la imagen vieja desde caché.
      const bustedUrl = `${data.publicUrl}?v=${Date.now()}`;

      const { error: profileError } = await supabase.from("profiles").update({ avatar_url: bustedUrl }).eq("id", userId);
      if (profileError) throw profileError;

      onChange(bustedUrl);
    } catch (uploadError) {
      console.error("Error subiendo el avatar:", uploadError);
      setError(uploadError instanceof Error ? uploadError.message : "No se pudo subir la foto.");
    } finally {
      setIsUploading(false);
    }
  }

  function handleFile(file: File | undefined) {
    if (file) void uploadFile(file);
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={isUploading}
        className="group relative overflow-hidden rounded-full border border-ink-200 bg-brand-100"
        style={{ width: size, height: size }}
        title="Cambiar foto de perfil"
      >
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="Tu foto de perfil" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-lg font-bold text-brand-700">
            {fallbackInitial}
          </span>
        )}
        <span className="absolute inset-0 flex items-center justify-center bg-ink-900/0 text-white opacity-0 transition-all group-hover:bg-ink-900/40 group-hover:opacity-100">
          {isUploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={(event) => {
          handleFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      {error && <p className="max-w-[180px] text-center text-xs text-danger-600">{error}</p>}
    </div>
  );
}
