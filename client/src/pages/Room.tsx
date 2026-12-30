import { Loading } from "@/components/kit";
import { trpc } from "@/lib/trpc";
import { ConnectionState, Room as LiveRoom, RoomEvent, Track, type Participant } from "livekit-client";
import { Mic, MicOff, PhoneOff, Video, VideoOff } from "lucide-react";
import { useEffect, useReducer, useRef, useState } from "react";
import { Link, useLocation } from "wouter";

/** الغرفة. المتابع (ولي الأمر) ما بيبعتش صوت ولا صورة، ومش ظاهر لحد. */
export default function Room({ lessonId }: { lessonId: number }) {
  const [, go] = useLocation();
  const [entered, setEntered] = useState(false);
  const join = trpc.lessons.join.useMutation({ meta: { quiet: true } });
  const [room] = useState(() => new LiveRoom({ adaptiveStream: true, dynacast: true }));
  const [state, setState] = useState<ConnectionState>(ConnectionState.Disconnected);
  const [ended, setEnded] = useState(false);
  const [problem, setProblem] = useState("");
  const [, refresh] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    const events = [RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished, RoomEvent.AudioPlaybackStatusChanged] as const;
    events.forEach(e => room.on(e, refresh));
    room.on(RoomEvent.ConnectionStateChanged, setState);
    room.on(RoomEvent.Disconnected, () => setEnded(true));
    return () => void room.removeAllListeners().disconnect();
  }, [room]);

  const publish = async (kind: "mic" | "cam", on: boolean) => {
    try {
      await (kind === "mic" ? room.localParticipant.setMicrophoneEnabled(on) : room.localParticipant.setCameraEnabled(on));
      setProblem("");
    } catch {
      setProblem(kind === "mic" ? "مش قادرين نوصل للمايك. اسمح بيه من إعدادات المتصفح." : "مش قادرين نوصل للكاميرا. تقدر تكمل بالصوت.");
    }
    refresh();
  };
  const enter = async () => {
    setEntered(true); setEnded(false);
    try {
      const seat = await join.mutateAsync({ lessonId });
      await room.connect(seat.url, seat.token);
      await room.startAudio().catch(() => {});
      if (seat.seat !== "observer") { await publish("mic", true); await publish("cam", true); }
    } catch (e) {
      if (!(e instanceof Error && "data" in e)) setProblem("الاتصال بالغرفة ما نجحش. راجع النت وجرب تاني.");
      setEntered(false);
    }
  };

  if (!entered || ended) return (
    <main className="pattern grid min-h-screen place-items-center bg-deep p-5"><div className="card w-full max-w-md space-y-4 text-center">
      <h1 className="text-xl">{ended ? "خرجت من الغرفة" : "جاهز تدخل؟"}</h1>
      <p className="leading-8 text-soft">{ended ? "لو النت قطع أو الحصة لسه شغالة، تقدر ترجع." : "المتصفح هيطلب المايك والكاميرا لو إنت طرف في الحصة. اقعد في مكان هادي."}</p>
      {(join.error || problem) && <p role="alert" className="rounded-xl bg-[#f9e6e3] p-3 text-[#a13d33]">{join.error?.message ?? problem}</p>}
      <div className="flex justify-center gap-3"><button className="btn-main" onClick={enter}>{ended ? "ارجع للغرفة" : "ادخل الغرفة"}</button><Link href="/portal/lessons" className="btn-line">الحصص</Link></div>
    </div></main>
  );
  if (!join.data) return <Loading />;

  const { seat, guardianMayWatch } = join.data;
  const others = Array.from(room.remoteParticipants.values());
  const me = room.localParticipant;
  const observer = seat === "observer";
  return (
    <main className="flex h-dvh flex-col bg-[#0a2f29] text-white">
      {guardianMayWatch && <p className="bg-gold px-4 py-2 text-center font-bold text-brand">الطالب أقل من 18 سنة، وولي أمره ممكن يكون بيتابع الحصة.</p>}
      {observer && <p className="bg-gold px-4 py-2 text-center font-bold text-brand">إنت بتتابع بس. محدش في الغرفة شايفك أو سامعك.</p>}
      {state !== ConnectionState.Connected && <p role="status" className="bg-white/10 px-4 py-2 text-center">جاري الاتصال…</p>}
      {problem && <p role="alert" className="bg-[#a13d33] px-4 py-2 text-center">{problem}</p>}
      <div className={`relative min-h-0 flex-1 p-3 ${others.length > 1 ? "grid gap-3 sm:grid-cols-2" : ""}`}>
        {others.length ? others.map(p => <Tile key={p.identity} person={p} />) : <div className="grid h-full place-items-center rounded-2xl bg-white/5 p-6 text-center text-lg">{seat === "teacher" ? "مستنيين الطالب يدخل" : seat === "student" ? "مستنيين المعلم يدخل" : "الحصة لسه ما بدأتش"}</div>}
        {!observer && <div className="absolute bottom-6 left-6 h-36 w-28 shadow-xl sm:h-44 sm:w-60"><Tile person={me} self /></div>}
      </div>
      {!room.canPlaybackAudio && <button className="btn-gold mx-auto mb-3" onClick={() => room.startAudio()}>شغّل الصوت</button>}
      <div className="flex justify-center gap-3 pb-5">
        {!observer && <>
          <Control on={me.isMicrophoneEnabled} label={me.isMicrophoneEnabled ? "اقفل المايك" : "افتح المايك"} onClick={() => publish("mic", !me.isMicrophoneEnabled)}>{me.isMicrophoneEnabled ? <Mic /> : <MicOff />}</Control>
          <Control on={me.isCameraEnabled} label={me.isCameraEnabled ? "اقفل الكاميرا" : "افتح الكاميرا"} onClick={() => publish("cam", !me.isCameraEnabled)}>{me.isCameraEnabled ? <Video /> : <VideoOff />}</Control>
        </>}
        <button className="btn min-h-13 bg-[#b5443a] text-white" onClick={() => { room.disconnect(); go("/portal/lessons"); }}><PhoneOff />اخرج</button>
      </div>
    </main>
  );
}

function Control({ on, label, onClick, children }: { on: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return <button aria-label={label} title={label} aria-pressed={on} onClick={onClick} className={`grid h-13 w-13 place-items-center rounded-xl ${on ? "bg-white/15" : "bg-white text-brand"}`}>{children}</button>;
}

function Tile({ person, self = false }: { person: Participant; self?: boolean }) {
  const video = useRef<HTMLVideoElement>(null), audio = useRef<HTMLAudioElement>(null);
  const cam = person.getTrackPublication(Track.Source.Camera), mic = person.getTrackPublication(Track.Source.Microphone);
  const showing = !!cam?.track && !cam.isMuted;
  const camTrack = showing ? cam.track : undefined, micTrack = mic?.track;
  useEffect(() => { const el = video.current; if (!el || !camTrack) return; camTrack.attach(el); return () => void camTrack.detach(el); }, [camTrack]);
  useEffect(() => { const el = audio.current; if (self || !el || !micTrack) return; micTrack.attach(el); return () => void micTrack.detach(el); }, [micTrack, self]);
  return (
    <div className="relative h-full overflow-hidden rounded-2xl bg-[#174238]">
      <video ref={video} autoPlay playsInline muted className={`h-full w-full ${self ? "-scale-x-100 object-cover" : "object-contain"} ${showing ? "" : "invisible"}`} />
      {!showing && <div className="absolute inset-0 grid place-items-center text-center text-soft"><span className="text-white/70">{self ? "كاميرتك مقفولة" : "الكاميرا مقفولة"}</span></div>}
      {!self && <audio ref={audio} autoPlay />}
      <p className="absolute bottom-2 right-2 rounded-lg bg-black/50 px-2 py-1">{self ? "إنت" : person.name}{mic?.isMuted && "، المايك مقفول"}</p>
    </div>
  );
}
