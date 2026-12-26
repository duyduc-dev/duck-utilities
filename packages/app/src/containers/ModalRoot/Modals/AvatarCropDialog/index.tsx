import { useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { Button } from "@duckutils/ui-kit/components/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@duckutils/ui-kit/components/Dialog";
import type { AvatarCropModalProps, BaseModalProps } from "@/containers/ModalRoot/models";
import { useBlobUrl } from "@/hooks/useBlobUrl";
import { useT } from "@/i18n";
import { useUploadAvatar } from "@/queries/auth/upload-avatar";
import { messageText, type Message } from "@/utilities/message";
import { cropToBlob } from "./service";

const MAX_ZOOM = 4;

/** Cutting a round photo out of a picture: drag or arrow keys to move, slider, wheel or pinch to zoom. */
export default function AvatarCropDialog({
  data: { file },
  onClose,
}: BaseModalProps<AvatarCropModalProps>) {
  const { t } = useT();
  const { url } = useBlobUrl(`${file.name}-${file.size}-${file.lastModified}`, async () => file);
  const upload = useUploadAvatar();
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Message>("");

  function handleOpenChange(open: boolean) {
    if (!open && !saving) onClose();
  }

  function handleCropComplete(_percentages: Area, pixels: Area) {
    setArea(pixels);
  }

  function handleImageError() {
    setError("settings:avatar.unreadable");
  }

  async function handleSave() {
    if (!url || !area) return;
    setSaving(true);
    setError("");
    try {
      await upload.mutateAsync(await cropToBlob(url, area));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "errors:other");
      setSaving(false);
      return;
    }
    onClose();
  }

  return (
    <Dialog open onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={!saving}
        className="max-h-(--dialog-h) max-w-xl overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle>{t("settings:avatar.cropTitle")}</DialogTitle>
          <DialogDescription>{t("settings:avatar.cropHint")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3 px-5">
          <div className="relative h-[min(28rem,55dvh)] overflow-hidden rounded-lg bg-muted">
            {url ? (
              <Cropper
                image={url}
                crop={crop}
                zoom={zoom}
                maxZoom={MAX_ZOOM}
                aspect={1}
                cropShape="round"
                showGrid={false}
                onCropChange={setCrop}
                onZoomChange={setZoom}
                onCropComplete={handleCropComplete}
                mediaProps={{ onError: handleImageError, alt: "" }}
                cropperProps={{ role: "group", "aria-label": t("settings:avatar.cropArea") }}
              />
            ) : null}
          </div>
          <label className="flex items-center gap-3">
            {t("settings:avatar.zoom")}
            <input
              type="range"
              min={1}
              max={MAX_ZOOM}
              step={0.05}
              value={zoom}
              onChange={(event) => setZoom(Number(event.target.value))}
              className="min-w-0 flex-1 accent-primary"
            />
          </label>
          {error ? (
            <p role="alert" className="text-destructive">
              {messageText(error, t)}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={onClose}>
            {t("common:actions.cancel")}
          </Button>
          <Button disabled={saving || !area} onClick={() => void handleSave()}>
            {t("settings:account.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
