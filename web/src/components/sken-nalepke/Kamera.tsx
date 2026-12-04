"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Flashlight, Loader2 } from "lucide-react";
import { Button, Modal } from "@/components/ui";

// Kamera v sami strani (getUserMedia): telefon ne odpre ločene aplikacije za fotografiranje,
// zato brskalnik ne gre v ozadje in ga sistem ne zapre (izguba vnesenih podatkov).
// Posnetek je takoj pomanjšan (najdaljša stranica 1600 px), da je poraba pomnilnika majhna.

const MAX_STRANICA = 1600;

/** Ali brskalnik podpira kamero v strani (HTTPS ali localhost). */
export const imaKamero = () => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

type Luc = MediaTrackConstraintSet & { torch?: boolean };

export function Kamera({
  open,
  onClose,
  onPosnetek,
  onNapaka,
}: {
  open: boolean;
  onClose: () => void;
  onPosnetek: (slika: Blob) => void;
  /** Kamere ni mogoče odpreti: uporabnik klikne »Uporabi fotoaparat telefona« (klik je potreben za odpiranje izbire datoteke). */
  onNapaka: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const tok = useRef<MediaStream | null>(null);
  const [pripravljena, setPripravljena] = useState(false);
  const [imaLuc, setImaLuc] = useState(false);
  const [luc, setLuc] = useState(false);
  const [napaka, setNapaka] = useState(false);

  useEffect(() => {
    if (!open) return;
    let preklicano = false;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (preklicano) return s.getTracks().forEach((t) => t.stop());
        tok.current = s;
        const sled = s.getVideoTracks()[0];
        const zmoznosti = sled?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
        setImaLuc(!!zmoznosti?.torch);
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => {});
        }
        setPripravljena(true);
      } catch {
        if (!preklicano) setNapaka(true);
      }
    })();
    return () => {
      preklicano = true;
      tok.current?.getTracks().forEach((t) => t.stop());
      tok.current = null;
      setPripravljena(false);
      setLuc(false);
      setNapaka(false);
    };
  }, [open]);

  async function preklopiLuc() {
    const sled = tok.current?.getVideoTracks()[0];
    if (!sled) return;
    try {
      await sled.applyConstraints({ advanced: [{ torch: !luc } as Luc] });
      setLuc(!luc);
    } catch {
      setImaLuc(false);
    }
  }

  function posnemi() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const faktor = Math.min(1, MAX_STRANICA / Math.max(v.videoWidth, v.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(v.videoWidth * faktor);
    canvas.height = Math.round(v.videoHeight * faktor);
    canvas.getContext("2d")!.drawImage(v, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (b) => {
        if (b) onPosnetek(b);
        canvas.width = canvas.height = 0; // sprosti pomnilnik
      },
      "image/jpeg",
      0.88,
    );
  }

  return (
    <Modal
      open={open}
      title="Skeniraj nalepko"
      onClose={onClose}
      sirina="max-w-2xl"
      noga={
        <div className="flex justify-end gap-2">
          {imaLuc && (
            <Button hint={luc ? "Ugasni lučko telefona" : "Prižgi lučko telefona"} variant="neutral" icon={Flashlight} onClick={preklopiLuc}>
              {luc ? "Ugasni luč" : "Luč"}
            </Button>
          )}
          <Button hint="Zapri kamero brez slikanja" variant="neutral" onClick={onClose}>
            Prekliči
          </Button>
          <Button hint="Posnemi nalepko in jo preberi" icon={Camera} disabled={!pripravljena} onClick={posnemi}>
            Posnemi
          </Button>
        </div>
      }
    >
      <div className="relative flex h-full min-h-64 items-center justify-center overflow-hidden rounded-lg bg-black">
        <video ref={video} playsInline muted className="max-h-[70dvh] w-full object-contain" />
        {pripravljena ? (
          // vodilni okvir: nalepka naj ga zapolni
          <div className="pointer-events-none absolute inset-x-[8%] inset-y-[22%] rounded-xl border-2 border-dashed border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]">
            <span className="absolute -top-7 left-0 right-0 text-center text-sm font-semibold text-white">
              Nalepka naj zapolni okvir
            </span>
          </div>
        ) : napaka ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-ink-900 p-4 text-center text-sm text-white">
            <p>Kamere v strani ni mogoče odpreti (dovoljenje za kamero je zavrnjeno ali kamere ni).</p>
            <Button hint="Fotografiraj z aplikacijo za kamero" icon={Camera} onClick={onNapaka}>
              Uporabi fotoaparat telefona
            </Button>
          </div>
        ) : (
          <Loader2 className="absolute h-8 w-8 animate-spin text-white" aria-label="Odpiram kamero" />
        )}
      </div>
    </Modal>
  );
}
