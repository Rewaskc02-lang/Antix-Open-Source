import type { IScannerControls } from "@zxing/browser";
import { useEffect, useRef, useState } from "react";

export function QrScanner({
  onScan,
}: {
  readonly onScan: (value: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!active || !video.current) return;
    let controls: IScannerControls | undefined;
    const videoElement = video.current;
    void import("@zxing/browser").then(async ({ BrowserQRCodeReader }) => {
      const reader = new BrowserQRCodeReader();
      try {
        controls = await reader.decodeFromVideoDevice(
          undefined,
          videoElement,
          (result) => {
            if (!result) return;
            onScan(result.getText());
            controls?.stop();
          },
        );
      } catch {
        setError(
          "Camera access is unavailable. Use the one-time code instead.",
        );
        setActive(false);
      }
    });
    return () => controls?.stop();
  }, [active, onScan]);

  return (
    <div className="scanner">
      <div className="pairing-placeholder">
        <video ref={video} muted playsInline aria-label="QR scanner preview" />
        {!active && <span>Camera is off</span>}
      </div>
      <button
        className="button primary"
        onClick={() => setActive(true)}
        disabled={active}
      >
        {active ? "Scanning…" : "Scan QR with camera"}
      </button>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
